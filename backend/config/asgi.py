"""
ASGI config for config project.

Plain HTTP still goes through Django exactly as before (get_asgi_application()).
WebSocket connections (ws://.../ws/emergencies/<id>/) are routed separately to
emergencies.consumers.EmergencyConsumer, authenticated by our own JWT middleware
(see accounts/ws_auth.py) since this project does not use Django's session auth.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/asgi/
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

# get_asgi_application() must be called before importing anything that touches
# Django models (channels routing imports consumers, which import models) —
# this ordering avoids django.core.exceptions.AppRegistryNotReady.
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402

from accounts.ws_auth import JWTAuthMiddlewareStack  # noqa: E402
from emergencies.routing import websocket_urlpatterns  # noqa: E402

# Reuses the same ALLOWED_HOSTS setting already used for plain HTTP — a websocket
# handshake whose Origin header isn't one of those hosts is rejected before it ever
# reaches our JWT auth middleware or a consumer.
application = ProtocolTypeRouter({
    'http': django_asgi_app,
    'websocket': AllowedHostsOriginValidator(JWTAuthMiddlewareStack(URLRouter(websocket_urlpatterns))),
})
