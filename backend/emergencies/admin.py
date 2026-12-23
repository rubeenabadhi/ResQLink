from django.contrib import admin
from .models import EmergencyRequest, EmergencyStatusUpdate, IncidentCategory, EmergencyMedia


class EmergencyStatusUpdateInline(admin.TabularInline):
    model = EmergencyStatusUpdate
    extra = 1
    readonly_fields = ["created_at"]


@admin.register(EmergencyRequest)
class EmergencyRequestAdmin(admin.ModelAdmin):
    list_display = [
        "tracking_id",
        "title",
        "emergency_type",
        "severity",
        "status",
        "reporter_type",
        "reporter_phone",
        "created_at",
    ]
    list_filter = ["status", "emergency_type", "severity", "reporter_type", "created_at"]
    # (category labels come from IncidentCategory)
    search_fields = ["tracking_id", "title", "address", "reporter_name", "reporter_phone"]
    readonly_fields = ["id", "tracking_id", "guest_tracking_token", "created_at", "updated_at"]
    inlines = [EmergencyStatusUpdateInline]


@admin.register(EmergencyStatusUpdate)
class EmergencyStatusUpdateAdmin(admin.ModelAdmin):
    list_display = ["emergency", "status", "updated_by", "created_at"]
    list_filter = ["status", "created_at"]
    readonly_fields = ["created_at"]


@admin.register(IncidentCategory)
class IncidentCategoryAdmin(admin.ModelAdmin):
    """The Admin adds, renames, reorders and hides emergency categories here."""

    list_display = ["name", "code", "default_severity", "is_active", "sort_order"]
    list_editable = ["is_active", "sort_order"]
    list_filter = ["is_active", "default_severity"]
    search_fields = ["name", "code"]


@admin.register(EmergencyMedia)
class EmergencyMediaAdmin(admin.ModelAdmin):
    list_display = ["emergency", "content_type", "size_bytes", "uploaded_at"]
    readonly_fields = ["emergency", "content_type", "size_bytes", "uploaded_at"]
