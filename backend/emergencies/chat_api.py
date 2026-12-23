"""
In-app text chat for one emergency request. There are two separate threads ("channels"):

  REPORTER  reporter <-> confirmed volunteers. The Admin can READ it (to monitor) but cannot write in it,
            so the reporter only ever hears from the volunteers.
  TEAM      confirmed volunteers <-> Admin (coordination). The reporter cannot see this thread at all.

  GET  /emergencies/<pk>/messages/?channel=REPORTER&after=<ISO time>
         -> { results, can_send, channel, channels: [{key, label, can_send, unread}] }
  POST /emergencies/<pk>/messages/        body: {"body": "...", "channel": "REPORTER"}
  POST /emergencies/<pk>/messages/read/   body: {"channel": "REPORTER"}   marks that thread as read for me
"""

from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import UserRole
from .models import EmergencyChatRead, EmergencyMessage, EmergencyRequest, EmergencyStatus, VolunteerOffer

CLOSED = (EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED)
REPORTER, TEAM = EmergencyMessage.Channel.REPORTER, EmergencyMessage.Channel.TEAM


def _is_admin(user):
    return user.role == UserRole.ADMIN or user.is_staff or user.is_superuser


def _is_team_member(user, emergency):
    return emergency.volunteer_offers.filter(volunteer_id=user.id, status=VolunteerOffer.Status.CONFIRMED).exists()


def _roles(user, emergency):
    """Who this person is on this request: admin / reporter / team member (a person can be none of them)."""
    return {
        "admin": _is_admin(user),
        "reporter": emergency.reporter_id == user.id,
        "team": _is_team_member(user, emergency),
    }


def _readable(roles):
    """Channels this person may read, in display order."""
    out = []
    if roles["reporter"] or roles["team"] or roles["admin"]:
        out.append(REPORTER)  # the admin reads it but may not write
    if roles["team"] or roles["admin"]:
        out.append(TEAM)
    return out


def _writable(roles, channel):
    if channel == REPORTER:
        # the reporter and the volunteers talk here; the admin does not post to the reporter
        return roles["reporter"] or roles["team"]
    return roles["team"] or roles["admin"]  # TEAM thread


def _row(message, me):
    sender = message.sender
    return {
        "id": str(message.id),
        "body": message.body,
        "channel": message.channel,
        "created_at": message.created_at,
        "sender_name": (sender.get_full_name() or sender.username) if sender else "Deleted user",
        "sender_role": sender.role if sender else "",
        "mine": bool(sender and sender.id == me.id),
    }


def _unread(user, emergency, channel):
    """Messages from other people in this thread that are newer than my read marker."""
    marker = (
        EmergencyChatRead.objects.filter(emergency=emergency, user=user, channel=channel)
        .values_list("last_read_at", flat=True)
        .first()
    )
    qs = emergency.messages.filter(channel=channel).exclude(sender_id=user.id)
    if marker:
        qs = qs.filter(created_at__gt=marker)
    return qs.count()


def _channels_info(user, emergency, roles):
    has_team = emergency.volunteer_offers.filter(status=VolunteerOffer.Status.CONFIRMED).exists()
    open_ = has_team and emergency.status not in CLOSED
    return [
        {
            "key": ch,
            "label": "Reporter & volunteers" if ch == REPORTER else "Volunteers & coordinator",
            "open": open_,  # the chat itself is running (volunteer assigned, request not closed)
            "can_send": open_ and _writable(roles, ch),
            "unread": _unread(user, emergency, ch),
        }
        for ch in _readable(roles)
    ]


def _guard(request, pk):
    emergency = get_object_or_404(EmergencyRequest, pk=pk)
    roles = _roles(request.user, emergency)
    readable = _readable(roles)
    if not readable:
        return emergency, roles, None, Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
    return emergency, roles, readable, None


class EmergencyMessagesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        emergency, roles, readable, denied = _guard(request, pk)
        if denied:
            return denied
        # Default thread: the coordinator starts in the team thread, everyone else in the reporter thread
        channel = (request.query_params.get("channel") or "").upper() or (
            TEAM if (roles["admin"] and not roles["team"]) else REPORTER
        )
        if channel not in readable:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        messages = emergency.messages.filter(channel=channel).select_related("sender")
        after = parse_datetime(request.query_params.get("after", "") or "")
        if after:
            messages = messages.filter(created_at__gt=after)
        rows = [_row(m, request.user) for m in messages.order_by("created_at")[:200]]
        channels = _channels_info(request.user, emergency, roles)
        current = next((c for c in channels if c["key"] == channel), None)
        return Response(
            {
                "results": rows,
                "channel": channel,
                "can_send": bool(current and current["can_send"]),
                "channels": channels,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request, pk):
        emergency, roles, readable, denied = _guard(request, pk)
        if denied:
            return denied
        channel = (request.data.get("channel") or REPORTER).upper()
        if channel not in readable:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        if not _writable(roles, channel):
            return Response({"detail": "You can read this chat but not write in it."}, status=status.HTTP_403_FORBIDDEN)
        if emergency.status in CLOSED:
            return Response(
                {"detail": "This request is closed, so the chat is read-only."}, status=status.HTTP_400_BAD_REQUEST
            )
        if not emergency.volunteer_offers.filter(status=VolunteerOffer.Status.CONFIRMED).exists():
            return Response({"detail": "Chat opens once a volunteer is assigned."}, status=status.HTTP_400_BAD_REQUEST)

        body = (request.data.get("body") or "").strip()
        if not body:
            return Response({"body": "Type a message first."}, status=status.HTTP_400_BAD_REQUEST)
        if len(body) > EmergencyMessage.MAX_LENGTH:
            return Response(
                {"body": f"Messages can be at most {EmergencyMessage.MAX_LENGTH} characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        message = EmergencyMessage.objects.create(emergency=emergency, sender=request.user, body=body, channel=channel)
        return Response(_row(message, request.user), status=status.HTTP_201_CREATED)


class EmergencyMessagesReadView(APIView):
    """Marks one thread as read up to now, so its unread badge goes back to 0 (on every device)."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        emergency, roles, readable, denied = _guard(request, pk)
        if denied:
            return denied
        channel = (request.data.get("channel") or REPORTER).upper()
        if channel not in readable:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        EmergencyChatRead.objects.update_or_create(
            emergency=emergency,
            user=request.user,
            channel=channel,
            defaults={"last_read_at": timezone.now()},
        )
        return Response({"channel": channel, "unread": 0}, status=status.HTTP_200_OK)
