"""
The actual trigger for every WebSocket push (see realtime.py). Using post_save signals
instead of calling broadcast_emergency_event() from each view means every place that
writes an EmergencyStatusUpdate or an EmergencyMessage broadcasts automatically — today's
views (lifecycle_api.py, admin_api.py's offer-confirm, chat_api.py) and any future one,
with nothing to remember to wire up.

Note on the chat signal: the room is shared by everyone who can see this emergency at all
(reporter, admin, confirmed volunteers — see consumers.py), but the REPORTER and TEAM
chat threads are NOT both visible to everyone (the reporter must never see the TEAM
thread). So this signal deliberately sends only {'channel': ..., 'message_id': ...} and
never the message body: the frontend reacts by re-fetching that channel over the normal,
already-permission-checked REST endpoint — which simply won't return anything if that
person is not allowed to read that channel. The WebSocket is only ever "something
changed, go check", never itself the source of truth for who can read what.
"""
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import EmergencyMessage, EmergencyStatusUpdate
from .notifications import notify_chat_message
from .realtime import broadcast_emergency_event


@receiver(post_save, sender=EmergencyStatusUpdate)
def _on_status_update(sender, instance, created, **kwargs):
    if not created:
        return
    broadcast_emergency_event(instance.emergency_id, 'status', {
        'status': instance.status,
        'notes': instance.notes,
        'created_at': instance.created_at.isoformat(),
    })


@receiver(post_save, sender=EmergencyMessage)
def _on_new_message(sender, instance, created, **kwargs):
    if not created:
        return
    broadcast_emergency_event(instance.emergency_id, 'chat', {
        'channel': instance.channel,
        'message_id': str(instance.id),
    })
    notify_chat_message(instance)
