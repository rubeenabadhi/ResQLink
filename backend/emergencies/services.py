"""
Service layer for the emergencies app.

WHY THIS FILE EXISTS (the "architecture" a code reviewer usually means by that word):
Before this file, every APIView's post()/patch() method did three different jobs at once —
(1) read the HTTP request, (2) decide whether the action is actually allowed and what should
happen to the data (business rules), (3) build an HTTP response. Mixing (2) into (1)/(3) made
the rules hard to find, impossible to unit-test without a fake HTTP request, and (worse) meant
the SAME rule sometimes had to be copy-pasted into a second view (see cancel_emergency below,
which used to be written out twice: once for a logged-in citizen, once for a guest).

Every function below does ONLY job (2): given already-validated plain Python values (not a
request object), either changes the data and returns the result, or raises ServiceError with
a message and an HTTP status a view should use. A view's whole body becomes:

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        try:
            result = services.some_action(emergency, request.user, request.data.get('x'))
        except services.ServiceError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response(EmergencyDetailSerializer(result).data)

This is what makes these rules reusable (a management command or a Celery task could call
`services.cancel_emergency(...)` directly, no fake HTTP request needed) and unit-testable in
isolation (call the function, assert on its return value or the exception — no APIClient,
no URLs, no serialization).

Simple read-only list/detail views (AdminEmergencyListView, AdminLiveMonitoringView, etc.)
are deliberately NOT moved here: building a filtered queryset for a GET is standard,
well-understood Django/DRF code, not a "business rule" in the sense above — moving it would
just rename the problem, not solve one.
"""
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import UserRole
from accounts.validators import clean_phone
from .models import EmergencyFeedback, EmergencyMedia, EmergencyStatus, EmergencyStatusUpdate, VolunteerOffer
from . import notifications
from .realtime import broadcast_user_event

CLOSED = (EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED)
OPEN_STATUSES = [EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED, EmergencyStatus.ACKNOWLEDGED]
LIVE_STATUSES = [EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS]
MAX_TEAM_SIZE = 10
MAX_PHOTOS = 3
MAX_PHOTO_BYTES = 5 * 1024 * 1024
ALLOWED_PHOTO_FORMATS = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}

IN_PROGRESS_MSG_CANCEL = ('The response is already in progress, so the request can no longer be cancelled. '
                          'Please speak to the response team in the chat or call, or contact the coordinator.')
IN_PROGRESS_MSG_EDIT = ('The response is already in progress, so the request can no longer be edited. '
                        'Please tell the response team in the chat or call instead.')


class ServiceError(Exception):
    """A business rule was violated. `message` is usually a plain string (-> {"detail": message}),
    but can be a dict of field errors (-> that dict, unchanged) for the handful of rules that
    report per-field problems, same as a serializer would. `status_code` is what the view should
    return (defaults to 400). This class only builds the small dict a view hands to Response() —
    it does not import DRF or know what a Response is, so services.py still has no HTTP concern."""
    def __init__(self, message, status_code=400):
        super().__init__(message if isinstance(message, str) else str(message))
        self.message = message
        self.status_code = status_code

    @property
    def body(self):
        return self.message if isinstance(self.message, dict) else {'detail': self.message}


def _name(user):
    return user.get_full_name() or user.username


def _log(emergency, new_status, notes, user=None):
    """Write one entry on the request timeline. A bare function (not a method on a view) because
    every mutation below needs it, and a signal (see signals.py) listens for every row it creates
    to push a WebSocket update — nothing here needs to know that."""
    EmergencyStatusUpdate.objects.create(emergency=emergency, status=new_status, notes=notes, updated_by=user)


# --------------------------------------------------------------------------- volunteer offers
def create_volunteer_offer(emergency, volunteer):
    """A volunteer confirms availability for one open request. Does NOT assign them — an
    Admin still has to confirm the offer (see confirm_volunteer_offer)."""
    if emergency.status not in OPEN_STATUSES:
        raise ServiceError('This request is no longer available.')
    if VolunteerOffer.objects.filter(
        emergency=emergency, volunteer=volunteer,
        status__in=[VolunteerOffer.Status.PENDING, VolunteerOffer.Status.CONFIRMED],
    ).exists():
        raise ServiceError('You have already offered to help with this request.')
    offer = VolunteerOffer.objects.create(emergency=emergency, volunteer=volunteer)
    notifications.notify_volunteer_offer(offer)
    return offer


def confirm_volunteer_offer(offer, decided_by):
    """Confirms one offer: the volunteer is assigned. Every other PENDING offer on the same
    emergency is auto-declined (only one volunteer can be the first assignment), and the
    emergency moves to ASSIGNED with a status-history entry."""
    if offer.status != VolunteerOffer.Status.PENDING:
        raise ServiceError('This offer has already been decided.')
    emergency = offer.emergency
    if emergency.status not in (EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED,
                                 EmergencyStatus.ACKNOWLEDGED, EmergencyStatus.ASSIGNED):
        raise ServiceError('This request can no longer accept an assignment.')

    now = timezone.now()
    with transaction.atomic():
        offer.status = VolunteerOffer.Status.CONFIRMED
        offer.decided_by = decided_by
        offer.decided_at = now
        offer.is_lead = True                              # whoever is confirmed first leads the team
        offer.team_role = offer.team_role or 'Team Lead'
        offer.save(update_fields=['status', 'decided_by', 'decided_at', 'is_lead', 'team_role'])

        declined_ids = list(
            VolunteerOffer.objects.filter(
                emergency=emergency, status=VolunteerOffer.Status.PENDING
            ).exclude(pk=offer.pk).values_list('volunteer_id', flat=True)
        )
        VolunteerOffer.objects.filter(
            emergency=emergency, status=VolunteerOffer.Status.PENDING
        ).exclude(pk=offer.pk).update(status=VolunteerOffer.Status.DECLINED, decided_by=decided_by, decided_at=now)

        if emergency.status != EmergencyStatus.ASSIGNED:
            emergency.status = EmergencyStatus.ASSIGNED
            emergency.save(update_fields=['status', 'updated_at'])
            _log(emergency, EmergencyStatus.ASSIGNED,
                 f"Assigned to volunteer {_name(offer.volunteer)}.", decided_by)
    notifications.notify_offer_confirmed(offer, declined_ids)
    return offer


def decline_volunteer_offer(offer, decided_by):
    """Turns down one pending offer without assigning anyone; the request stays open."""
    if offer.status != VolunteerOffer.Status.PENDING:
        raise ServiceError('This offer has already been decided.')
    offer.status = VolunteerOffer.Status.DECLINED
    offer.decided_by = decided_by
    offer.decided_at = timezone.now()
    offer.save(update_fields=['status', 'decided_by', 'decided_at'])
    notifications.notify_offer_declined(offer)
    return offer


def add_team_member(emergency, volunteer, team_role, decided_by):
    """Adds one more (verified, active) volunteer to a team that already has a lead."""
    if emergency.status not in LIVE_STATUSES:
        raise ServiceError('Team members can be added once a lead volunteer is assigned.')
    if VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.CONFIRMED).count() >= MAX_TEAM_SIZE:
        raise ServiceError(f"A response team can have at most {MAX_TEAM_SIZE} volunteers.")

    team_role = (team_role or '').strip()[:80] or 'Team Member'
    now = timezone.now()
    name = _name(volunteer)

    with transaction.atomic():
        offer = VolunteerOffer.objects.filter(
            emergency=emergency, volunteer=volunteer,
            status__in=[VolunteerOffer.Status.PENDING, VolunteerOffer.Status.CONFIRMED],
        ).first()
        if offer and offer.status == VolunteerOffer.Status.CONFIRMED:
            raise ServiceError(f"{name} is already on this team.")
        if offer:
            offer.status = VolunteerOffer.Status.CONFIRMED
        else:
            offer = VolunteerOffer(emergency=emergency, volunteer=volunteer,
                                   status=VolunteerOffer.Status.CONFIRMED, added_by_admin=True)
        offer.team_role = team_role
        offer.decided_by = decided_by
        offer.decided_at = now
        offer.save()
        _log(emergency, emergency.status, f"{name} was added to the response team as {team_role}.", decided_by)
    notifications.notify_team_changed(emergency, volunteer, 'added', team_role)
    return offer


def remove_team_member(offer, decided_by):
    """Takes a (non-lead) volunteer off a live team."""
    if offer.status != VolunteerOffer.Status.CONFIRMED:
        raise ServiceError('This volunteer is not on the team.')
    if offer.is_lead:
        raise ServiceError('The team lead cannot be removed. Add another volunteer to the team first.')

    name = _name(offer.volunteer)
    with transaction.atomic():
        offer.status = VolunteerOffer.Status.DECLINED
        offer.decided_by = decided_by
        offer.decided_at = timezone.now()
        offer.save(update_fields=['status', 'decided_by', 'decided_at'])
        _log(offer.emergency, offer.emergency.status, f"{name} was removed from the response team.", decided_by)
    notifications.notify_team_changed(offer.emergency, offer.volunteer, 'removed')
    return offer


def notify_incoming_call(ring, emergency):
    """
    Pushes a tiny "a call is ringing for you" WebSocket event (via realtime.py's
    broadcast_user_event — the exact same push-only, best-effort helper signals.py already
    uses for chat/status events, just addressed to a person instead of an emergency room) to
    everyone who would see this ring on their next incoming-calls poll anyway (see
    emergencies/views.py's IncomingCallsView for the exact same audience rule) — the
    reporter, every confirmed team member, and every Admin — except the caller themselves,
    who obviously doesn't need their own ring announced back to them.

    This is a progressive enhancement only: broadcast_user_event() already swallows and logs
    any Channels/Redis hiccup, so the existing REST poll (IncomingCallsView, still running in
    every browser tab as a fallback) is always what actually keeps things correct. Called
    from CallRingCreateView.post() right after the CallRing row is committed — never before,
    so a browser is never notified about a ring that then fails to save.
    """
    recipient_ids = set()
    if emergency.reporter_id and emergency.reporter_id != ring.caller_id:
        recipient_ids.add(emergency.reporter_id)
    team_ids = (emergency.volunteer_offers
                .filter(status=VolunteerOffer.Status.CONFIRMED)
                .exclude(volunteer_id=ring.caller_id)
                .values_list('volunteer_id', flat=True))
    recipient_ids.update(team_ids)

    User = get_user_model()
    admin_ids = (User.objects
                 .filter(Q(role=UserRole.ADMIN) | Q(is_staff=True) | Q(is_superuser=True))
                 .exclude(id=ring.caller_id)
                 .values_list('id', flat=True))
    recipient_ids.update(admin_ids)

    for user_id in recipient_ids:
        broadcast_user_event(user_id, 'incoming_call', {'ring_id': str(ring.id)})
    notifications.notify_incoming_call_record(ring, emergency, recipient_ids)


def find_volunteer_for_team(volunteer_id):
    """Looks up a volunteer by id the same forgiving way AdminAddTeamMemberView always did:
    a bad id (wrong type, not a UUID) is just 'no such volunteer', not a 500 error."""
    User = get_user_model()
    try:
        return User.objects.filter(
            pk=volunteer_id, role=UserRole.VOLUNTEER, is_verified=True, is_active=True,
        ).first()
    except (ValueError, TypeError, DjangoValidationError):
        return None


# --------------------------------------------------------------------------- lifecycle
def report_volunteer_progress(emergency, volunteer, action, notes):
    """on_the_way: ASSIGNED -> IN_PROGRESS · arrived: timeline entry only · completed: flags for Admin sign-off."""
    notes = (notes or '').strip()[:500]
    who = _name(volunteer)
    suffix = f" {notes}" if notes else ''

    with transaction.atomic():
        if action == 'on_the_way':
            if emergency.status != EmergencyStatus.ASSIGNED:
                raise ServiceError('You can only start once the request is assigned.')
            emergency.status = EmergencyStatus.IN_PROGRESS
            emergency.save(update_fields=['status', 'updated_at'])
            _log(emergency, EmergencyStatus.IN_PROGRESS, f"{who} is on the way.{suffix}", volunteer)
        elif action == 'arrived':
            if emergency.status != EmergencyStatus.IN_PROGRESS:
                raise ServiceError('Start the task (On the way) before reporting arrival.')
            _log(emergency, EmergencyStatus.IN_PROGRESS, f"{who} has arrived at the location.{suffix}", volunteer)
        elif action == 'completed':
            if emergency.status != EmergencyStatus.IN_PROGRESS:
                raise ServiceError('Only a task in progress can be marked completed.')
            if emergency.completion_requested_at:
                raise ServiceError('Already marked completed. Waiting for the coordinator to sign off.')
            emergency.completion_requested_at = timezone.now()
            emergency.save(update_fields=['completion_requested_at', 'updated_at'])
            _log(emergency, EmergencyStatus.IN_PROGRESS,
                 f"{who} marked the task completed. Awaiting coordinator sign-off.{suffix}", volunteer)
        else:
            raise ServiceError('action must be on_the_way, arrived or completed.')
    notifications.notify_volunteer_progress(emergency, volunteer, action, notes)
    return emergency


ADMIN_STATUS_ALLOWED_FROM = {
    EmergencyStatus.VERIFIED: (EmergencyStatus.REPORTED,),
    EmergencyStatus.RESOLVED: (EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS),
    EmergencyStatus.CANCELLED: (EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED, EmergencyStatus.ACKNOWLEDGED,
                                EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS),
}
_ADMIN_STATUS_DEFAULT_NOTE = {
    EmergencyStatus.VERIFIED: 'Request verified by the coordinator.',
    EmergencyStatus.RESOLVED: 'Mission signed off by the coordinator. Request resolved.',
    EmergencyStatus.CANCELLED: 'Request cancelled by the coordinator.',
}


def set_admin_status(emergency, target, notes, decided_by):
    """VERIFIED (from REPORTED) · RESOLVED (sign-off) · CANCELLED (reason required)."""
    notes = (notes or '').strip()[:500]
    if target not in ADMIN_STATUS_ALLOWED_FROM:
        raise ServiceError('status must be VERIFIED, RESOLVED or CANCELLED.')
    if emergency.status not in ADMIN_STATUS_ALLOWED_FROM[target]:
        raise ServiceError(f"A request that is {emergency.get_status_display()} cannot be set to {EmergencyStatus(target).label}.")
    if target == EmergencyStatus.CANCELLED and not notes:
        raise ServiceError('Please give a reason for cancelling.')

    with transaction.atomic():
        emergency.status = target
        emergency.save(update_fields=['status', 'updated_at'])
        if target in CLOSED:
            VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.PENDING).update(
                status=VolunteerOffer.Status.DECLINED, decided_by=decided_by, decided_at=timezone.now())
        _log(emergency, target, f"{_ADMIN_STATUS_DEFAULT_NOTE[target]} {notes}".strip(), decided_by)
    notifications.notify_admin_status_change(emergency, target, notes, decided_by)
    return emergency


# --------------------------------------------------------------------------- citizen / guest
EDIT_TEXT_FIELDS = ('description', 'landmark')
EDIT_FLAGS = ('requires_ambulance', 'requires_fire_service', 'requires_police')


def edit_emergency(emergency, data, edited_by):
    """Reporter updates details while the request is still open. Returns the saved emergency,
    or raises ServiceError whose message is a dict of field errors (status 400)."""
    if emergency.status in CLOSED:
        raise ServiceError('A closed request can no longer be edited.')
    if emergency.status == EmergencyStatus.IN_PROGRESS:
        raise ServiceError(IN_PROGRESS_MSG_EDIT)

    changed, errors = [], {}
    if 'description' in data:
        text = (data.get('description') or '').strip()
        if len(text) < 5:
            errors['description'] = 'Please describe the emergency (at least 5 characters).'
        else:
            emergency.description = text[:3000]
            changed.append('description')
    if 'landmark' in data:
        emergency.landmark = (data.get('landmark') or '').strip()[:200] or None
        changed.append('landmark')
    if 'affected_people_count' in data:
        try:
            count = int(data.get('affected_people_count'))
            if count < 1 or count > 10000:
                raise ValueError
            emergency.affected_people_count = count
            changed.append('affected_people_count')
        except (TypeError, ValueError):
            errors['affected_people_count'] = 'Enter a number of 1 or more.'
    if 'reporter_phone' in data:
        try:
            emergency.reporter_phone = clean_phone(data.get('reporter_phone'), 'Contact number')
            changed.append('reporter_phone')
        except Exception as exc:
            errors['reporter_phone'] = getattr(exc, 'detail', ['Invalid number.'])[0] if hasattr(exc, 'detail') else 'Invalid number.'
    for flag in EDIT_FLAGS:
        if flag in data:
            setattr(emergency, flag, bool(data.get(flag)))
            changed.append(flag)

    if errors:
        raise ServiceError(errors)          # the view passes this dict straight through as the response body
    if not changed:
        raise ServiceError('Nothing to update.')

    with transaction.atomic():
        emergency.save(update_fields=changed + ['updated_at'])
        labels = ', '.join(f.replace('_', ' ') for f in changed)
        _log(emergency, emergency.status, f"Details updated by the reporter ({labels}).", edited_by)
    return emergency


def cancel_emergency(emergency, reason, cancelled_by=None):
    """Shared by the citizen's own-account cancel AND the guest (token-based) cancel — this one
    function used to be written out twice, almost identically, in two different views."""
    if emergency.status in CLOSED:
        raise ServiceError('This request is already closed.')
    if emergency.status == EmergencyStatus.IN_PROGRESS:
        raise ServiceError(IN_PROGRESS_MSG_CANCEL)
    reason = (reason or '').strip()[:500]
    if len(reason) < 3:
        raise ServiceError('Please choose or write a reason for cancelling.')

    with transaction.atomic():
        emergency.status = EmergencyStatus.CANCELLED
        emergency.save(update_fields=['status', 'updated_at'])
        VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.PENDING).update(
            status=VolunteerOffer.Status.DECLINED, decided_at=timezone.now())
        _log(emergency, EmergencyStatus.CANCELLED, f"Cancelled by the reporter. Reason: {reason}", cancelled_by)
    notifications.notify_emergency_cancelled_by_reporter(emergency, reason, cancelled_by)
    return emergency


def soft_delete_emergency(emergency):
    """Hides a CLOSED request from the reporter's own history; the row stays for the Admin."""
    if emergency.status not in CLOSED:
        raise ServiceError('Cancel the request first. Only a resolved or cancelled request can be deleted.')
    emergency.is_deleted = True
    emergency.deleted_at = timezone.now()
    emergency.save(update_fields=['is_deleted', 'deleted_at', 'updated_at'])


def submit_feedback(emergency, reporter, rating, response_helpful, responders_courteous, comment):
    if emergency.status != EmergencyStatus.RESOLVED:
        raise ServiceError('Feedback opens once the request is resolved.')
    if EmergencyFeedback.objects.filter(emergency=emergency).exists():
        raise ServiceError('You have already given feedback for this request.')
    try:
        rating = int(rating)
    except (TypeError, ValueError):
        rating = 0
    if not 1 <= rating <= 5:
        raise ServiceError({'rating': 'Choose a rating from 1 to 5.'})
    if response_helpful not in (True, False, None):
        raise ServiceError({'response_helpful': 'Answer Yes or No.'})
    courteous = str(responders_courteous or '').upper()
    if courteous not in ('', 'YES', 'NO', 'NOT_SURE'):
        raise ServiceError({'responders_courteous': 'Choose Yes, No or Not sure.'})
    return EmergencyFeedback.objects.create(
        emergency=emergency, reporter=reporter, rating=rating,
        response_helpful=response_helpful, responders_courteous=courteous,
        comment=(comment or '').strip()[:500],
    )


# --------------------------------------------------------------------------- media
def attach_media(emergency, files, is_public=False, uploaded_by=None):
    """Validates (real image, size, format) and saves up to MAX_PHOTOS photos PER GROUP:
    citizens/guests may attach up to 3 photos, and volunteers may independently attach up to 3 photos.
    Looks at the actual file bytes via Pillow, never the filename or browser-supplied content type.
    Only volunteer uploads may have is_public=True (enforced in EmergencyMediaUploadView)."""
    from PIL import Image  # imported here, not at module load, so this module has no hard
                            # dependency on Pillow for code paths that never touch photos

    if not files:
        raise ServiceError('No photos received.')

    is_volunteer = bool(uploaded_by and getattr(uploaded_by, 'role', None) == UserRole.VOLUNTEER)
    if is_volunteer:
        existing_count = emergency.media.filter(uploaded_by__role=UserRole.VOLUNTEER).count()
        group_label = 'Volunteers'
    else:
        existing_count = emergency.media.exclude(uploaded_by__role=UserRole.VOLUNTEER).count()
        group_label = 'Reporter'

    if existing_count + len(files) > MAX_PHOTOS:
        raise ServiceError(f"{group_label} can attach at most {MAX_PHOTOS} photos ({existing_count}/{MAX_PHOTOS} already attached).")

    checked = []
    for f in files:
        if f.size > MAX_PHOTO_BYTES:
            raise ServiceError(f"{f.name} is larger than 5 MB.")
        try:
            img = Image.open(f)
            fmt = img.format
            img.verify()
        except Exception:
            raise ServiceError(f"{f.name} is not a valid image.")
        if fmt not in ALLOWED_PHOTO_FORMATS:
            raise ServiceError('Only JPG, PNG or WEBP photos are allowed.')
        f.seek(0)
        checked.append((f, ALLOWED_PHOTO_FORMATS[fmt]))

    for f, content_type in checked:
        EmergencyMedia.objects.create(
            emergency=emergency,
            uploaded_by=uploaded_by,
            image=f,
            content_type=content_type,
            size_bytes=f.size,
            is_public=is_public,
        )
    return emergency.media.count()
