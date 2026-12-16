from django.db import migrations, models


class Migration(migrations.Migration):
    """Response team: a role label, a lead flag and an "added by admin" flag on each volunteer offer."""

    dependencies = [
        ("emergencies", "0006_volunteeroffer"),
    ]

    operations = [
        migrations.AddField(
            model_name="volunteeroffer",
            name="team_role",
            field=models.CharField(blank=True, default="", max_length=80),
        ),
        migrations.AddField(
            model_name="volunteeroffer",
            name="is_lead",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="volunteeroffer",
            name="added_by_admin",
            field=models.BooleanField(default=False),
        ),
    ]
