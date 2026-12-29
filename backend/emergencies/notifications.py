"""
Central helpers for creating in-app Notification rows and pushing them live over the user's
existing WebSocket (/ws/notifications/, via realtime.py's broadcast_user_event).

Every notification call is best-effort: a failure here is logged and swallowed so it can never
break submitting an emergency, assigning a volunteer, sending a message, or starting a call.
"""
import logging

from django.contrib.auth import get_user_model
from django.db.models import Q

from accounts.models import UserRole
from .models import EmergencyMessage, Notification, VolunteerOffer
from .realtime import broadcast_user_event

logger = logging.getLogger(__name__)


def serialize_notification(n):
    return {
        'id': str(n.id),
        'emergency_id': str(n.emergency_id) if n.emergency_id else None,
        'tracking_id': n.tracking_id or (n.emergency.tracking_id if n.emergency_id and hasattr(n, 'emergency') and n.emergency else ''),
        'event_type': n.event_type,
        'event_type_display': n.get_event_type_display(),
        'title': n.title,
        'message': n.message,
        'priority': n.priority,
        'meta': n.meta or {},
        'is_read': n.is_read,
        'read_at': n.read_at.isoformat() if n.read_at else None,
        'created_at': n.created_at.isoformat() if n.created_at else None,
    }


def _admin_ids(exclude_id=None):
    User = get_user_model()
    qs = User.objects.filter(Q(role=UserRole.ADMIN) | Q(is_staff=True) | Q(is_superuser=True), is_active=True)
    if exclude_id:
        qs = qs.exclude(id=exclude_id)
    return list(qs.values_list('id', flat=True))


def _verified_volunteer_ids(exclude_id=None):
    User = get_user_model()
    qs = User.objects.filter(role=UserRole.VOLUNTEER, is_verified=True, is_active=True)
    if exclude_id:
        qs = qs.exclude(id=exclude_id)
    return list(qs.values_list('id', flat=True))


def _team_ids(emergency, exclude_id=None):
    qs = emergency.volunteer_offers.filter(status=VolunteerOffer.Status.CONFIRMED)
    if exclude_id:
        qs = qs.exclude(volunteer_id=exclude_id)
    return list(qs.values_list('volunteer_id', flat=True))


def send_notifications(recipient_ids, *, event_type, title, message, emergency=None, priority='', meta=None):
    """Create Notification rows for each unique recipient_id and push them live over WS."""
    ids = {rid for rid in recipient_ids if rid}
    if not ids:
        return []
    try:
        tracking_id = emergency.tracking_id if emergency else ''
        emergency_id = emergency.id if emergency else None
        priority_val = priority or (emergency.severity if emergency else '')
        rows = [
            Notification(
                recipient_id=rid,
                emergency_id=emergency_id,
                event_type=event_type,
                title=title[:160],
                message=message[:500],
                priority=priority_val[:20],
                tracking_id=tracking_id[:32],
                meta=meta or {},
            )
            for rid in ids
        ]
        created = Notification.objects.bulk_create(rows)
        for n in created:
            broadcast_user_event(n.recipient_id, 'notification', serialize_notification(n))
        return created
    except Exception:
        logger.exception('Failed to create/push %s notification', event_type)
        return []


def notify_emergency_reported(emergency):
    """Called when a citizen or guest submits a new emergency report."""
    is_guest = emergency.reporter_type == 'GUEST'
    place = emergency.landmark or emergency.address or 'Location provided'
    admin_title = 'New Guest Emergency Report' if is_guest else 'New Emergency Request Submitted'
    admin_msg = f"{emergency.reporter_name} reported {emergency.title[:90]} ({place[:80]})."
    send_notifications(
        _admin_ids(exclude_id=emergency.reporter_id),
        event_type=Notification.EventType.EMERGENCY_REPORTED,
        title=admin_title,
        message=admin_msg,
        emergency=emergency,
    )
    send_notifications(
        _verified_volunteer_ids(exclude_id=emergency.reporter_id),
        event_type=Notification.EventType.EMERGENCY_REPORTED,
        title='New Available Emergency Request',
        message=f"{emergency.get_severity_display()} priority at {place[:90]}. Open to review and offer help.",
        emergency=emergency,
    )


def notify_volunteer_offer(offer):
    """Called when a volunteer clicks 'I'm available to help'."""
    name = offer.volunteer.get_full_name() or offer.volunteer.username
    send_notifications(
        _admin_ids(exclude_id=offer.volunteer_id),
        event_type=Notification.EventType.VOLUNTEER_OFFER,
        title='Volunteer Available for Assignment',
        message=f"{name} offered to help with {offer.emergency.tracking_id}. Review and confirm.",
        emergency=offer.emergency,
    )


def notify_offer_confirmed(offer, declined_volunteer_ids=()):
    """Called when Admin confirms/assigns a volunteer."""
    emergency = offer.emergency
    vol_name = offer.volunteer.get_full_name() or offer.volunteer.username
    send_notifications(
        [offer.volunteer_id],
        event_type=Notification.EventType.VOLUNTEER_ASSIGNED,
        title='You Have Been Assigned',
        message=f"You are assigned to {emergency.tracking_id} ({emergency.title[:80]}). Please start when ready.",
        emergency=emergency,
    )
    if emergency.reporter_id:
        send_notifications(
            [emergency.reporter_id],
            event_type=Notification.EventType.VOLUNTEER_ASSIGNED,
            title='Volunteer Assigned to Your Request',
            message=f"{vol_name} has been assigned to your request {emergency.tracking_id}. You can chat or call now.",
            emergency=emergency,
        )
    if declined_volunteer_ids:
        send_notifications(
            declined_volunteer_ids,
            event_type=Notification.EventType.VOLUNTEER_DECLINED,
            title='Offer Not Selected',
            message=f"Another volunteer was assigned to {emergency.tracking_id}. Thank you for offering to help.",
            emergency=emergency,
        )


def notify_offer_declined(offer):
    """Called when Admin declines a single pending offer."""
    send_notifications(
        [offer.volunteer_id],
        event_type=Notification.EventType.VOLUNTEER_DECLINED,
        title='Offer Declined',
        message=f"Your offer for {offer.emergency.tracking_id} was declined by the coordinator.",
        emergency=offer.emergency,
    )


def notify_team_changed(emergency, volunteer, action, role=''):
    """action: 'added' | 'removed'"""
    name = volunteer.get_full_name() or volunteer.username
    if action == 'added':
        send_notifications(
            [volunteer.id],
            event_type=Notification.EventType.VOLUNTEER_ASSIGNED,
            title='Added to Response Team',
            message=f"You were added to {emergency.tracking_id} as {role or 'Team Member'}.",
            emergency=emergency,
        )
        if emergency.reporter_id:
            send_notifications(
                [emergency.reporter_id],
                event_type=Notification.EventType.STATUS_UPDATE,
                title='Response Team Updated',
                message=f"{name} joined the response team for {emergency.tracking_id}.",
                emergency=emergency,
            )
    elif action == 'removed':
        send_notifications(
            [volunteer.id],
            event_type=Notification.EventType.VOLUNTEER_DECLINED,
            title='Removed from Response Team',
            message=f"You were removed from the response team for {emergency.tracking_id}.",
            emergency=emergency,
        )


def notify_volunteer_progress(emergency, volunteer, action, notes=''):
    """action: 'on_the_way' | 'arrived' | 'completed'"""
    name = volunteer.get_full_name() or volunteer.username
    labels = {
        'on_the_way': ('Volunteer On the Way', f"{name} is on the way to {emergency.tracking_id}."),
        'arrived': ('Volunteer Arrived', f"{name} has arrived at the location for {emergency.tracking_id}."),
        'completed': ('Completion Sign-off Requested', f"{name} marked {emergency.tracking_id} completed. Awaiting coordinator review."),
    }
    title, msg = labels.get(action, ('Volunteer Status Update', f"{name} updated {emergency.tracking_id}."))
    if notes:
        msg = f"{msg} Note: {notes[:140]}"
    recipients = set(_admin_ids(exclude_id=volunteer.id))
    if emergency.reporter_id and emergency.reporter_id != volunteer.id:
        recipients.add(emergency.reporter_id)
    send_notifications(
        recipients,
        event_type=Notification.EventType.STATUS_UPDATE,
        title=title,
        message=msg,
        emergency=emergency,
    )


def notify_admin_status_change(emergency, target, notes='', decided_by=None):
    """target: 'VERIFIED' | 'RESOLVED' | 'CANCELLED'"""
    by_id = decided_by.id if decided_by else None
    suffix = f" Note: {notes[:140]}" if notes else ''
    if target == 'VERIFIED':
        send_notifications(
            _verified_volunteer_ids(exclude_id=by_id),
            event_type=Notification.EventType.EMERGENCY_VERIFIED,
            title='Emergency Verified by Coordinator',
            message=f"{emergency.tracking_id} ({emergency.title[:80]}) is verified and ready for volunteer response.",
            emergency=emergency,
        )
        if emergency.reporter_id and emergency.reporter_id != by_id:
            send_notifications(
                [emergency.reporter_id],
                event_type=Notification.EventType.STATUS_UPDATE,
                title='Your Request Was Verified',
                message=f"Coordinator verified {emergency.tracking_id}.{suffix}",
                emergency=emergency,
            )
    elif target == 'RESOLVED':
        recipients = set(_team_ids(emergency, exclude_id=by_id))
        if emergency.reporter_id and emergency.reporter_id != by_id:
            recipients.add(emergency.reporter_id)
        send_notifications(
            recipients,
            event_type=Notification.EventType.EMERGENCY_RESOLVED,
            title='Emergency Resolved',
            message=f"{emergency.tracking_id} has been signed off and marked resolved.{suffix}",
            emergency=emergency,
        )
    elif target == 'CANCELLED':
        recipients = set(_team_ids(emergency, exclude_id=by_id))
        if emergency.reporter_id and emergency.reporter_id != by_id:
            recipients.add(emergency.reporter_id)
        send_notifications(
            recipients,
            event_type=Notification.EventType.EMERGENCY_CANCELLED,
            title='Emergency Cancelled',
            message=f"{emergency.tracking_id} was cancelled by the coordinator.{suffix}",
            emergency=emergency,
        )


def notify_emergency_cancelled_by_reporter(emergency, reason='', cancelled_by=None):
    by_id = cancelled_by.id if cancelled_by else None
    recipients = set(_admin_ids(exclude_id=by_id)) | set(_team_ids(emergency, exclude_id=by_id))
    send_notifications(
        recipients,
        event_type=Notification.EventType.EMERGENCY_CANCELLED,
        title='Emergency Cancelled by Reporter',
        message=f"{emergency.tracking_id} was cancelled. Reason: {(reason or 'Not specified')[:140]}",
        emergency=emergency,
    )


def notify_chat_message(msg):
    """Notify the other participants of a new chat message."""
    emergency = msg.emergency
    sender_id = msg.sender_id
    if msg.sender and (msg.sender.role == UserRole.ADMIN or msg.sender.is_staff or msg.sender.is_superuser):
        sender_name = 'Coordinator'
    else:
        sender_name = (msg.sender.get_full_name() or msg.sender.username) if msg.sender else 'Someone'
    recipients = set()
    if msg.channel == EmergencyMessage.Channel.REPORTER:
        if emergency.reporter_id and emergency.reporter_id != sender_id:
            recipients.add(emergency.reporter_id)
        recipients.update(_team_ids(emergency, exclude_id=sender_id))
    else:  # TEAM channel — reporter must NEVER be notified
        recipients.update(_admin_ids(exclude_id=sender_id))
        recipients.update(_team_ids(emergency, exclude_id=sender_id))
    preview = msg.body.strip()[:120]
    send_notifications(
        recipients,
        event_type=Notification.EventType.CHAT_MESSAGE,
        title=f"New Message from {sender_name}",
        message=f"[{emergency.tracking_id}] {preview}",
        emergency=emergency,
        meta={'channel': msg.channel},
    )


def notify_incoming_call_record(ring, emergency, recipient_ids):
    """Creates persistent Voice/Video Call notifications with 'Please join!' message."""
    caller_name = ring.caller.get_full_name() or ring.caller.username
    is_video = ring.mode == 'video'
    event_type = Notification.EventType.CALL_VIDEO if is_video else Notification.EventType.CALL_AUDIO
    kind_label = 'Video Call' if is_video else 'Voice Call'
    send_notifications(
        recipient_ids,
        event_type=event_type,
        title=f"Incoming {kind_label}",
        message=f"{caller_name} started a {kind_label.lower()} for {emergency.tracking_id}. Please join!",
        emergency=emergency,
        meta={'call_mode': ring.mode, 'ring_id': str(ring.id)},
    )
