import uuid
import secrets
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.functions import Lower
from django.conf import settings
from django.utils import timezone

from config.storage_backends import private_storage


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

    # Stores an IncidentCategory.code. The allowed values are managed by the Admin in the database
    # (validated in the serializers), so there is deliberately no hard-coded `choices` here.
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

    # Soft delete: the citizen "deletes" a CLOSED request from their own history, but the row stays
    # for the Admin (audit trail). Nothing is ever removed from the database.
    is_deleted = models.BooleanField(default=False, db_index=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    # Set when a volunteer marks the work as completed; the Admin then signs it off (RESOLVED)
    completion_requested_at = models.DateTimeField(null=True, blank=True)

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
        indexes = [
            # Admin / volunteer lists: "open requests, newest first"
            models.Index(fields=['status', '-created_at'], name='emg_status_created_idx'),
            # "My Requests" for one citizen
            models.Index(fields=['reporter', '-created_at'], name='emg_reporter_created_idx'),
            # Dashboard breakdowns by category / severity within a status
            models.Index(fields=['emergency_type', 'status'], name='emg_type_status_idx'),
            models.Index(fields=['severity', 'status'], name='emg_severity_status_idx'),
            # "My Requests" hides soft-deleted rows, newest first
            models.Index(fields=['reporter', 'is_deleted', '-created_at'], name='emg_reporter_visible_idx'),
            # Admin assignment list: live work, and requests waiting for sign-off
            models.Index(fields=['status', 'completion_requested_at'], name='emg_status_signoff_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(latitude__isnull=True) | models.Q(latitude__gte=-90, latitude__lte=90),
                name='emg_latitude_range',
            ),
            models.CheckConstraint(
                condition=models.Q(longitude__isnull=True) | models.Q(longitude__gte=-180, longitude__lte=180),
                name='emg_longitude_range',
            ),
            # A location is either complete (both) or missing (neither), never half
            models.CheckConstraint(
                condition=models.Q(latitude__isnull=True, longitude__isnull=True)
                | models.Q(latitude__isnull=False, longitude__isnull=False),
                name='emg_location_pair',
            ),
            models.CheckConstraint(condition=models.Q(affected_people_count__gte=1), name='emg_people_min_one'),
            models.CheckConstraint(condition=models.Q(severity__in=SeverityLevel.values), name='emg_severity_valid'),
            models.CheckConstraint(condition=models.Q(status__in=EmergencyStatus.values), name='emg_status_valid'),
            # Soft delete is all-or-nothing, and only a CLOSED request may be hidden
            models.CheckConstraint(
                condition=models.Q(is_deleted=False, deleted_at__isnull=True)
                | models.Q(is_deleted=True, deleted_at__isnull=False),
                name='emg_deleted_flag_matches_time',
            ),
            models.CheckConstraint(
                condition=models.Q(is_deleted=False) | models.Q(status__in=['RESOLVED', 'CANCELLED']),
                name='emg_deleted_only_when_closed',
            ),
            # "Volunteer finished" can only be requested once somebody was assigned
            models.CheckConstraint(
                condition=models.Q(completion_requested_at__isnull=True)
                | models.Q(status__in=['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED']),
                name='emg_signoff_needs_assignment',
            ),
        ]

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
        indexes = [
            # The status timeline of one request, newest first
            models.Index(fields=['emergency', '-created_at'], name='emg_update_timeline_idx'),
        ]

    def __str__(self):
        return f"{self.emergency.tracking_id}: {self.status} at {self.created_at}"



class IncidentCategory(models.Model):
    """
    Admin-managed emergency categories. The Report Emergency page, the validation of submitted
    reports and the AI suggestion rules all read from this table, so adding / hiding a category
    needs no code change or redeploy (Django admin today, Admin panel page later).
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
        indexes = [
            # The report form lists active categories in display order
            models.Index(fields=['is_active', 'sort_order'], name='cat_active_order_idx'),
        ]
        constraints = [
            # Two categories cannot share a name, even with different capitalisation
            models.UniqueConstraint(Lower('name'), name='cat_name_unique_ci'),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"

    @staticmethod
    def split(text):
        return [p.strip() for p in (text or '').split(',') if p.strip()]


def get_private_storage():
    """Emergency photos live OUTSIDE the public /media/ folder: they are never served by a plain URL.

    This function's BODY now just calls the one shared config.storage_backends.private_storage()
    (local disk, or S3 once AWS_* env vars are set — see that module; also used by
    accounts.models.get_avatar_storage, so both private uploads in the project share one
    definition of "private" instead of two copies of the same FileSystemStorage line). The
    function itself stays here, under this exact name, because
    migrations/0003_incident_categories_and_media.py already serialized the dotted path
    emergencies.models.get_private_storage — renaming or removing it would need a new migration
    for a field that hasn't actually changed.
    """
    return private_storage()


class EmergencyMedia(models.Model):
    """A photo attached to an emergency report (max 3 per report, validated in the serializer)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='media')
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='uploaded_emergency_media',
    )
    image = models.ImageField(storage=get_private_storage, upload_to='emergency/%Y/%m/')
    content_type = models.CharField(max_length=40)
    size_bytes = models.PositiveIntegerField()
    uploaded_at = models.DateTimeField(auto_now_add=True)
    # Only volunteer-uploaded photos may be published to the public "Our Works" gallery
    # (enforced in EmergencyMediaUploadView and PublicGalleryView). Citizen and guest uploads
    # are always private (visible only to the reporter, verified volunteers, and admins).
    is_public = models.BooleanField(default=False)

    class Meta:
        ordering = ['uploaded_at']
        indexes = [models.Index(fields=['emergency', 'uploaded_at'], name='emg_media_lookup_idx')]
        constraints = [
            models.CheckConstraint(condition=models.Q(size_bytes__gt=0), name='emg_media_not_empty'),
        ]

    def __str__(self):
        return f"{self.emergency.tracking_id} photo {self.id}"


class OfferStatus(models.TextChoices):
    PENDING = 'PENDING', 'Pending'          # volunteer submitted availability, waiting on Admin
    CONFIRMED = 'CONFIRMED', 'Confirmed'    # Admin picked this volunteer: they are now assigned
    DECLINED = 'DECLINED', 'Declined'       # Admin picked someone else, or declined this one directly


class VolunteerOffer(models.Model):
    """
    A volunteer's self-submitted offer to help with one emergency request (Week-2 plan: volunteer
    availability + Admin emergency verification). The volunteer applies; an Admin makes the final
    call by confirming exactly one offer per emergency. Confirming auto-declines every other
    pending offer for the same emergency and moves the emergency to ASSIGNED.
    """
    Status = OfferStatus

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='volunteer_offers')
    volunteer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='emergency_offers')
    status = models.CharField(max_length=20, choices=OfferStatus.choices, default=OfferStatus.PENDING, db_index=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='decided_volunteer_offers'
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    # Response team: the first confirmed volunteer is the lead; an Admin can add more volunteers
    # when one person cannot handle the situation alone.
    team_role = models.CharField(max_length=80, blank=True, default='')
    is_lead = models.BooleanField(default=False)
    added_by_admin = models.BooleanField(default=False)   # True = Admin added them directly (no offer from the volunteer)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            # "Pending offers waiting on me" (Admin, one emergency) / "my offers" (volunteer) lookups
            models.Index(fields=['emergency', 'status'], name='offer_emg_status_idx'),
            models.Index(fields=['volunteer', 'status'], name='offer_vol_status_idx'),
        ]
        constraints = [
            # A volunteer can have only ONE live offer (pending or confirmed) per emergency — stops
            # accidental double-submission, while still allowing a fresh offer after an earlier one
            # was declined (declined rows are excluded from this condition).
            models.UniqueConstraint(
                fields=['emergency', 'volunteer'],
                condition=models.Q(status__in=['PENDING', 'CONFIRMED']),
                name='offer_one_active_per_volunteer_per_emergency',
            ),
            # Only one CONFIRMED team lead per request
            models.UniqueConstraint(
                fields=['emergency'],
                condition=models.Q(is_lead=True, status='CONFIRMED'),
                name='offer_one_lead_per_emergency',
            ),
            models.CheckConstraint(condition=models.Q(status__in=OfferStatus.values), name='offer_status_valid'),
        ]

    def __str__(self):
        return f"{self.volunteer} -> {self.emergency.tracking_id} ({self.status})"

class CallRing(models.Model):
    """
    A short-lived "someone is calling you" signal for one emergency. The caller (volunteer, citizen or
    Admin) creates it when they start a voice/video call; everyone else allowed in that call sees an
    Incoming Call banner until they join, decline, or it expires (60 seconds) or the caller hangs up.
    """
    class Mode(models.TextChoices):
        AUDIO = 'audio', 'Voice call'
        VIDEO = 'video', 'Video call'

    RING_SECONDS = 60   # how long a ring stays visible to the other people

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='call_rings')
    caller = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='started_call_rings')
    mode = models.CharField(max_length=10, choices=Mode.choices, default=Mode.VIDEO)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    ended_at = models.DateTimeField(null=True, blank=True)   # set when the caller hangs up
    # People who already joined or declined this ring, so their banner goes away
    dismissed_by = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='dismissed_call_rings')

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['emergency', 'ended_at', '-created_at'], name='ring_emg_live_idx')]
        constraints = [models.CheckConstraint(condition=models.Q(mode__in=['audio', 'video']), name='ring_mode_valid')]

    def __str__(self):
        return f"{self.caller} -> {self.emergency.tracking_id} ({self.mode})"


class EmergencyMessage(models.Model):
    """One chat message on an emergency request. There are two separate threads (channels):
      REPORTER - the reporter talks with the confirmed volunteers. The Admin can read it but not write in it,
                 so the reporter only ever hears from the volunteers.
      TEAM     - the confirmed volunteers talk with the Admin (coordination). The reporter never sees it."""
    MAX_LENGTH = 1000

    class Channel(models.TextChoices):
        REPORTER = 'REPORTER', 'Reporter and volunteers'
        TEAM = 'TEAM', 'Volunteers and coordinator'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='messages')
    channel = models.CharField(max_length=10, choices=Channel.choices, default=Channel.REPORTER)
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='emergency_messages')
    body = models.TextField(max_length=MAX_LENGTH)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        indexes = [models.Index(fields=['emergency', 'channel', 'created_at'], name='msg_emg_chan_created_idx')]
        constraints = [
            models.CheckConstraint(condition=~models.Q(body=''), name='msg_body_not_empty'),
            models.CheckConstraint(condition=models.Q(channel__in=['REPORTER', 'TEAM']), name='msg_channel_valid'),
        ]

    def __str__(self):
        return f"{self.sender} on {self.emergency.tracking_id} [{self.channel}]: {self.body[:30]}"


class EmergencyChatRead(models.Model):
    """Where each person has read up to in one chat thread. Messages newer than `last_read_at`
    that someone else wrote are that person's unread count (so it survives reloads and other devices)."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.ForeignKey(EmergencyRequest, on_delete=models.CASCADE, related_name='chat_reads')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='chat_reads')
    channel = models.CharField(max_length=10, choices=EmergencyMessage.Channel.choices)
    last_read_at = models.DateTimeField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['emergency', 'user', 'channel'], name='chat_read_one_per_thread'),
            models.CheckConstraint(condition=models.Q(channel__in=['REPORTER', 'TEAM']), name='chat_read_channel_valid'),
        ]

    def __str__(self):
        return f"{self.user} read {self.emergency.tracking_id} [{self.channel}]"


class EmergencyFeedback(models.Model):
    """The reporter's rating of the response after the request is RESOLVED. One per request."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    emergency = models.OneToOneField(EmergencyRequest, on_delete=models.CASCADE, related_name='feedback')
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='emergency_feedback')
    rating = models.PositiveSmallIntegerField()
    # "Was the response fast and helpful?"  (null = not answered)
    response_helpful = models.BooleanField(null=True, blank=True)
    # "Were the responders courteous?"
    class Courtesy(models.TextChoices):
        YES = 'YES', 'Yes'
        NO = 'NO', 'No'
        NOT_SURE = 'NOT_SURE', 'Not sure'
    responders_courteous = models.CharField(max_length=10, choices=Courtesy.choices, blank=True, default='')
    comment = models.TextField(blank=True, default='', max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(rating__gte=1, rating__lte=5), name='feedback_rating_1_to_5'),
            models.CheckConstraint(
                condition=models.Q(responders_courteous__in=['', 'YES', 'NO', 'NOT_SURE']),
                name='feedback_courteous_valid',
            ),
        ]

    def __str__(self):
        return f"{self.emergency.tracking_id}: {self.rating}/5"


class Notification(models.Model):
    """
    Persistent in-app notification for one user (Admin, Volunteer, or Citizen).
    Created by emergencies/notifications.py and pushed immediately over the user's
    existing WebSocket (/ws/notifications/) so every open tab sees it live without polling.
    """
    class EventType(models.TextChoices):
        EMERGENCY_REPORTED = 'EMERGENCY_REPORTED', 'New Emergency'
        VOLUNTEER_OFFER = 'VOLUNTEER_OFFER', 'Volunteer Available'
        EMERGENCY_VERIFIED = 'EMERGENCY_VERIFIED', 'Emergency Verified'
        VOLUNTEER_ASSIGNED = 'VOLUNTEER_ASSIGNED', 'Volunteer Assigned'
        VOLUNTEER_DECLINED = 'VOLUNTEER_DECLINED', 'Offer Declined'
        STATUS_UPDATE = 'STATUS_UPDATE', 'Status Update'
        EMERGENCY_CANCELLED = 'EMERGENCY_CANCELLED', 'Cancelled'
        EMERGENCY_RESOLVED = 'EMERGENCY_RESOLVED', 'Resolved'
        CHAT_MESSAGE = 'CHAT_MESSAGE', 'New Message'
        CALL_AUDIO = 'CALL_AUDIO', 'Voice Call'
        CALL_VIDEO = 'CALL_VIDEO', 'Video Call'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications'
    )
    emergency = models.ForeignKey(
        EmergencyRequest, on_delete=models.CASCADE, null=True, blank=True, related_name='notifications'
    )
    event_type = models.CharField(max_length=32, choices=EventType.choices, db_index=True)
    title = models.CharField(max_length=160)
    message = models.TextField(max_length=500)
    priority = models.CharField(max_length=20, blank=True, default='')
    tracking_id = models.CharField(max_length=32, blank=True, default='')
    meta = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['recipient', 'is_read', '-created_at'], name='notif_recip_read_idx'),
            models.Index(fields=['recipient', 'event_type', '-created_at'], name='notif_recip_type_idx'),
        ]

    def __str__(self):
        return f"{self.recipient} [{self.event_type}] {self.title}"
