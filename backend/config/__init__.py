# Load the Celery app when Django starts, so @shared_task always has an app to attach to
from .celery import app as celery_app

__all__ = ("celery_app",)
