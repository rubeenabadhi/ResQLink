from rest_framework import serializers
from .models import EmergencyRequest, EmergencyStatusUpdate, generate_guest_token, generate_tracking_id


class EmergencyStatusUpdateSerializer(serializers.ModelSerializer):
    updated_by_name = serializers.SerializerMethodField()

    class Meta:
        model = EmergencyStatusUpdate
        fields = ['id', 'status', 'notes', 'updated_by_name', 'created_at']

    def get_updated_by_name(self, obj):
        if obj.updated_by:
            return obj.updated_by.get_full_name() or obj.updated_by.username
        return "System"


class EmergencyListSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    emergency_type_display = serializers.CharField(source='get_emergency_type_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)

    class Meta:
        model = EmergencyRequest
        fields = [
            'id', 'tracking_id', 'title', 'emergency_type', 'emergency_type_display',
            'severity', 'severity_display', 'status', 'status_display',
            'address', 'landmark', 'affected_people_count', 'created_at', 'updated_at'
        ]


class EmergencyDetailSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    emergency_type_display = serializers.CharField(source='get_emergency_type_display', read_only=True)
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


class CitizenEmergencyCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmergencyRequest
        fields = [
            'title', 'description', 'emergency_type', 'severity',
            'latitude', 'longitude', 'address', 'landmark', 'affected_people_count',
            'requires_ambulance', 'requires_fire_service', 'requires_police'
        ]

    def create(self, validated_data):
        request = self.context.get('request')
        user = request.user if request and request.user.is_authenticated else None

        reporter_name = ""
        reporter_phone = ""
        if user:
            reporter_name = user.get_full_name() or user.username
            reporter_phone = user.phone_number or ""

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


class GuestEmergencyCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmergencyRequest
        fields = [
            'reporter_name', 'reporter_phone',
            'title', 'description', 'emergency_type', 'severity',
            'latitude', 'longitude', 'address', 'landmark', 'affected_people_count',
            'requires_ambulance', 'requires_fire_service', 'requires_police'
        ]

    def create(self, validated_data):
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


class GuestTrackingSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    emergency_type_display = serializers.CharField(source='get_emergency_type_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)
    status_history = EmergencyStatusUpdateSerializer(many=True, read_only=True)

    class Meta:
        model = EmergencyRequest
        fields = [
            'tracking_id', 'title', 'emergency_type', 'emergency_type_display',
            'severity', 'severity_display', 'status', 'status_display',
            'address', 'landmark', 'created_at', 'updated_at', 'status_history'
        ]


class GuestTrackQuerySerializer(serializers.Serializer):
    tracking_id = serializers.CharField(required=True)
    token = serializers.CharField(required=True)
