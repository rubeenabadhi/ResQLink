import time
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from rest_framework import serializers
from .jwt_auth import decode_jwt, generate_tokens_for_user, encode_jwt
from .models import UserRole

User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'role', 'role_display', 'phone_number', 'city',
            'skills', 'vehicle_type', 'is_available', 'is_verified'
        ]


class CitizenRegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})
    confirm_password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})

    class Meta:
        model = User
        fields = [
            'username', 'email', 'password', 'confirm_password',
            'first_name', 'last_name', 'phone_number', 'address', 'city',
            'emergency_contact_name', 'emergency_contact_phone'
        ]

    def validate(self, attrs):
        if attrs.get('password') != attrs.get('confirm_password'):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.role = UserRole.CITIZEN
        user.is_verified = True  # Citizens can report immediately
        user.set_password(password)
        user.save()
        return user


class VolunteerRegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})
    confirm_password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})

    class Meta:
        model = User
        fields = [
            'username', 'email', 'password', 'confirm_password',
            'first_name', 'last_name', 'phone_number', 'address', 'city',
            'emergency_contact_name', 'emergency_contact_phone',
            'skills', 'vehicle_type', 'experience_notes'
        ]
        extra_kwargs = {
            'skills': {'required': True},
            'phone_number': {'required': True}
        }

    def validate(self, attrs):
        if attrs.get('password') != attrs.get('confirm_password'):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.role = UserRole.VOLUNTEER
        user.is_verified = False  # Requires Admin/Coordinator approval
        user.set_password(password)
        user.save()
        return user


# Backward-compatible alias
RegisterSerializer = CitizenRegisterSerializer


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})

    def validate(self, attrs):
        username = attrs.get('username')
        password = attrs.get('password')

        user = None
        # Allow login by username or email
        if '@' in username:
            try:
                user_obj = User.objects.get(email__iexact=username)
                user = authenticate(username=user_obj.username, password=password)
            except (User.DoesNotExist, User.MultipleObjectsReturned):
                pass
        else:
            user = authenticate(username=username, password=password)

        if not user:
            raise serializers.ValidationError({"detail": "Invalid username or password."})

        if not user.is_active:
            raise serializers.ValidationError({"detail": "This user account is disabled."})

        tokens = generate_tokens_for_user(user)
        return {
            'user': UserSummarySerializer(user).data,
            'tokens': tokens
        }


class RefreshTokenSerializer(serializers.Serializer):
    refresh = serializers.CharField()

    def validate(self, attrs):
        refresh_token = attrs.get('refresh')
        payload = decode_jwt(refresh_token)

        if payload.get('token_type') != 'refresh':
            raise serializers.ValidationError({"refresh": "Provided token is not a refresh token."})

        user_id = payload.get('user_id')
        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            raise serializers.ValidationError({"refresh": "User associated with token not found."})

        if not user.is_active:
            raise serializers.ValidationError({"refresh": "User account is disabled."})

        now = int(time.time())
        access_lifetime = getattr(settings, 'JWT_ACCESS_TOKEN_LIFETIME_SECONDS', 60 * 60)
        new_access_payload = {
            'token_type': 'access',
            'user_id': str(user.id),
            'username': user.username,
            'email': user.email,
            'role': user.role,
            'iat': now,
            'exp': now + access_lifetime,
        }

        return {
            'access': encode_jwt(new_access_payload)
        }


class UserProfileSerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'role', 'role_display', 'phone_number', 'address', 'city',
            'emergency_contact_name', 'emergency_contact_phone',
            'skills', 'vehicle_type', 'experience_notes', 'is_available',
            'is_verified', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'username', 'role', 'role_display', 'is_verified', 'created_at', 'updated_at']


class VolunteerVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'phone_number', 'skills', 'vehicle_type', 'is_verified']
