import uuid
import secrets
from django.core.validators import RegexValidator
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.conf import settings
from django.utils import timezone


def generate_tracking_id():
    now_str = timezone.now().strftime("%Y%m%d")
    random_suffix = secrets.token_hex(3).upper()
    return f"EMG-{now_str}-{random_suffix}"


def generate_guest_token():
    return secrets.token_urlsafe(32)


# ==========================================
# Enums using Django models.TextChoices
# ==========================================

class EmergencyCategory(models.TextChoices):

    MEDICAL = 'MEDICAL', 'Medical Assistance'
    FLOOD_RESCUE = 'FLOOD_RESCUE', 'Flood & Rescue'
    FOOD_WATER = 'FOOD_WATER', 'Food & Water'
    SHELTER_SUPPLIES = 'SHELTER_SUPPLIES', 'Shelter & Supplies'
    FIRE = 'FIRE', 'Fire Outbreak'
    ACCIDENT = 'ACCIDENT', 'Traffic / Road Accident'
    FLOOD = 'FLOOD', 'Flood / Water Disaster'
    RESCUE = 'RESCUE', 'Search & Rescue'
    OTHER = 'OTHER', 'Other Emergency'


class SeverityLevel(models.TextChoices):
    LOW = 'LOW', 'Low'
    MEDIUM = 'MEDIUM', 'Medium'
    HIGH = 'HIGH', 'High'
    CRITICAL = 'CRITICAL', 'Critical'


class EmergencyStatus(models.TextChoices):
    """
    Emergency lifecycle status enum:
    REPORTED -> VERIFIED / ACKNOWLEDGED -> ASSIGNED -> IN_PROGRESS -> RESOLVED / CANCELLED
    """
    REPORTED = 'REPORTED', 'Reported'
    VERIFIED = 'VERIFIED', 'Verified'
    ACKNOWLEDGED = 'ACKNOWLEDGED', 'Acknowledged'
    ASSIGNED = 'ASSIGNED', 'Assigned'
    IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
    RESOLVED = 'RESOLVED', 'Resolved'
    CANCELLED = 'CANCELLED', 'Cancelled'


class ReporterType(models.TextChoices):
    CITIZEN = 'CITIZEN', 'Registered Citizen'
    GUEST = 'GUEST', 'Guest Anonymous/Unregistered'


class EmergencyRequest(models.Model):
    # Enums exposed on model class
    Category = EmergencyCategory
    Severity = SeverityLevel
    Status = EmergencyStatus
    Reporter = ReporterType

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
    reporter_type = models.CharField(
        max_length=20,
        choices=ReporterType.choices,
        default=ReporterType.CITIZEN,
        db_index=True
    )
    reporter_name = models.CharField(max_length=150)
    reporter_phone = models.CharField(max_length=25)

    emergency_type = models.CharField(
        max_length=30,
        default=EmergencyCategory.OTHER,
        db_index=True
    )
    severity = models.CharField(
        max_length=20,
        choices=SeverityLevel.choices,
        default=SeverityLevel.MEDIUM,
        db_index=True
    )
    status = models.CharField(
        max_length=30,
        choices=EmergencyStatus.choices,
        default=EmergencyStatus.REPORTED,
        db_index=True
    )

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

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Backward compatibility aliases
    STATUS_REPORTED = EmergencyStatus.REPORTED
    STATUS_VERIFIED = EmergencyStatus.VERIFIED
    STATUS_ACKNOWLEDGED = EmergencyStatus.ACKNOWLEDGED
    STATUS_ASSIGNED = EmergencyStatus.ASSIGNED
    STATUS_IN_PROGRESS = EmergencyStatus.IN_PROGRESS
    STATUS_RESOLVED = EmergencyStatus.RESOLVED
    STATUS_CANCELLED = EmergencyStatus.CANCELLED
    STATUS_CHOICES = EmergencyStatus.choices

    REPORTER_CITIZEN = ReporterType.CITIZEN
    REPORTER_GUEST = ReporterType.GUEST
    REPORTER_TYPES = ReporterType.choices

    EMERGENCY_TYPES = EmergencyCategory.choices
    SEVERITY_LEVELS = SeverityLevel.choices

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
    status = models.CharField(max_length=30, choices=EmergencyStatus.choices)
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



class IncidentCategory(models.Model):
    """
    Admin-managed emergency categories. The Report Emergency page, the validation of submitted
    reports and the AI suggestion rules all read from this table, so adding / hiding a category
    needs no code change or redeploy 
    """
    code = models.CharField(
        max_length=30, unique=True,
        validators=[RegexValidator(r'^[A-Z][A-Z0-9_]{1,29}$', 'Use CAPITAL_LETTERS, digits and underscores only.')],
        help_text='Stable machine code stored on reports, e.g. MEDICAL. Do not change after reports exist.'
    )
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=200, blank=True)
    icon = models.CharField(max_length=30, default='AlertTriangle', help_text='lucide-react icon name, e.g. HeartPulse')
    default_severity = models.CharField(max_length=20, choices=SeverityLevel.choices, default=SeverityLevel.MEDIUM)
    is_active = models.BooleanField(default=True, help_text='Untick to hide from the report form (old reports keep their label).')
    sort_order = models.PositiveSmallIntegerField(default=100)
    keywords = models.TextField(blank=True, help_text='Comma-separated words/phrases the AI suggestion looks for (English or Malayalam).')
    suggested_resources = models.TextField(blank=True, help_text='Comma-separated resources shown as a suggestion, e.g. First aid kits, Medical volunteers.')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['sort_order', 'name']
        verbose_name_plural = 'incident categories'

    def __str__(self):
        return f"{self.name} ({self.code})"

    @staticmethod
    def split(text):
        return [p.strip() for p in (text or '').split(',') if p.strip()]


def get_private_storage():
    """Emergency photos live OUTSIDE the public /media/ folder: they are never served by a plain URL."""
    return FileSystemStorage(location=settings.BASE_DIR / 'private_media')


class EmergencyMedia(models.Model):
    """A photo attached to an emergency report (max 3 per report, validated in the serializer)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='media')
    image = models.ImageField(storage=get_private_storage, upload_to='emergency/%Y/%m/')
    content_type = models.CharField(max_length=40)
    size_bytes = models.PositiveIntegerField()
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['uploaded_at']

    def __str__(self):
        return f"{self.emergency.tracking_id} photo {self.id}"