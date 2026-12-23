from django.apps import AppConfig


class EmergenciesConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'emergencies'

    def ready(self):
        # Registers the post_save signals that push WebSocket updates (see signals.py).
        # Imported here, not at module load time, so it only runs once Django's app
        # registry is fully set up (importing models too early raises AppRegistryNotReady).
        from . import signals  # noqa: F401
