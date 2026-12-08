import re
from rest_framework import serializers
from .models import (
    EmergencyRequest, EmergencyStatusUpdate, IncidentCategory,
    generate_guest_token, generate_tracking_id,
)


class CategoryLabelMixin(serializers.Serializer):
    """Shows the Admin-managed category name instead of the raw code (one DB query per serializer)."""
    emergency_type_display = serializers.SerializerMethodField()

    def get_emergency_type_display(self, obj):
        if not hasattr(self, '_category_names'):
            self._category_names = dict(IncidentCategory.objects.values_list('code', 'name'))
        return self._category_names.get(obj.emergency_type, obj.emergency_type)


class ReportValidationMixin:
    """Checks shared by the citizen and guest report serializers."""

    def validate_emergency_type(self, value):
        # Only categories the Admin has left active may be reported
        if not IncidentCategory.objects.filter(code=value, is_active=True).exists():
            raise serializers.ValidationError('Unknown or inactive emergency category.')
        return value

    def validate_latitude(self, value):
        if value is not None and not -90 <= value <= 90:
            raise serializers.ValidationError('Latitude must be between -90 and 90.')
        return value

    def validate_longitude(self, value):
        if value is not None and not -180 <= value <= 180:
            raise serializers.ValidationError('Longitude must be between -180 and 180.')
        return value

    def validate_affected_people_count(self, value):
        if value < 1 or value > 10000:
            raise serializers.ValidationError('Enter a number between 1 and 10000.')
        return value

    @staticmethod
    def build_title(data):
        # The report form has no title box: make one from the category name and the place
        cat = IncidentCategory.objects.filter(code=data.get('emergency_type')).first()
        name = cat.name if cat else 'Emergency'
        return f"{name}: {(data.get('address') or '').strip()[:120]}"[:200]


PHONE_RE = re.compile(r'^\+?[0-9][0-9 \-]{6,18}$')


def validate_phone_value(value):
    if not PHONE_RE.match((value or '').strip()):
        raise serializers.ValidationError('Enter a valid phone number.')
    return value.strip()


class EmergencyStatusUpdateSerializer(serializers.ModelSerializer):
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model = EmergencyStatusUpdate
        fields = ['id', 'status', 'notes', 'updated_by_name', 'created_at']

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.username
        return "System"


class EmergencyListSerializer(CategoryLabelMixin, serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)

    class Meta:
        model = EmergencyRequest
        fields = [
            'id', 'tracking_id', 'title', 'emergency_type', 'emergency_type_display',
            'severity', 'severity_display', 'status', 'status_display',
            'address', 'landmark', 'latitude', 'longitude',   # lat/lng are used by the dashboard map
            'affected_people_count', 'created_at', 'updated_at'
        ]


class EmergencyDetailSerializer(CategoryLabelMixin, serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)
    status_history = EmergencyStatusUpdateSerializer(many=True, read_only=True)

    class Meta:
        model = EmergencyRequest
        fields = [
            'id', 'tracking_id', 'reporter_type', 'reporter_name', 'reporter_phone',
            'title', 'description', 'emergency_type', 'emergency_type_display',
            'severity', 'severity_display', 'status', 'status_display',
            'latitude', 'longitude', 'address', 'landmark', 'affected_people_count',
            'requires_ambulance', 'requires_fire_service', 'requires_police',
            'created_at', 'updated_at', 'status_history'
        ]


class CitizenEmergencyCreateSerializer(ReportValidationMixin, serializers.ModelSerializer):
    # Optional: the citizen may give a different contact number for this report
    reporter_phone = serializers.CharField(required=False, allow_blank=True, max_length=25)

    class Meta:
        model = EmergencyRequest
        extra_kwargs = {'title': {'required': False, 'allow_blank': True}}
        fields = [
            'reporter_phone', 'title', 'description', 'emergency_type', 'severity',
            'latitude', 'longitude', 'address', 'landmark', 'affected_people_count',
            'requires_ambulance', 'requires_fire_service', 'requires_police'
        ]

    def create(self, validated_data):
        request = self.context.get('request')
        user = request.user if request and request.user.is_authenticated else None

        reporter_name = ""
        reporter_phone = validated_data.pop('reporter_phone', '') or ""
        if user:
            reporter_name = user.get_full_name() or user.username
            reporter_phone = reporter_phone or user.phone_number or ""
        if not validated_data.get('title'):
            validated_data['title'] = self.build_title(validated_data)

        emergency = EmergencyRequest.objects.create(
            reporter=user,
            reporter_type=EmergencyRequest.REPORTER_CITIZEN,
            reporter_name=reporter_name,
            reporter_phone=reporter_phone,
            **validated_data
        )

        # Record initial status
        EmergencyStatusUpdate.objects.create(
            emergency=emergency,
            status=EmergencyRequest.STATUS_REPORTED,
            notes="Emergency request reported by citizen.",
            updated_by=user
        )
        return emergency


class GuestEmergencyCreateSerializer(ReportValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = EmergencyRequest
        extra_kwargs = {
            'title': {'required': False, 'allow_blank': True},
            'reporter_name': {'required': False, 'allow_blank': True},
        }
        fields = [
            'reporter_name', 'reporter_phone',
            'title', 'description', 'emergency_type', 'severity',
            'latitude', 'longitude', 'address', 'landmark', 'affected_people_count',
            'requires_ambulance', 'requires_fire_service', 'requires_police'
        ]

    def validate_reporter_phone(self, value):
        # A guest must leave a number so responders can call back
        return validate_phone_value(value)

    def create(self, validated_data):
        validated_data['reporter_name'] = (validated_data.get('reporter_name') or '').strip() or 'Anonymous'
        if not validated_data.get('title'):
            validated_data['title'] = self.build_title(validated_data)
        guest_token = generate_guest_token()
        emergency = EmergencyRequest.objects.create(
            reporter=None,
            reporter_type=EmergencyRequest.REPORTER_GUEST,
            guest_tracking_token=guest_token,
            **validated_data
        )

        # Record initial status
        EmergencyStatusUpdate.objects.create(
            emergency=emergency,
            status=EmergencyRequest.STATUS_REPORTED,
            notes="Emergency request reported anonymously by guest."
        )
        return emergency


class GuestTrackingSerializer(CategoryLabelMixin, serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)
    status_history = EmergencyStatusUpdateSerializer(many=True, read_only=True)

    class Meta:
        model = EmergencyRequest
        fields = [
            'tracking_id', 'title', 'emergency_type', 'emergency_type_display',
            'severity', 'severity_display', 'status', 'status_display',
            'address', 'landmark', 'latitude', 'longitude', 'affected_people_count',   # pin + count for the tracking page
            'created_at', 'updated_at', 'status_history'
        ]


class GuestTrackQuerySerializer(serializers.Serializer):
    tracking_id = serializers.CharField(required=True)
    token = serializers.CharField(required=False, allow_blank=True, default="")  # optional for logged-in owners