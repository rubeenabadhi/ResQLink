"""
Two functions, both the single place that push a WebSocket update to someone — never called
directly from views, only from signals.py (per-emergency events) or services.py (per-user
events) — so every code path that writes one of those rows (today's views, and any new one
added later) broadcasts automatically with no extra wiring.

If Redis is unreachable, both silently do nothing (the same "never let a side-channel break
the main feature" philosophy already used for the Celery OTP e-mail fallback in
accounts/utils.py) — the page still works, it just falls back to its normal page refresh /
poll.
"""
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

logger = logging.getLogger(__name__)


def broadcast_emergency_event(emergency_id, kind, data):
    """kind: 'status' | 'chat' — tells the frontend hook which part of the page to refetch.
    Goes to everyone currently looking at that one emergency request (see consumers.py's
    EmergencyConsumer); called from signals.py whenever a status-history entry or a chat
    message is saved."""
    try:
        layer = get_channel_layer()
        if not layer:
            return
        async_to_sync(layer.group_send)(
            f'emergency_{emergency_id}',
            {'type': 'emergency.event', 'payload': {'kind': kind, 'data': data}},
        )
    except Exception:
        logger.exception('Could not broadcast a %s event for emergency %s; clients will catch up on their next poll', kind, emergency_id)


def broadcast_user_event(user_id, kind, data):
    """kind: 'incoming_call' (so far) — same shape and the same best-effort guarantee as
    broadcast_emergency_event above, just addressed to one person (every open tab of theirs,
    see consumers.py's UserNotificationConsumer) instead of one emergency room. Called from
    services.py's notify_incoming_call()."""
    try:
        layer = get_channel_layer()
        if not layer:
            return
        async_to_sync(layer.group_send)(
            f'user_{user_id}',
            {'type': 'user.event', 'payload': {'kind': kind, 'data': data}},
        )
    except Exception:
        logger.exception('Could not push a %s event to user %s; they will catch up on their next poll', kind, user_id)
