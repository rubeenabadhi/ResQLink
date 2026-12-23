"""
One WebSocket "room" per emergency request. A browser connects to
ws://host/ws/emergencies/<emergency_id>/?token=<access_token> and, from then on, receives a
small JSON message every time something relevant happens on that request — a new chat
message, or a status/assignment change — instead of polling the REST API over and over.

Only people who are allowed to see this request at all may join its room: the reporter
(or the guest who holds its tracking token — handled client-side, see note in connect()),
an Admin, or a confirmed volunteer on the team. This reuses the exact same access rule the
REST chat endpoints already enforce (emergencies/chat_api.py's _roles helper), so a
websocket never leaks anything the REST API would have refused.
"""
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from accounts.models import UserRole
from .models import EmergencyRequest, VolunteerOffer


def _group_name(emergency_id):
    return f'emergency_{emergency_id}'


@database_sync_to_async
def _can_view(user, emergency_id):
    """True if this (authenticated) user is the reporter, an admin, or a confirmed
    volunteer on this emergency — the same three roles chat_api.py's _roles() checks."""
    try:
        emergency = EmergencyRequest.objects.get(pk=emergency_id)
    except (EmergencyRequest.DoesNotExist, ValueError):
        return False
    if user.role == UserRole.ADMIN or user.is_staff or user.is_superuser:
        return True
    if emergency.reporter_id == user.id:
        return True
    return emergency.volunteer_offers.filter(volunteer_id=user.id, status=VolunteerOffer.Status.CONFIRMED).exists()


class EmergencyConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.user = self.scope.get('user')
        self.emergency_id = self.scope['url_route']['kwargs']['emergency_id']
        self.group_name = _group_name(self.emergency_id)

        if not self.user:
            # No token, or it was invalid/expired — reject before accepting the socket.
            # 4401 is a custom close code (4000-4999 is the app-defined range); the
            # frontend hook treats any 4xxx close as "don't bother auto-reconnecting".
            await self.close(code=4401)
            return

        allowed = await _can_view(self.user, self.emergency_id)
        if not allowed:
            await self.close(code=4403)
            return

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        # group_discard is a no-op if we never successfully joined (e.g. connect() closed early)
        if getattr(self, 'group_name', None):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        # This socket is push-only (server -> browser). Writes (sending a chat message,
        # changing a status) still go through the existing, already-validated REST
        # endpoints — so there is nothing to do with anything a client sends here.
        pass

    # Called by Channels when something elsewhere in the app does
    # channel_layer.group_send(group_name, {'type': 'emergency.event', ...})
    # ("emergency.event" -> "emergency_event", Channels' own naming convention).
    async def emergency_event(self, event):
        await self.send_json(event['payload'])


def _user_group_name(user_id):
    return f'user_{user_id}'


class UserNotificationConsumer(AsyncJsonWebsocketConsumer):
    """
    One WebSocket per logged-in user: ws://host/ws/notifications/?token=<access_token>.
    Unlike EmergencyConsumer above, this is not scoped to any single emergency — it is for
    things aimed at a *person*, not a request, where right now there is exactly one use:
    "a call just started ringing for you" (see emergencies/services.py's
    notify_incoming_call(), called from CallRingCreateView.post()). Every open tab for the
    same user joins the same group, so every tab gets the ring the instant it is created,
    instead of each tab finding out only on its own next slow poll.
    """

    async def connect(self):
        self.user = self.scope.get('user')
        if not self.user:
            # Same close code EmergencyConsumer uses for "no/invalid token" — the frontend
            # hook already knows 4401 means "don't bother auto-reconnecting".
            await self.close(code=4401)
            return

        self.group_name = _user_group_name(self.user.id)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if getattr(self, 'group_name', None):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        pass  # push-only, same reasoning as EmergencyConsumer.receive_json above

    # Called by Channels when something elsewhere in the app does
    # channel_layer.group_send(f'user_{id}', {'type': 'user.event', ...})
    # ("user.event" -> "user_event", Channels' own naming convention).
    async def user_event(self, event):
        await self.send_json(event['payload'])
