"""
Request lifecycle actions that were missing after ASSIGNED:

  Volunteer : on the way / arrived / completed          POST /emergencies/<pk>/progress/
  Admin     : verify / resolve (sign-off) / cancel      POST /emergencies/admin/emergencies/<pk>/status/
  Citizen   : edit details / cancel / soft delete       PATCH, POST, DELETE /emergencies/detail/<pk>/...
  Citizen   : feedback after RESOLVED                   POST /emergencies/<pk>/feedback/

Every change writes a status-history entry, so the citizen, the team and the Admin all see the same timeline.

Every view below does the same three things, and nothing else:
  1. look up the object and check who is allowed to touch it (an HTTP/permission question),
  2. call one services.py function with plain values (never request/response objects),
  3. turn the result, or a raised services.ServiceError, into a Response.
All of the actual rules (what state a request must be in, what counts as a valid value, which
rows get written) live in services.py, next to the near-identical Citizen/Guest cancel rule they
share — see services.cancel_emergency().
"""
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsVolunteer
from . import services
from .models import EmergencyRequest, VolunteerOffer
from .serializers import EmergencyDetailSerializer


def _bad(message, code=status.HTTP_400_BAD_REQUEST):
    return Response({'detail': message}, status=code)


# ---------------------------------------------------------------- volunteer
class VolunteerProgressView(APIView):
    """
    POST /emergencies/<pk>/progress/   body: {"action": "on_the_way" | "arrived" | "completed", "notes": "..."}
    Any CONFIRMED team member reports progress:
      on_the_way : ASSIGNED     -> IN_PROGRESS
      arrived    : IN_PROGRESS  -> IN_PROGRESS (timeline entry only)
      completed  : IN_PROGRESS  -> stays IN_PROGRESS, flagged "awaiting Admin sign-off"
    """
    permission_classes = [IsVolunteer]

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        # Same answer as "does not exist" for people who are not on the team
        if not emergency.volunteer_offers.filter(volunteer=request.user, status=VolunteerOffer.Status.CONFIRMED).exists():
            return _bad('Not found.', status.HTTP_404_NOT_FOUND)

        try:
            emergency = services.report_volunteer_progress(
                emergency, request.user, request.data.get('action'), request.data.get('notes')
            )
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


# ---------------------------------------------------------------- admin
class AdminSetStatusView(APIView):
    """
    POST /emergencies/admin/emergencies/<pk>/status/   body: {"status": "VERIFIED" | "RESOLVED" | "CANCELLED", "notes": "..."}
      VERIFIED  : from REPORTED
      RESOLVED  : from ASSIGNED / IN_PROGRESS (Mission sign-off)
      CANCELLED : from any open status, a reason is required
    """
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        try:
            emergency = services.set_admin_status(
                emergency, request.data.get('status'), request.data.get('notes'), decided_by=request.user
            )
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


# ---------------------------------------------------------------- citizen
def _own(request, pk):
    """The citizen's own, not-deleted request (404 for anything else)."""
    return get_object_or_404(EmergencyRequest, pk=pk, reporter=request.user, is_deleted=False)


class CitizenEditEmergencyView(APIView):
    """PATCH /emergencies/detail/<pk>/edit/ — the reporter updates details while the request is still open."""
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        emergency = _own(request, pk)
        try:
            emergency = services.edit_emergency(emergency, request.data, edited_by=request.user)
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class CitizenCancelEmergencyView(APIView):
    """POST /emergencies/detail/<pk>/cancel/   body: {"reason": "..."} — the reporter withdraws an open request."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency = _own(request, pk)
        try:
            emergency = services.cancel_emergency(emergency, request.data.get('reason'), cancelled_by=request.user)
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class CitizenDeleteEmergencyView(APIView):
    """DELETE /emergencies/detail/<pk>/remove/ — SOFT delete: hides a CLOSED request from the reporter's
    history. The row stays in the database for the Admin."""
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        emergency = _own(request, pk)
        try:
            services.soft_delete_emergency(emergency)
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmergencyFeedbackView(APIView):
    """POST /emergencies/<pk>/feedback/   body: {"rating": 1-5, "comment": "..."} — once, after RESOLVED."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency = _own(request, pk)
        try:
            services.submit_feedback(
                emergency, request.user, request.data.get('rating'),
                request.data.get('response_helpful'), request.data.get('responders_courteous'),
                request.data.get('comment'),
            )
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_201_CREATED)


class GuestCancelEmergencyView(APIView):
    """
    POST /emergencies/track/cancel/   body: {"tracking_id", "token", "reason"}
    A guest (no account) withdraws their own open request. The unguessable guest token is the proof
    that this person made the report, exactly as it is for tracking.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        tracking_id = str(request.data.get('tracking_id') or '').strip()
        token = str(request.data.get('token') or '').strip()
        if not tracking_id or not token:
            return _bad('Both the tracking ID and the guest token are required.')
        emergency = EmergencyRequest.objects.filter(tracking_id=tracking_id, guest_tracking_token=token).first()
        if emergency is None:
            return _bad('Invalid tracking ID or token.', status.HTTP_404_NOT_FOUND)

        try:
            emergency = services.cancel_emergency(emergency, request.data.get('reason'), cancelled_by=None)
        except services.ServiceError as exc:
            return Response(exc.body, status=exc.status_code)
        return Response({'status': emergency.status, 'message': 'Your request has been cancelled.'}, status=status.HTTP_200_OK)
