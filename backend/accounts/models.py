import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models


class UserRole(models.TextChoices):
    CITIZEN = 'CITIZEN', 'Citizen'
    VOLUNTEER = 'VOLUNTEER', 'Volunteer'
    ADMIN = 'ADMIN', 'Admin'
    GUEST = 'GUEST', 'Guest'


class CustomUser(AbstractUser):
    # Role choices mapped from UserRole enum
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
    emergency_contact_name = models.CharField(max_length=150, blank=True, null=True)
    emergency_contact_phone = models.CharField(max_length=20, blank=True, null=True)
    is_verified = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Backward compatibility attributes
    ROLE_CITIZEN = UserRole.CITIZEN
    ROLE_VOLUNTEER = UserRole.VOLUNTEER
    ROLE_ADMIN = UserRole.ADMIN
    ROLE_GUEST = UserRole.GUEST

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"
