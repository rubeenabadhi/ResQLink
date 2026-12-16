import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    """Incoming-call signal: one row per call a person starts, so the others see a ringing banner."""

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("emergencies", "0007_volunteeroffer_team"),
    ]

    operations = [
        migrations.CreateModel(
            name="CallRing",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("mode", models.CharField(choices=[("audio", "Voice call"), ("video", "Video call")], default="video", max_length=10)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("ended_at", models.DateTimeField(blank=True, null=True)),
                ("caller", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="started_call_rings", to=settings.AUTH_USER_MODEL)),
                ("dismissed_by", models.ManyToManyField(blank=True, related_name="dismissed_call_rings", to=settings.AUTH_USER_MODEL)),
                ("emergency", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="call_rings", to="emergencies.emergencyrequest")),
            ],
            options={"ordering": ["-created_at"]},
        ),
    ]
