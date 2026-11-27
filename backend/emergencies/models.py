import uuid
import secrets
from django.db import models
from django.conf import settings
from django.utils import timezone


def generate_tracking_id():
    now_str = timezone.now().strftime("%Y%m%d")
    random_suffix = secrets.token_hex(3).upper()
    return f"EMG-{now_str}-{random_suffix}"


def generate_guest_token():
    return secrets.token_urlsafe(32)


class EmergencyRequest(models.Model):
    TYPE_MEDICAL = 'MEDICAL'
    TYPE_FIRE = 'FIRE'
    TYPE_FLOOD = 'FLOOD'
    TYPE_ACCIDENT = 'ACCIDENT'
    TYPE_RESCUE = 'RESCUE'
    TYPE_OTHER = 'OTHER'

    EMERGENCY_TYPES = [
        (TYPE_MEDICAL, 'Medical Emergency'),
        (TYPE_FIRE, 'Fire Outbreak'),
        (TYPE_FLOOD, 'Flood / Water Disaster'),
        (TYPE_ACCIDENT, 'Traffic / Physical Accident'),
        (TYPE_RESCUE, 'Search & Rescue'),
        (TYPE_OTHER, 'Other Emergency'),
    ]

    SEVERITY_LOW = 'LOW'
    SEVERITY_MEDIUM = 'MEDIUM'
    SEVERITY_HIGH = 'HIGH'
    SEVERITY_CRITICAL = 'CRITICAL'

    SEVERITY_LEVELS = [
        (SEVERITY_LOW, 'Low'),
        (SEVERITY_MEDIUM, 'Medium'),
        (SEVERITY_HIGH, 'High'),
        (SEVERITY_CRITICAL, 'Critical'),
    ]

    STATUS_REPORTED = 'REPORTED'
    STATUS_ACKNOWLEDGED = 'ACKNOWLEDGED'
    STATUS_ASSIGNED = 'ASSIGNED'
    STATUS_IN_PROGRESS = 'IN_PROGRESS'
    STATUS_RESOLVED = 'RESOLVED'
    STATUS_CANCELLED = 'CANCELLED'

    STATUS_CHOICES = [
        (STATUS_REPORTED, 'Reported'),
        (STATUS_ACKNOWLEDGED, 'Acknowledged'),
        (STATUS_ASSIGNED, 'Assigned'),
        (STATUS_IN_PROGRESS, 'In Progress'),
        (STATUS_RESOLVED, 'Resolved'),
        (STATUS_CANCELLED, 'Cancelled'),
    ]

    REPORTER_CITIZEN = 'CITIZEN'
    REPORTER_GUEST = 'GUEST'

    REPORTER_TYPES = [
        (REPORTER_CITIZEN, 'Registered Citizen'),
        (REPORTER_GUEST, 'Guest Anonymous/Unregistered'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tracking_id = models.CharField(max_length=32, unique=True, db_index=True, default=generate_tracking_id)
    guest_tracking_token = models.CharField(max_length=64, blank=True, null=True, db_index=True)

    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='emergency_requests'
    )
    reporter_type = models.CharField(max_length=20, choices=REPORTER_TYPES, default=REPORTER_CITIZEN)
    reporter_name = models.CharField(max_length=150)
    reporter_phone = models.CharField(max_length=25)

    emergency_type = models.CharField(max_length=30, choices=EMERGENCY_TYPES, default=TYPE_OTHER)
    severity = models.CharField(max_length=20, choices=SEVERITY_LEVELS, default=SEVERITY_MEDIUM)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default=STATUS_REPORTED)

    title = models.CharField(max_length=200)
    description = models.TextField()
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    address = models.TextField()
    landmark = models.CharField(max_length=200, blank=True, null=True)
    affected_people_count = models.PositiveIntegerField(default=1)

    requires_ambulance = models.BooleanField(default=False)
    requires_fire_service = models.BooleanField(default=False)
    requires_police = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"[{self.tracking_id}] {self.title} - {self.get_status_display()}"


class EmergencyStatusUpdate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(
        EmergencyRequest,
        on_delete=models.CASCADE,
        related_name='status_history'
    )
    status = models.CharField(max_length=30, choices=EmergencyRequest.STATUS_CHOICES)
    notes = models.TextField(blank=True, null=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='emergency_status_updates'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.emergency.tracking_id}: {self.status} at {self.created_at}"
