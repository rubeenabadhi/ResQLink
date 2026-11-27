from django.contrib import admin
from .models import EmergencyRequest, EmergencyStatusUpdate


class EmergencyStatusUpdateInline(admin.TabularInline):
    model = EmergencyStatusUpdate
    extra = 1
    readonly_fields = ['created_at']


@admin.register(EmergencyRequest)
class EmergencyRequestAdmin(admin.ModelAdmin):
    list_display = [
        'tracking_id', 'title', 'emergency_type', 'severity',
        'status', 'reporter_type', 'reporter_phone', 'created_at'
    ]
    list_filter = ['status', 'emergency_type', 'severity', 'reporter_type', 'created_at']
    search_fields = ['tracking_id', 'title', 'address', 'reporter_name', 'reporter_phone']
    readonly_fields = ['id', 'tracking_id', 'guest_tracking_token', 'created_at', 'updated_at']
    inlines = [EmergencyStatusUpdateInline]


@admin.register(EmergencyStatusUpdate)
class EmergencyStatusUpdateAdmin(admin.ModelAdmin):
    list_display = ['emergency', 'status', 'updated_by', 'created_at']
    list_filter = ['status', 'created_at']
    readonly_fields = ['created_at']
