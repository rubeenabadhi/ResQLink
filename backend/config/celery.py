"""Celery application: runs slow work (e-mail sending) in a separate worker process."""

import os

from celery import Celery

# Tell Celery which Django settings to read before the app object is created
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("resqlink")

# Every setting that starts with CELERY_ in settings.py is read as a Celery option
app.config_from_object("django.conf:settings", namespace="CELERY")

# Finds tasks.py inside each installed Django app automatically
app.autodiscover_tasks()
