import uuid
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('emergencies', '0015_emergencymedia_uploaded_by'),
    ]

    operations = [
        migrations.CreateModel(
            name='Notification',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('event_type', models.CharField(choices=[
                    ('EMERGENCY_REPORTED', 'New Emergency'),
                    ('VOLUNTEER_OFFER', 'Volunteer Available'),
                    ('EMERGENCY_VERIFIED', 'Emergency Verified'),
                    ('VOLUNTEER_ASSIGNED', 'Volunteer Assigned'),
                    ('VOLUNTEER_DECLINED', 'Offer Declined'),
                    ('STATUS_UPDATE', 'Status Update'),
                    ('EMERGENCY_CANCELLED', 'Cancelled'),
                    ('EMERGENCY_RESOLVED', 'Resolved'),
                    ('CHAT_MESSAGE', 'New Message'),
                    ('CALL_AUDIO', 'Voice Call'),
                    ('CALL_VIDEO', 'Video Call'),
                ], db_index=True, max_length=32)),
                ('title', models.CharField(max_length=160)),
                ('message', models.TextField(max_length=500)),
                ('priority', models.CharField(blank=True, default='', max_length=20)),
                ('tracking_id', models.CharField(blank=True, default='', max_length=32)),
                ('meta', models.JSONField(blank=True, default=dict)),
                ('is_read', models.BooleanField(db_index=True, default=False)),
                ('read_at', models.DateTimeField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('emergency', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='notifications', to='emergencies.emergencyrequest')),
                ('recipient', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='notifications', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='notification',
            index=models.Index(fields=['recipient', 'is_read', '-created_at'], name='notif_recip_read_idx'),
        ),
        migrations.AddIndex(
            model_name='notification',
            index=models.Index(fields=['recipient', 'event_type', '-created_at'], name='notif_recip_type_idx'),
        ),
    ]
