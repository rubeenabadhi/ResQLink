"""
Authenticates a WebSocket connection using the SAME JWT access token the REST API uses
(accounts/jwt_auth.py). A browser's native WebSocket API cannot set custom headers, so the
token travels as a query string instead: ws://host/ws/emergencies/<id>/?token=<access_token>

This mirrors what DRF's JWTAuthentication does for normal requests, just adapted to the
ASGI middleware shape Channels expects (a callable wrapping `scope` instead of a request).
"""
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from rest_framework.exceptions import AuthenticationFailed

from .jwt_auth import decode_jwt

User = get_user_model()


@database_sync_to_async
def _get_user(user_id):
    try:
        user = User.objects.get(pk=user_id)
    except (User.DoesNotExist, ValueError, TypeError):
        return None
    # A blocked/deactivated account must lose its live connection immediately,
    # exactly like it loses REST access on its very next request.
    return user if user.is_active else None


class JWTAuthMiddleware:
    """ASGI middleware: reads ?token=... from the websocket URL, decodes it with our own
    HS256 JWT code, and sets scope['user'] — or None if the token is missing/invalid/expired."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        scope = dict(scope)
        query = parse_qs((scope.get('query_string') or b'').decode())
        token = (query.get('token') or [None])[0]

        user = None
        if token:
            try:
                payload = decode_jwt(token)
                if payload.get('token_type') == 'access':
                    user = await _get_user(payload.get('user_id'))
            except AuthenticationFailed:
                user = None  # expired/invalid: connect() in the consumer will close the socket

        scope['user'] = user
        return await self.inner(scope, receive, send)


def JWTAuthMiddlewareStack(inner):
    return JWTAuthMiddleware(inner)
