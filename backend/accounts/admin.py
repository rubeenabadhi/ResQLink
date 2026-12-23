from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import CustomUser


@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    list_display = ["username", "email", "role", "phone_number", "city", "is_verified", "is_staff"]
    list_filter = ["role", "is_verified", "is_staff", "is_active"]
    fieldsets = UserAdmin.fieldsets + (
        (
            "ResQLink Profile",
            {
                "fields": (
                    "role",
                    "phone_number",
                    "address",
                    "city",
                    "emergency_contact_name",
                    "emergency_contact_phone",
                    "is_verified",
                )
            },
        ),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            "ResQLink Profile",
            {
                "fields": (
                    "role",
                    "phone_number",
                    "address",
                    "city",
                    "emergency_contact_name",
                    "emergency_contact_phone",
                    "is_verified",
                )
            },
        ),
    )
