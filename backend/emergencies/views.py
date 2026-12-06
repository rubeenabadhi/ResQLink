from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
import secrets
from django.shortcuts import get_object_or_404
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.throttling import SimpleRateThrottle
from PIL import Image
from .models import EmergencyRequest, EmergencyStatusUpdate, EmergencyMedia, IncidentCategory
from . import ai_assist
from .serializers import (
    CitizenEmergencyCreateSerializer,
    GuestEmergencyCreateSerializer,
    EmergencyDetailSerializer,
    EmergencyListSerializer,
    GuestTrackingSerializer,
    GuestTrackQuerySerializer
)


class _IpThrottle(SimpleRateThrottle):
    """Per-IP limit with a fixed rate (no settings change needed)."""
    rate_value = '60/hour'

    def get_rate(self):
        return self.rate_value

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class AiAssistThrottle(_IpThrottle):
    scope = 'ai_assist'
    rate_value = '20/min'


class MediaUploadThrottle(_IpThrottle):
    scope = 'emergency_media'
    rate_value = '30/hour'


class CitizenReportEmergencyView(APIView):
    """
    Authenticated Citizen submits an emergency report.
    Automatically attaches the current authenticated citizen.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CitizenEmergencyCreateSerializer(data=request.data, context={'request': request})
        if serializer.is_valid():
            emergency = serializer.save()
            return Response({
                "message": "Emergency request submitted successfully.",
                "tracking_id": emergency.tracking_id,
                "emergency": EmergencyDetailSerializer(emergency).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class GuestReportEmergencyView(APIView):
    """
    Unregistered / Guest emergency report submission.
    Returns tracking_id and an unguessable guest_tracking_token for tracking.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = GuestEmergencyCreateSerializer(data=request.data)
        if serializer.is_valid():
            emergency = serializer.save()
            return Response({
                "message": "Guest emergency request submitted successfully.",
                "tracking_id": emergency.tracking_id,
                "guest_tracking_token": emergency.guest_tracking_token,
                "tracking_url": f"/api/emergencies/track/?tracking_id={emergency.tracking_id}&token={emergency.guest_tracking_token}",
                "emergency": GuestTrackingSerializer(emergency).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class CitizenEmergencyHistoryView(APIView):
    """
    List all emergency requests submitted by the logged-in citizen.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        emergencies = EmergencyRequest.objects.filter(reporter=request.user)
        serializer = EmergencyListSerializer(emergencies, many=True)
        return Response({
            "count": emergencies.count(),
            "results": serializer.data
        }, status=status.HTTP_200_OK)


class CitizenEmergencyDetailView(APIView):
    """
    Retrieve full details and timeline of a specific emergency request
    belonging to the authenticated citizen.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk, reporter=request.user)
        serializer = EmergencyDetailSerializer(emergency)
        return Response(serializer.data, status=status.HTTP_200_OK)


class GuestTrackEmergencyView(APIView):
    """
    Securely track guest emergency status using tracking_id and unguessable token.
    Supports both GET (query parameters) and POST (request body).
    """
    permission_classes = [AllowAny]

    def _track(self, request, tracking_id, token):
        # Logged-in citizens only need the Tracking ID: it must belong to their own account.
        # Guests (not logged in) still need the unguessable token as well.
        owner_lookup = bool(tracking_id) and not token and request.user.is_authenticated
        if not tracking_id or (not token and not owner_lookup):
            return Response(
                {"error": "Both tracking_id and token are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            if owner_lookup:
                emergency = EmergencyRequest.objects.get(tracking_id=tracking_id, reporter=request.user)
            else:
                emergency = EmergencyRequest.objects.get(
                    tracking_id=tracking_id,
                    guest_tracking_token=token
                )
        except EmergencyRequest.DoesNotExist:
            return Response(
                {"error": "Invalid tracking ID or token. Request not found or unauthorized."},
                status=status.HTTP_404_NOT_FOUND
            )

        serializer = GuestTrackingSerializer(emergency)
        return Response({
            "tracking_id": emergency.tracking_id,
            "status": emergency.status,
            "data": serializer.data
        }, status=status.HTTP_200_OK)

    def get(self, request):
        tracking_id = request.query_params.get('tracking_id')
        token = request.query_params.get('token')
        return self._track(request, tracking_id, token)

    def post(self, request):
        serializer = GuestTrackQuerySerializer(data=request.data)
        if serializer.is_valid():
            return self._track(
                request,
                serializer.validated_data['tracking_id'],
                serializer.validated_data.get('token')
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class EmergencyMetadataView(APIView):
    """
    Choices for the report form. Categories come from the database (managed by the Admin),
    so adding or hiding one needs no code change.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        categories = IncidentCategory.objects.filter(is_active=True)
        return Response({
            "categories": [
                {
                    "code": c.code, "name": c.name, "description": c.description,
                    "icon": c.icon, "default_severity": c.default_severity,
                } for c in categories
            ],
            # kept for older clients
            "emergency_types": [{"code": c.code, "label": c.name} for c in categories],
            "severity_levels": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Severity.choices
            ],
            "statuses": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Status.choices
            ],
            "reporter_types": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Reporter.choices
            ]
        }, status=status.HTTP_200_OK)


class AiAssistView(APIView):
    """
    ADVISORY ONLY. Reads the situation text and suggests a category, severity and the help that may be
    needed. It saves nothing and decides nothing: the person applies (or ignores) the suggestion.
    """
    permission_classes = [AllowAny]
    throttle_classes = [AiAssistThrottle]

    def post(self, request):
        description = str(request.data.get('description', '')).strip()
        if len(description) < 10:
            return Response({"detail": "Describe the situation in a few more words."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            people = int(request.data.get('people', 1))
        except (TypeError, ValueError):
            people = 1
        return Response(ai_assist.assist(description[:2000], people), status=status.HTTP_200_OK)


MAX_PHOTOS = 3
MAX_PHOTO_BYTES = 5 * 1024 * 1024
ALLOWED_FORMATS = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}


class EmergencyMediaUploadView(APIView):
    """
    Attach up to 3 photos to a report. Allowed for the citizen who owns the report, or for a guest who
    holds the report's tracking token. Anyone else gets the same 404 (no hint that the report exists).
    Files are stored in a private folder and are not reachable by a public URL.
    """
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [MediaUploadThrottle]

    def post(self, request):
        emergency = EmergencyRequest.objects.filter(tracking_id=request.data.get('tracking_id', '')).first()
        allowed = False
        if emergency:
            if request.user.is_authenticated and emergency.reporter_id == request.user.id:
                allowed = True
            elif emergency.reporter_type == EmergencyRequest.REPORTER_GUEST and emergency.guest_tracking_token:
                supplied = str(request.data.get('token', ''))
                allowed = secrets.compare_digest(supplied, emergency.guest_tracking_token)
        if not allowed:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        files = request.FILES.getlist('images')
        if not files:
            return Response({"detail": "No photos received."}, status=status.HTTP_400_BAD_REQUEST)
        if emergency.media.count() + len(files) > MAX_PHOTOS:
            return Response({"detail": f"You can attach at most {MAX_PHOTOS} photos."}, status=status.HTTP_400_BAD_REQUEST)

        checked = []
        for f in files:
            if f.size > MAX_PHOTO_BYTES:
                return Response({"detail": f"{f.name} is larger than 5 MB."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                # Look at the real file content, not the name or the browser-supplied type
                img = Image.open(f)
                fmt = img.format
                img.verify()
            except Exception:
                return Response({"detail": f"{f.name} is not a valid image."}, status=status.HTTP_400_BAD_REQUEST)
            if fmt not in ALLOWED_FORMATS:
                return Response({"detail": "Only JPG, PNG or WEBP photos are allowed."}, status=status.HTTP_400_BAD_REQUEST)
            f.seek(0)
            checked.append((f, ALLOWED_FORMATS[fmt]))

        for f, content_type in checked:
            EmergencyMedia.objects.create(emergency=emergency, image=f, content_type=content_type, size_bytes=f.size)
        return Response({"message": "Photos attached.", "count": emergency.media.count()}, status=status.HTTP_201_CREATED)