from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
import secrets
import hmac
import hashlib
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404, redirect
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.throttling import SimpleRateThrottle
from datetime import timedelta
from django.db.models import Q
from django.utils import timezone
from .models import EmergencyMedia, EmergencyRequest, EmergencyStatus, IncidentCategory, VolunteerOffer, CallRing
from . import ai_assist, services
from .serializers import (
    CitizenEmergencyCreateSerializer,
    GuestEmergencyCreateSerializer,
    EmergencyDetailSerializer,
    EmergencyListSerializer,
    GuestTrackingSerializer,
    GuestTrackQuerySerializer,
    VolunteerOfferSerializer,
)
from accounts.permissions import IsVolunteer
from accounts.models import UserRole

# An emergency can still take on a volunteer while it is in any of these stages.
# Once it leaves this list (ASSIGNED onwards) it is no longer "available" to apply for.
# This is the one shared definition (services.OPEN_STATUSES) — kept as a plain
# name here too so the read-only list view below doesn't need a services. prefix.
OPEN_STATUSES = services.OPEN_STATUSES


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
        # Soft-deleted requests are hidden from the citizen's own history
        emergencies = EmergencyRequest.objects.filter(reporter=request.user, is_deleted=False)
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
        emergency = get_object_or_404(EmergencyRequest, pk=pk, reporter=request.user, is_deleted=False)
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


class EmergencyMediaUploadView(APIView):
    """
    Attach up to 3 photos to a report. Allowed for the citizen who owns the report, or for a guest who
    holds the report's tracking token. Anyone else gets the same 404 (no hint that the report exists).
    Files are stored in a private folder and are not reachable by a public URL.

    This view's only job is to answer "who is asking, and may THEY attach a photo to THIS report" —
    an access-control question tied to this one HTTP request (the tracking token in the body).
    Everything about what makes a valid photo (count, size, real file format) is a business rule
    that has nothing to do with HTTP, so it lives in services.attach_media() instead.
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

        try:
            count = services.attach_media(emergency, request.FILES.getlist('images'))
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response({"message": "Photos attached.", "count": count}, status=status.HTTP_201_CREATED)


def _media_access(request, emergency):
    """
    Same three ways of proving "I may see this report's photos" as every other media/call
    endpoint on this request: the reporter (logged in, or a guest holding the tracking
    token — same check EmergencyMediaUploadView.post() above uses), a confirmed team
    member, or an Admin.
    """
    user = request.user
    if user.is_authenticated:
        is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser
        if is_admin or emergency.reporter_id == user.id:
            return True
        if emergency.volunteer_offers.filter(volunteer_id=user.id, status=VolunteerOffer.Status.CONFIRMED).exists():
            return True
    if emergency.reporter_type == EmergencyRequest.REPORTER_GUEST and emergency.guest_tracking_token:
        supplied = str(request.query_params.get('token', ''))
        if supplied and secrets.compare_digest(supplied, emergency.guest_tracking_token):
            return True
    return False


class EmergencyMediaListView(APIView):
    """
    GET /emergencies/<pk>/media/
    Every photo attached to one report — just enough to build a thumbnail grid (id, content
    type, size, when uploaded). Each photo's actual image comes from EmergencyMediaView
    below, one at a time. Allowed for the same audience as every other media/call endpoint
    on this report (see _media_access() above); a guest passes their tracking token as
    ?token=... the same way GuestTrackEmergencyView already does for GET requests.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        if not _media_access(request, emergency):
            # Same answer as "does not exist" so nobody learns which requests exist
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        items = emergency.media.all()
        return Response([{
            "id": str(m.id),
            "content_type": m.content_type,
            "size_bytes": m.size_bytes,
            "uploaded_at": m.uploaded_at,
        } for m in items])


class EmergencyMediaView(APIView):
    """
    GET /emergencies/<pk>/media/<media_id>/
    One attached photo. Mirrors accounts/views.py's AvatarView.get() exactly: redirect to a
    short-lived signed URL when this project is on Cloudinary/S3, or stream the bytes
    directly when it is still on local disk — see config/storage_backends.py's
    private_storage() for why a view has to handle both.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk, media_id):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        if not _media_access(request, emergency):
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        media = get_object_or_404(EmergencyMedia, pk=media_id, emergency=emergency)

        if not isinstance(media.image.storage, FileSystemStorage):
            return redirect(media.image.url)
        try:
            response = FileResponse(media.image.open('rb'), content_type=media.content_type)
        except FileNotFoundError:
            raise Http404
        response["Cache-Control"] = "private, no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class AvailableEmergenciesView(APIView):
    """
    GET /emergencies/available/
    Every open (not yet assigned) emergency request, newest first — no filtering, per the
    volunteer-availability workflow: a volunteer browses everything that still needs help
    and decides for themselves which ones to offer on.
    """
    permission_classes = [IsVolunteer]

    def get(self, request):
        volunteer = request.user
        if not (volunteer.is_verified and volunteer.is_active):
            return Response(
                {"detail": "Your volunteer account is awaiting Admin approval."},
                status=status.HTTP_403_FORBIDDEN
            )
        emergencies = EmergencyRequest.objects.filter(status__in=OPEN_STATUSES) \
            .exclude(volunteer_offers__status=VolunteerOffer.Status.CONFIRMED)
        serializer = EmergencyListSerializer(emergencies, many=True)
        return Response({"count": emergencies.count(), "results": serializer.data}, status=status.HTTP_200_OK)


class AvailableEmergencyDetailView(APIView):
    """GET /emergencies/available/<pk>/ — full detail for a volunteer to review before offering."""
    permission_classes = [IsVolunteer]

    def get(self, request, pk):
        if not (request.user.is_verified and request.user.is_active):
            return Response(
                {"detail": "Your volunteer account is awaiting Admin approval."},
                status=status.HTTP_403_FORBIDDEN
            )
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class VolunteerOfferCreateView(APIView):
    """
    POST /emergencies/available/<pk>/offer/
    The volunteer confirms their availability for one emergency ("Confirm Your Availability").
    This only records the offer — an Admin still has to confirm it before the volunteer is
    actually assigned, matching the plan's "overall verification requires an Admin decision".
    """
    permission_classes = [IsVolunteer]

    def post(self, request, pk):
        volunteer = request.user
        if not (volunteer.is_verified and volunteer.is_active):
            return Response(
                {"detail": "Your volunteer account is awaiting Admin approval."},
                status=status.HTTP_403_FORBIDDEN
            )
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        try:
            offer = services.create_volunteer_offer(emergency, volunteer)
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(VolunteerOfferSerializer(offer).data, status=status.HTTP_201_CREATED)


class MyVolunteerOffersView(APIView):
    """GET /emergencies/my-offers/ — every offer the logged-in volunteer has made, any status,
    newest first. The frontend splits this into 'Awaiting Approval' and 'My Assignments'."""
    permission_classes = [IsVolunteer]

    def get(self, request):
        offers = VolunteerOffer.objects.filter(volunteer=request.user).select_related('emergency')
        return Response({"count": offers.count(), "results": VolunteerOfferSerializer(offers, many=True).data}, status=status.HTTP_200_OK)


def _call_access(user, emergency):
    """
    Shared rule for every call endpoint. Returns an error Response when this user may not call/join
    right now, or None when everything is fine. Allowed: the reporter, any confirmed team member, an Admin.
    """
    team = emergency.volunteer_offers.filter(status=VolunteerOffer.Status.CONFIRMED)
    is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser
    if not (is_admin or emergency.reporter_id == user.id or team.filter(volunteer_id=user.id).exists()):
        # Same answer as "does not exist" so nobody learns which requests exist
        return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
    if not team.exists():
        return Response({"detail": "Calls open once a volunteer is confirmed for this request."}, status=status.HTTP_400_BAD_REQUEST)
    if emergency.status in (EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED):
        return Response({"detail": "This request is closed, so the call is no longer available."}, status=status.HTTP_400_BAD_REQUEST)
    return None


class CallRoomView(APIView):
    """
    GET /emergencies/<pk>/call-room/
    Gives the private voice/video room name for ONE emergency. Only three kinds of people may enter:
      - the citizen who reported it
      - any volunteer the Admin confirmed for it (the response team)
      - an Admin
    A call only opens once a volunteer is confirmed, and closes when the request is resolved or cancelled.
    The room name is derived from the emergency id with the server's secret key, so nobody can guess it.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        user = request.user
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        denied = _call_access(user, emergency)
        if denied:
            return denied

        digest = hmac.new(settings.SECRET_KEY.encode(), str(emergency.id).encode(), hashlib.sha256).hexdigest()[:24]
        return Response({
            "room": f"ResQLink-{digest}",
            "display_name": user.get_full_name() or user.username,
            "subject": f"Emergency {emergency.tracking_id}",
        }, status=status.HTTP_200_OK)


class CallRingCreateView(APIView):
    """
    POST /emergencies/<pk>/call-ring/   body: {"mode": "audio" | "video"}
    The caller presses Voice/Video: this records a ring so the other people on the request see an
    Incoming Call banner. Pressing again within the ring window re-uses the same ring.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        denied = _call_access(request.user, emergency)
        if denied:
            return denied
        mode = request.data.get('mode')
        if mode not in (CallRing.Mode.AUDIO, CallRing.Mode.VIDEO):
            return Response({"mode": "Must be 'audio' or 'video'."}, status=status.HTTP_400_BAD_REQUEST)

        fresh_after = timezone.now() - timedelta(seconds=CallRing.RING_SECONDS)
        ring = CallRing.objects.filter(emergency=emergency, caller=request.user, ended_at__isnull=True, created_at__gte=fresh_after).first()
        if ring:
            ring.mode = mode            # same call, caller just switched voice <-> video
            ring.save(update_fields=['mode'])
        else:
            ring = CallRing.objects.create(emergency=emergency, caller=request.user, mode=mode)
            # Only for a genuinely NEW ring — a mode switch above is still the same call, so
            # everyone already notified about it does not need a second, duplicate ping.
            services.notify_incoming_call(ring, emergency)
        return Response({"id": str(ring.id), "mode": ring.mode}, status=status.HTTP_201_CREATED)


class IncomingCallsView(APIView):
    """
    GET /emergencies/incoming-calls/
    Calls ringing for ME right now: made by someone else, still fresh, not hung up, not already
    dismissed by me, on a request where I am the reporter, a confirmed team member, or an Admin.
    The app polls this every few seconds.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        fresh_after = timezone.now() - timedelta(seconds=CallRing.RING_SECONDS)
        is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser

        rings = (CallRing.objects
                 .filter(created_at__gte=fresh_after, ended_at__isnull=True)
                 .exclude(caller=user)
                 .exclude(dismissed_by=user)
                 .exclude(emergency__status__in=[EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED])
                 .select_related('emergency', 'caller'))
        if not is_admin:
            rings = rings.filter(
                Q(emergency__reporter=user) |
                Q(emergency__volunteer_offers__volunteer=user, emergency__volunteer_offers__status=VolunteerOffer.Status.CONFIRMED)
            ).distinct()

        return Response([{
            "id": str(r.id),
            "emergency_id": str(r.emergency_id),
            "tracking_id": r.emergency.tracking_id,
            "mode": r.mode,
            "caller_name": r.caller.get_full_name() or r.caller.username,
            "caller_role": r.caller.role,
            "created_at": r.created_at,
        } for r in rings[:5]])


class CallRingDismissView(APIView):
    """POST /emergencies/call-rings/<ring_id>/dismiss/ : I joined or declined, hide this banner for me."""
    permission_classes = [IsAuthenticated]

    def post(self, request, ring_id):
        ring = get_object_or_404(CallRing, pk=ring_id)
        ring.dismissed_by.add(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CallRingEndView(APIView):
    """POST /emergencies/call-rings/<ring_id>/end/ : the caller hung up, stop ringing everyone else."""
    permission_classes = [IsAuthenticated]

    def post(self, request, ring_id):
        ring = get_object_or_404(CallRing, pk=ring_id, caller=request.user)
        if ring.ended_at is None:
            ring.ended_at = timezone.now()
            ring.save(update_fields=['ended_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)
