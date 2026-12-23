"""WebSocket URL patterns for this app, wired into config/asgi.py."""
from django.urls import re_path

from .consumers import EmergencyConsumer, UserNotificationConsumer

websocket_urlpatterns = [
    re_path(r'^ws/emergencies/(?P<emergency_id>[0-9a-fA-F-]+)/$', EmergencyConsumer.as_asgi()),
    re_path(r'^ws/notifications/$', UserNotificationConsumer.as_asgi()),
]
