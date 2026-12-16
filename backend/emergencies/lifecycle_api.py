"""
Request lifecycle actions that were missing after ASSIGNED:

  Volunteer : on the way / arrived / completed          POST /emergencies/<pk>/progress/
  Admin     : verify / resolve (sign-off) / cancel      POST /emergencies/admin/emergencies/<pk>/status/
  Citizen   : edit details / cancel / soft delete       PATCH, POST, DELETE /emergencies/detail/<pk>/...
  Citizen   : feedback after RESOLVED                   POST /emergencies/<pk>/feedback/

Every change writes a status-history entry, so the citizen, the team and the Admin all see the same timeline.
"""
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsVolunteer
from accounts.validators import clean_phone
from .models import EmergencyFeedback, EmergencyRequest, EmergencyStatus, EmergencyStatusUpdate, VolunteerOffer
from .serializers import EmergencyDetailSerializer

CLOSED = (EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED)

# Once the volunteers are on the way or on site the reporter (citizen or guest) can no longer cancel or edit the
# request: the team is already working on it. Only the Admin can still change it, through the Admin screens.
IN_PROGRESS_MSG_CANCEL = ("The response is already in progress, so the request can no longer be cancelled. "
                          "Please speak to the response team in the chat or call, or contact the coordinator.")
IN_PROGRESS_MSG_EDIT = ("The response is already in progress, so the request can no longer be edited. "
                        "Please tell the response team in the chat or call instead.")


def _name(user):
    return user.get_full_name() or user.username


def _log(emergency, new_status, notes, user):
    """Write one entry on the request timeline."""
    EmergencyStatusUpdate.objects.create(emergency=emergency, status=new_status, notes=notes, updated_by=user)


def _bad(message, code=status.HTTP_400_BAD_REQUEST):
    return Response({"detail": message}, status=code)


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
            return _bad("Not found.", status.HTTP_404_NOT_FOUND)

        action = request.data.get('action')
        notes = (request.data.get('notes') or '').strip()[:500]
        who = _name(request.user)

        with transaction.atomic():
            if action == 'on_the_way':
                if emergency.status != EmergencyStatus.ASSIGNED:
                    return _bad("You can only start once the request is assigned.")
                emergency.status = EmergencyStatus.IN_PROGRESS
                emergency.save(update_fields=['status', 'updated_at'])
                _log(emergency, EmergencyStatus.IN_PROGRESS, f"{who} is on the way." + (f" {notes}" if notes else ''), request.user)
            elif action == 'arrived':
                if emergency.status != EmergencyStatus.IN_PROGRESS:
                    return _bad("Start the task (On the way) before reporting arrival.")
                _log(emergency, EmergencyStatus.IN_PROGRESS, f"{who} has arrived at the location." + (f" {notes}" if notes else ''), request.user)
            elif action == 'completed':
                if emergency.status != EmergencyStatus.IN_PROGRESS:
                    return _bad("Only a task in progress can be marked completed.")
                if emergency.completion_requested_at:
                    return _bad("Already marked completed. Waiting for the coordinator to sign off.")
                emergency.completion_requested_at = timezone.now()
                emergency.save(update_fields=['completion_requested_at', 'updated_at'])
                _log(emergency, EmergencyStatus.IN_PROGRESS,
                     f"{who} marked the task completed. Awaiting coordinator sign-off." + (f" {notes}" if notes else ''), request.user)
            else:
                return _bad("action must be on_the_way, arrived or completed.")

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
    ALLOWED_FROM = {
        EmergencyStatus.VERIFIED: (EmergencyStatus.REPORTED,),
        EmergencyStatus.RESOLVED: (EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS),
        EmergencyStatus.CANCELLED: (EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED, EmergencyStatus.ACKNOWLEDGED,
                                    EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS),
    }

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        target = request.data.get('status')
        notes = (request.data.get('notes') or '').strip()[:500]
        if target not in self.ALLOWED_FROM:
            return _bad("status must be VERIFIED, RESOLVED or CANCELLED.")
        if emergency.status not in self.ALLOWED_FROM[target]:
            return _bad(f"A request that is {emergency.get_status_display()} cannot be set to {EmergencyStatus(target).label}.")
        if target == EmergencyStatus.CANCELLED and not notes:
            return _bad("Please give a reason for cancelling.")

        with transaction.atomic():
            emergency.status = target
            emergency.save(update_fields=['status', 'updated_at'])
            if target in CLOSED:
                # Nobody is waiting on a closed request any more
                VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.PENDING).update(
                    status=VolunteerOffer.Status.DECLINED, decided_by=request.user, decided_at=timezone.now())
            default = {
                EmergencyStatus.VERIFIED: "Request verified by the coordinator.",
                EmergencyStatus.RESOLVED: "Mission signed off by the coordinator. Request resolved.",
                EmergencyStatus.CANCELLED: "Request cancelled by the coordinator.",
            }[target]
            _log(emergency, target, f"{default} {notes}".strip(), request.user)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


# ---------------------------------------------------------------- citizen
def _own(request, pk):
    """The citizen's own, not-deleted request (404 for anything else)."""
    return get_object_or_404(EmergencyRequest, pk=pk, reporter=request.user, is_deleted=False)


class CitizenEditEmergencyView(APIView):
    """PATCH /emergencies/detail/<pk>/edit/ — the reporter updates details while the request is still open."""
    permission_classes = [IsAuthenticated]
    TEXT_FIELDS = ('description', 'landmark')
    FLAGS = ('requires_ambulance', 'requires_fire_service', 'requires_police')

    def patch(self, request, pk):
        emergency = _own(request, pk)
        if emergency.status in CLOSED:
            return _bad("A closed request can no longer be edited.")
        if emergency.status == EmergencyStatus.IN_PROGRESS:
            return _bad(IN_PROGRESS_MSG_EDIT)

        changed, errors = [], {}
        data = request.data
        if 'description' in data:
            text = (data.get('description') or '').strip()
            if len(text) < 5:
                errors['description'] = "Please describe the emergency (at least 5 characters)."
            else:
                emergency.description = text[:3000]; changed.append('description')
        if 'landmark' in data:
            emergency.landmark = (data.get('landmark') or '').strip()[:200] or None; changed.append('landmark')
        if 'affected_people_count' in data:
            try:
                count = int(data.get('affected_people_count'))
                if count < 1 or count > 10000:
                    raise ValueError
                emergency.affected_people_count = count; changed.append('affected_people_count')
            except (TypeError, ValueError):
                errors['affected_people_count'] = "Enter a number of 1 or more."
        if 'reporter_phone' in data:
            try:
                emergency.reporter_phone = clean_phone(data.get('reporter_phone'), 'Contact number'); changed.append('reporter_phone')
            except Exception as exc:
                errors['reporter_phone'] = getattr(exc, 'detail', ['Invalid number.'])[0] if hasattr(exc, 'detail') else 'Invalid number.'
        for flag in self.FLAGS:
            if flag in data:
                setattr(emergency, flag, bool(data.get(flag))); changed.append(flag)

        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)
        if not changed:
            return _bad("Nothing to update.")

        with transaction.atomic():
            emergency.save(update_fields=changed + ['updated_at'])
            labels = ', '.join(f.replace('_', ' ') for f in changed)
            _log(emergency, emergency.status, f"Details updated by the reporter ({labels}).", request.user)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class CitizenCancelEmergencyView(APIView):
    """POST /emergencies/detail/<pk>/cancel/   body: {"reason": "..."} — the reporter withdraws an open request."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency = _own(request, pk)
        if emergency.status in CLOSED:
            return _bad("This request is already closed.")
        if emergency.status == EmergencyStatus.IN_PROGRESS:
            return _bad(IN_PROGRESS_MSG_CANCEL)
        reason = (request.data.get('reason') or '').strip()[:500]
        if len(reason) < 3:
            return _bad("Please choose or write a reason for cancelling.")   # a reason is compulsory
        with transaction.atomic():
            emergency.status = EmergencyStatus.CANCELLED
            emergency.save(update_fields=['status', 'updated_at'])
            VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.PENDING).update(
                status=VolunteerOffer.Status.DECLINED, decided_at=timezone.now())
            _log(emergency, EmergencyStatus.CANCELLED, f"Cancelled by the reporter. Reason: {reason}", request.user)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class CitizenDeleteEmergencyView(APIView):
    """DELETE /emergencies/detail/<pk>/remove/ — SOFT delete: hides a CLOSED request from the reporter's
    history. The row stays in the database for the Admin."""
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        emergency = _own(request, pk)
        if emergency.status not in CLOSED:
            return _bad("Cancel the request first. Only a resolved or cancelled request can be deleted.")
        emergency.is_deleted = True
        emergency.deleted_at = timezone.now()
        emergency.save(update_fields=['is_deleted', 'deleted_at', 'updated_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmergencyFeedbackView(APIView):
    """POST /emergencies/<pk>/feedback/   body: {"rating": 1-5, "comment": "..."} — once, after RESOLVED."""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency = _own(request, pk)
        if emergency.status != EmergencyStatus.RESOLVED:
            return _bad("Feedback opens once the request is resolved.")
        if EmergencyFeedback.objects.filter(emergency=emergency).exists():
            return _bad("You have already given feedback for this request.")
        try:
            rating = int(request.data.get('rating'))
        except (TypeError, ValueError):
            rating = 0
        if not 1 <= rating <= 5:
            return Response({"rating": "Choose a rating from 1 to 5."}, status=status.HTTP_400_BAD_REQUEST)
        helpful = request.data.get('response_helpful')
        if helpful not in (True, False, None):
            return Response({"response_helpful": "Answer Yes or No."}, status=status.HTTP_400_BAD_REQUEST)
        courteous = str(request.data.get('responders_courteous') or '').upper()
        if courteous not in ('', 'YES', 'NO', 'NOT_SURE'):
            return Response({"responders_courteous": "Choose Yes, No or Not sure."}, status=status.HTTP_400_BAD_REQUEST)
        EmergencyFeedback.objects.create(
            emergency=emergency, reporter=request.user, rating=rating,
            response_helpful=helpful, responders_courteous=courteous,
            comment=(request.data.get('comment') or '').strip()[:500],
        )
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
            return _bad("Both the tracking ID and the guest token are required.")
        emergency = EmergencyRequest.objects.filter(tracking_id=tracking_id, guest_tracking_token=token).first()
        if emergency is None:
            return _bad("Invalid tracking ID or token.", status.HTTP_404_NOT_FOUND)
        if emergency.status in CLOSED:
            return _bad("This request is already closed.")
        if emergency.status == EmergencyStatus.IN_PROGRESS:
            return _bad(IN_PROGRESS_MSG_CANCEL)
        reason = str(request.data.get('reason') or '').strip()[:500]
        if len(reason) < 3:
            return _bad("Please choose or write a reason for cancelling.")   # a reason is compulsory
        with transaction.atomic():
            emergency.status = EmergencyStatus.CANCELLED
            emergency.save(update_fields=['status', 'updated_at'])
            VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.PENDING).update(
                status=VolunteerOffer.Status.DECLINED, decided_at=timezone.now())
            _log(emergency, EmergencyStatus.CANCELLED, f"Cancelled by the reporter. Reason: {reason}", None)
        return Response({"status": emergency.status, "message": "Your request has been cancelled."}, status=status.HTTP_200_OK)
