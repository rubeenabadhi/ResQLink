import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    """Request lifecycle: soft delete + completion flag, in-app chat messages, reporter feedback."""

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("emergencies", "0008_callring"),
    ]

    operations = [
        migrations.AddField(model_name="emergencyrequest", name="is_deleted", field=models.BooleanField(db_index=True, default=False)),
        migrations.AddField(model_name="emergencyrequest", name="deleted_at", field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="emergencyrequest", name="completion_requested_at", field=models.DateTimeField(blank=True, null=True)),
        migrations.CreateModel(
            name="EmergencyMessage",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("body", models.TextField(max_length=1000)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("emergency", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="messages", to="emergencies.emergencyrequest")),
                ("sender", models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="emergency_messages", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["created_at"], "indexes": [models.Index(fields=["emergency", "created_at"], name="msg_emg_created_idx")]},
        ),
        migrations.CreateModel(
            name="EmergencyFeedback",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("rating", models.PositiveSmallIntegerField()),
                ("comment", models.TextField(blank=True, default="", max_length=1000)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("emergency", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="feedback", to="emergencies.emergencyrequest")),
                ("reporter", models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="emergency_feedback", to=settings.AUTH_USER_MODEL)),
            ],
            options={"constraints": [models.CheckConstraint(condition=models.Q(("rating__gte", 1), ("rating__lte", 5)), name="feedback_rating_1_to_5")]},
        ),
    ]
