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
from . import ai_assist, notifications, services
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
            notifications.notify_emergency_reported(emergency)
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
            notifications.notify_emergency_reported(emergency)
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
    Attach up to 3 photos to a report. Allowed for the citizen who owns the report, for a
    confirmed volunteer on the team, or for a guest who holds the report's tracking token.
    Anyone else gets the same 404 (no hint that the report exists). Each photo is public or
    private by the uploader's own choice (the `is_public` field, default true — see
    services.attach_media()); private photos are stored in a private folder and are not
    reachable by a public URL at all, public ones are what the "Our Works" gallery shows.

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
        is_volunteer_uploader = False
        if emergency:
            if request.user.is_authenticated and emergency.volunteer_offers.filter(
                volunteer_id=request.user.id, status=VolunteerOffer.Status.CONFIRMED
            ).exists():
                allowed = True
                is_volunteer_uploader = request.user.role == UserRole.VOLUNTEER
            elif request.user.is_authenticated and emergency.reporter_id == request.user.id:
                allowed = True
            elif emergency.reporter_type == EmergencyRequest.REPORTER_GUEST and emergency.guest_tracking_token:
                supplied = str(request.data.get('token', ''))
                allowed = secrets.compare_digest(supplied, emergency.guest_tracking_token)
        if not allowed:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        # Only volunteers may publish photos to the public "Our Works" gallery.
        # Citizen and guest uploads are always private (visible only to volunteers and admins).
        requested_public = str(request.data.get('is_public', 'true')).strip().lower() not in ('false', '0', 'no')
        is_public = bool(is_volunteer_uploader and requested_public)
        uploaded_by = request.user if request.user.is_authenticated else None
        try:
            count = services.attach_media(
                emergency, request.FILES.getlist('images'),
                is_public=is_public, uploaded_by=uploaded_by,
            )
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response({"message": "Photos attached.", "count": count}, status=status.HTTP_201_CREATED)


def _media_access(request, emergency, media=None, allow_verified_volunteer=False):
    """
    Same three ways of proving "I may see this report's photos" as every other media/call
    endpoint on this request: the reporter (logged in, or a guest holding the tracking
    token — same check EmergencyMediaUploadView.post() above uses), a confirmed team
    member, or an Admin. A specific public photo (media.is_public) is open to everyone,
    logged in or not — that is the whole point of the "Our Works" gallery.

    For read-only GET requests, allow_verified_volunteer=True also lets any verified,
    active volunteer view a request's photos while deciding whether to offer help.
    """
    if media is not None and media.is_public:
        return True
    user = request.user
    if user.is_authenticated:
        is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser
        if is_admin or emergency.reporter_id == user.id:
            return True
        if allow_verified_volunteer and user.role == UserRole.VOLUNTEER and user.is_verified and user.is_active:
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
        if not _media_access(request, emergency, allow_verified_volunteer=True):
            # Same answer as "does not exist" so nobody learns which requests exist
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        items = emergency.media.select_related('uploaded_by').all()
        return Response([{
            "id": str(m.id),
            "content_type": m.content_type,
            "size_bytes": m.size_bytes,
            "uploaded_at": m.uploaded_at,
            "is_public": m.is_public,
            "uploader_role": 'VOLUNTEER' if (m.uploaded_by and m.uploaded_by.role == UserRole.VOLUNTEER) else 'REPORTER',
            "url": m.image.url if not isinstance(m.image.storage, FileSystemStorage) else None,
        } for m in items])


class EmergencyMediaView(APIView):
    """
    GET /emergencies/<pk>/media/<media_id>/ — one attached photo. Mirrors accounts/views.py's
    AvatarView.get() exactly: redirect to a short-lived signed URL when this project is on
    Cloudinary/S3, or stream the bytes directly when it is still on local disk — see
    config/storage_backends.py's private_storage() for why a view has to handle both.
    A public photo (media.is_public) is served to anyone, logged in or not — see _media_access().

    DELETE /emergencies/<pk>/media/<media_id>/ — removes this one photo (storage file and row).
    Same people who may see the report's private photos at all may remove any of them: the
    reporter, a confirmed team member, or an Admin — there is no separate per-uploader ownership
    tracked, this is collaborative report data, not a personal photo library. A public photo still
    needs one of those three: being public only widens who may *view* it, not who may delete it.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk, media_id):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        media = get_object_or_404(EmergencyMedia, pk=media_id, emergency=emergency)
        if not _media_access(request, emergency, media=media, allow_verified_volunteer=True):
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not isinstance(media.image.storage, FileSystemStorage):
            return redirect(media.image.url)
        try:
            response = FileResponse(media.image.open('rb'), content_type=media.content_type)
        except FileNotFoundError:
            raise Http404
        response["Cache-Control"] = "public, max-age=300" if media.is_public else "private, no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        return response

    def delete(self, request, pk, media_id):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        media = get_object_or_404(EmergencyMedia, pk=media_id, emergency=emergency)
        if not _media_access(request, emergency):      # deleting always needs the non-public check
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        media.image.delete(save=False)
        media.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


GALLERY_PAGE_SIZE = 12
GALLERY_MAX_PAGE_SIZE = 48


class PublicGalleryView(APIView):
    """
    GET /emergencies/gallery/?page=&page_size=
    Only photos uploaded by VOLUNTEERS and marked public, newest first — the "Our Works" page.
    Citizen and guest uploads are never shown here (they are strictly for volunteers and admins).
    No login needed, and nothing private leaks: only emergency type and upload date are shown.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        names = dict(IncidentCategory.objects.values_list("code", "name"))
        qs = (
            EmergencyMedia.objects
            .filter(is_public=True, uploaded_by__role=UserRole.VOLUNTEER)
            .select_related("emergency")
            .order_by("-uploaded_at")
        )

        def _int(value, default, low, high):
            try:
                return min(max(int(value), low), high)
            except (TypeError, ValueError):
                return default

        page_size = _int(request.query_params.get("page_size"), GALLERY_PAGE_SIZE, 1, GALLERY_MAX_PAGE_SIZE)
        count = qs.count()
        pages = max(1, -(-count // page_size))
        page = _int(request.query_params.get("page"), 1, 1, pages)
        rows = qs[(page - 1) * page_size: page * page_size]

        results = [{
            "id": str(m.id),
            # Use the signed cloud URL directly when on Cloudinary/S3 (no redirect hop through
            # Django); keep the relative API path when still on local disk storage.
            "url": m.image.url if not isinstance(m.image.storage, FileSystemStorage) else f"/emergencies/{m.emergency_id}/media/{m.id}/",
            "emergency_type_display": names.get(m.emergency.emergency_type, m.emergency.emergency_type),
            "uploaded_at": m.uploaded_at,
        } for m in rows]

        return Response({"count": count, "page": page, "pages": pages, "page_size": page_size, "results": results})


class AdminGalleryDeleteView(APIView):
    """
    DELETE /emergencies/gallery/<media_id>/
    Admin-only control to remove a photo from "Our Works" (hides it from the public gallery).
    Only Admins may call this endpoint.
    """
    permission_classes = [IsAuthenticated]

    def delete(self, request, media_id):
        user = request.user
        is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser
        if not is_admin:
            return Response({"detail": "Only administrators can remove photos from Our Works."}, status=status.HTTP_403_FORBIDDEN)
        media = get_object_or_404(EmergencyMedia, pk=media_id, is_public=True, uploaded_by__role=UserRole.VOLUNTEER)
        media.is_public = False
        media.save(update_fields=['is_public'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminGalleryListView(APIView):
    """
    GET /emergencies/admin/gallery/?visibility=all|public|hidden
    Admin management list for all volunteer-uploaded photos (both shown and hidden from Our Works).
    Citizen/guest uploads are intentionally excluded — they belong only inside each emergency report.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        is_admin = user.role == UserRole.ADMIN or user.is_staff or user.is_superuser
        if not is_admin:
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)

        names = dict(IncidentCategory.objects.values_list("code", "name"))
        base_qs = EmergencyMedia.objects.filter(uploaded_by__role=UserRole.VOLUNTEER).select_related("emergency", "uploaded_by")
        public_count = base_qs.filter(is_public=True).count()
        hidden_count = base_qs.filter(is_public=False).count()

        visibility = (request.query_params.get("visibility") or "all").lower()
        qs = base_qs
        if visibility == "public":
            qs = qs.filter(is_public=True)
        elif visibility == "hidden":
            qs = qs.filter(is_public=False)
        qs = qs.order_by("-uploaded_at")

        def _int(value, default, low, high):
            try:
                return min(max(int(value), low), high)
            except (TypeError, ValueError):
                return default

        page_size = _int(request.query_params.get("page_size"), 12, 1, 48)
        count = qs.count()
        pages = max(1, -(-count // page_size))
        page = _int(request.query_params.get("page"), 1, 1, pages)
        rows = qs[(page - 1) * page_size: page * page_size]

        results = [{
            "id": str(m.id),
            "emergency_id": str(m.emergency_id),
            "tracking_id": m.emergency.tracking_id,
            "emergency_type_display": names.get(m.emergency.emergency_type, m.emergency.emergency_type),
            "volunteer_name": (m.uploaded_by.get_full_name() or m.uploaded_by.username) if m.uploaded_by else "Volunteer",
            "is_public": m.is_public,
            "uploaded_at": m.uploaded_at,
            "url": m.image.url if not isinstance(m.image.storage, FileSystemStorage) else f"/emergencies/{m.emergency_id}/media/{m.id}/",
        } for m in rows]

        return Response({
            "count": count,
            "page": page,
            "pages": pages,
            "page_size": page_size,
            "public_count": public_count,
            "hidden_count": hidden_count,
            "total_count": public_count + hidden_count,
            "results": results,
        })


class AdminGalleryItemView(APIView):
    """
    PATCH  /emergencies/admin/gallery/<media_id>/  {"is_public": true|false} -> show/hide in Our Works
    DELETE /emergencies/admin/gallery/<media_id>/  -> permanently remove the photo
    """
    permission_classes = [IsAuthenticated]

    def _check_admin(self, user):
        return user.role == UserRole.ADMIN or user.is_staff or user.is_superuser

    def patch(self, request, media_id):
        if not self._check_admin(request.user):
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        media = get_object_or_404(EmergencyMedia, pk=media_id, uploaded_by__role=UserRole.VOLUNTEER)
        if 'is_public' not in request.data:
            return Response({"detail": "is_public is required."}, status=status.HTTP_400_BAD_REQUEST)
        media.is_public = bool(request.data.get('is_public'))
        media.save(update_fields=['is_public'])
        return Response({"id": str(media.id), "is_public": media.is_public})

    def delete(self, request, media_id):
        if not self._check_admin(request.user):
            return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
        media = get_object_or_404(EmergencyMedia, pk=media_id, uploaded_by__role=UserRole.VOLUNTEER)
        media.image.delete(save=False)
        media.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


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
