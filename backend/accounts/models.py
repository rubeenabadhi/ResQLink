import uuid
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models
from django.utils import timezone


def get_avatar_storage():
    """Profile photos live OUTSIDE the public /media/ folder; they are only served to their owner."""
    return FileSystemStorage(location=settings.BASE_DIR / 'private_media')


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

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = CustomUserManager()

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
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ['-created_at']

    def is_expired(self):
        return timezone.now() > self.expires_at

    def __str__(self):
        return f"OTP for {self.email} ({self.purpose}) - Exp: {self.expires_at}"