import uuid
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from config.storage_backends import private_storage


def get_avatar_storage():
    """Profile photos live OUTSIDE the public /media/ folder; they are only served to their owner.

    This function's BODY now just calls the one shared config.storage_backends.private_storage()
    (local disk, or S3 once AWS_* env vars are set — see that module). The function itself stays
    here, under this exact name, because migrations/0006_profile_avatar.py already serialized the
    dotted path accounts.models.get_avatar_storage — renaming or removing it would need a new
    migration for a field that hasn't actually changed.
    """
    return private_storage()


class UserRole(models.TextChoices):
    CITIZEN = 'CITIZEN', 'Citizen'
    VOLUNTEER = 'VOLUNTEER', 'Volunteer'
    ADMIN = 'ADMIN', 'Admin'


class CustomUserManager(BaseUserManager):
    def create_user(self, username, email=None, password=None, **extra_fields):
        if not username:
            raise ValueError("The Username field must be set")
        email = self.normalize_email(email)
        user = self.model(username=username, email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('role', UserRole.ADMIN)
        extra_fields.setdefault('is_verified', True)
        extra_fields.setdefault('is_email_verified', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self.create_user(username, email, password, **extra_fields)


class CustomUser(AbstractUser):
    Role = UserRole

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    role = models.CharField(
        max_length=20,
        choices=UserRole.choices,
        default=UserRole.CITIZEN,
        db_index=True
    )
    phone_number = models.CharField(max_length=20, blank=True, null=True)
    address = models.TextField(blank=True, null=True)
    city = models.CharField(max_length=100, blank=True, null=True)
    # Extra profile details shown on the My Profile page
    date_of_birth = models.DateField(blank=True, null=True)
    district = models.CharField(max_length=100, blank=True, null=True)
    state = models.CharField(max_length=100, blank=True, null=True)
    pincode = models.CharField(max_length=10, blank=True, null=True)

    # Profile picture (private file, served only by an authenticated endpoint)
    avatar = models.ImageField(storage=get_avatar_storage, upload_to='avatars/', blank=True, null=True)

    # Emergency Contact
    emergency_contact_name = models.CharField(max_length=150, blank=True, null=True)
    emergency_contact_phone = models.CharField(max_length=20, blank=True, null=True)

    # Volunteer specific fields
    skills = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="Skills/Specializations (e.g., Medical, Water Rescue, Swimming, First Aid, Driving)"
    )
    vehicle_type = models.CharField(
        max_length=100,
        blank=True,
        null=True,
        help_text="Vehicle capacity (e.g., None, Bike, Car, 4x4 Jeep, Boat)"
    )
    experience_notes = models.TextField(
        blank=True,
        null=True,
        help_text="Brief introduction, physical readiness, past rescue experience"
    )
    is_available = models.BooleanField(
        default=True,
        help_text="Volunteer active availability toggle"
    )

    # Email & Admin Verification flags
    is_email_verified = models.BooleanField(
        default=False,
        help_text="Verified via 6-digit Email OTP"
    )
    is_verified = models.BooleanField(
        default=False,
        help_text="Verified by Coordinator / Admin"
    )

    # Block details. Blocking = is_active False (login and every API call are then rejected);
    # these fields only record WHY, WHEN and BY WHOM, so the Admin panel can show it.
    block_reason = models.CharField(max_length=500, blank=True, default='')
    blocked_at = models.DateTimeField(blank=True, null=True)
    blocked_by = models.ForeignKey(
        'self', on_delete=models.SET_NULL, null=True, blank=True, related_name='blocked_users'
    )
    is_deleted = models.BooleanField(default=False, db_index=True)
    deleted_at = models.DateTimeField(blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = CustomUserManager()

    class Meta(AbstractUser.Meta):
        indexes = [
            # Admin user list: filter by role and active/blocked state
            models.Index(fields=['role', 'is_active'], name='user_role_active_idx'),
            # Volunteer matching: "verified, available volunteers" without scanning every user
            models.Index(fields=['role', 'is_verified', 'is_available'], name='user_volunteer_pool_idx'),
            # Newest-first lists and the dashboard's daily / weekly / monthly charts
            models.Index(fields=['-created_at'], name='user_created_idx'),
        ]
        constraints = [
            # One account per e-mail, ignoring upper/lower case (blank e-mails are allowed)
            models.UniqueConstraint(
                Lower('email'), name='user_email_unique_ci', condition=~models.Q(email=''),
            ),
            # The database itself rejects a role that is not citizen / volunteer / admin
            models.CheckConstraint(condition=models.Q(role__in=UserRole.values), name='user_role_valid'),
            # Soft delete is all-or-nothing: the flag and the timestamp always agree...
            models.CheckConstraint(
                condition=models.Q(is_deleted=False, deleted_at__isnull=True)
                | models.Q(is_deleted=True, deleted_at__isnull=False),
                name='user_deleted_flag_matches_time',
            ),
            # ...and a deleted account can never be active (cannot log in)
            models.CheckConstraint(
                condition=models.Q(is_deleted=False) | models.Q(is_active=False),
                name='user_deleted_is_inactive',
            ),
        ]

    ROLE_CITIZEN = UserRole.CITIZEN
    ROLE_VOLUNTEER = UserRole.VOLUNTEER
    ROLE_ADMIN = UserRole.ADMIN

    def __str__(self):
        return f"{self.username} [{self.get_role_display()}]"


class EmailOTP(models.Model):
    PURPOSE_REGISTRATION = 'REGISTRATION'
    PURPOSE_PASSWORD_RESET = 'PASSWORD_RESET'

    PURPOSE_CHOICES = [
        (PURPOSE_REGISTRATION, 'Registration Verification'),
        (PURPOSE_PASSWORD_RESET, 'Password Reset'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(db_index=True)
    otp = models.CharField(max_length=6)
    purpose = models.CharField(max_length=20, choices=PURPOSE_CHOICES, default=PURPOSE_REGISTRATION)
    is_verified = models.BooleanField(default=False)
    # Wrong guesses for this code. At MAX_FAILED_ATTEMPTS the code is dead and a new one must be requested.
    failed_attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    MAX_FAILED_ATTEMPTS = 5

    class Meta:
        ordering = ['-created_at']
        indexes = [
            # Every OTP lookup filters on exactly these three columns
            models.Index(fields=['email', 'purpose', 'is_verified'], name='otp_lookup_idx'),
            # Clean-up jobs delete expired codes by date
            models.Index(fields=['expires_at'], name='otp_expiry_idx'),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(otp__regex=r'^[0-9]{6}$'), name='otp_six_digits'),
            models.CheckConstraint(condition=models.Q(expires_at__gt=models.F('created_at')), name='otp_expiry_after_creation'),
            models.CheckConstraint(condition=models.Q(failed_attempts__lte=10), name='otp_attempts_sane'),
        ]

    def is_locked(self):
        """True once too many wrong codes were entered."""
        return self.failed_attempts >= self.MAX_FAILED_ATTEMPTS

    def is_expired(self):
        return timezone.now() > self.expires_at

    def __str__(self):
        return f"OTP for {self.email} ({self.purpose}) - Exp: {self.expires_at}"