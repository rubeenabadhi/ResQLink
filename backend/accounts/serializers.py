import re
import time
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.utils import timezone
from rest_framework import serializers
from .jwt_auth import decode_jwt, generate_tokens_for_user, encode_jwt
from .models import UserRole, EmailOTP
from .utils import create_and_send_otp
from . import validators as v

User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    has_avatar = serializers.SerializerMethodField()

    def get_has_avatar(self, obj):
        return bool(obj.avatar)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name', 'has_avatar',
            'role', 'role_display', 'phone_number', 'city',
            'skills', 'vehicle_type', 'is_available',
            'is_email_verified', 'is_verified'
        ]


class AccountFieldRulesMixin:
    """Field-level rules shared by registration and profile serializers (see accounts/validators.py)."""

    def validate_first_name(self, value):
        return v.clean_name(value, 'First name')

    def validate_last_name(self, value):
        # Last name may be a single initial (e.g. "S"), so it only needs 1 letter
        return v.clean_name(value, 'Last name', min_len=1)

    def validate_phone_number(self, value):
        return v.clean_phone(value, 'Phone number') if (value or '').strip() else None

    def validate_city(self, value):
        return v.clean_place(value, 'City') if (value or '').strip() else None

    def validate_address(self, value):
        return v.clean_address(value, 'Address') if (value or '').strip() else None

    def validate_emergency_contact_name(self, value):
        return v.clean_name(value, 'Contact name') if (value or '').strip() else None

    def validate_emergency_contact_phone(self, value):
        return v.clean_phone(value, 'Contact phone') if (value or '').strip() else None


class CitizenRegisterSerializer(AccountFieldRulesMixin, serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})
    confirm_password = serializers.CharField(write_only=True, min_length=8, style={'input_type': 'password'})

    class Meta:
        model = User
        fields = [
            'username', 'email', 'password', 'confirm_password',
            'first_name', 'last_name', 'phone_number', 'address', 'city',
            'emergency_contact_name', 'emergency_contact_phone'
        ]
        extra_kwargs = {
            'email': {'required': True}
        }

    def validate_username(self, value):
        return v.clean_username(value)

    def validate_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        if attrs.get('password') != attrs.get('confirm_password'):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        if User.objects.filter(email__iexact=attrs.get('email')).exists():
            raise serializers.ValidationError({"email": "A user with this email already exists."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.role = UserRole.CITIZEN
        user.is_email_verified = False  # Requires OTP verification
        user.is_verified = True        # Active citizen status
        user.set_password(password)
        user.save()

        # Send Email OTP
        create_and_send_otp(user.email, purpose=EmailOTP.PURPOSE_REGISTRATION)
        return user


class VolunteerRegisterSerializer(AccountFieldRulesMixin, serializers.ModelSerializer):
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
            'email': {'required': True},
            'skills': {'required': True},
            'phone_number': {'required': True}
        }

    def validate_username(self, value):
        return v.clean_username(value)

    def validate_password(self, value):
        return v.check_password_strength(value)

    def validate_phone_number(self, value):
        # Volunteers must give a phone number so coordinators can reach them
        return v.clean_phone(value, 'Phone number')

    def validate(self, attrs):
        if attrs.get('password') != attrs.get('confirm_password'):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        if User.objects.filter(email__iexact=attrs.get('email')).exists():
            raise serializers.ValidationError({"email": "A user with this email already exists."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.role = UserRole.VOLUNTEER
        user.is_email_verified = False  # Requires OTP verification
        user.is_verified = False        # Requires Admin/Coordinator approval
        user.set_password(password)
        user.save()

        # Send Email OTP
        create_and_send_otp(user.email, purpose=EmailOTP.PURPOSE_REGISTRATION)
        return user


RegisterSerializer = CitizenRegisterSerializer


class VerifyEmailOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6, min_length=6)

    def validate(self, attrs):
        email = attrs.get('email').strip().lower()
        otp = attrs.get('otp').strip()

        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            raise serializers.ValidationError({"email": "User with this email not found."})

        try:
            otp_record = EmailOTP.objects.filter(
                email__iexact=email,
                purpose=EmailOTP.PURPOSE_REGISTRATION,
                is_verified=False
            ).latest('created_at')
        except EmailOTP.DoesNotExist:
            raise serializers.ValidationError({"otp": "No active registration OTP found. Please request a new one."})

        if otp_record.is_expired():
            raise serializers.ValidationError({"otp": "This OTP has expired. Please request a new code."})

        if otp_record.otp != otp:
            raise serializers.ValidationError({"otp": "Invalid verification code."})

        # Mark verified
        otp_record.is_verified = True
        otp_record.save()

        user.is_email_verified = True
        user.save()

        tokens = generate_tokens_for_user(user)
        return {
            "message": "Email address verified successfully.",
            "user": UserSummarySerializer(user).data,
            "tokens": tokens
        }


class ResendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    purpose = serializers.ChoiceField(
        choices=EmailOTP.PURPOSE_CHOICES,
        default=EmailOTP.PURPOSE_REGISTRATION
    )

    def validate(self, attrs):
        email = attrs.get('email').strip().lower()
        if not User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError({"email": "No account found with this email."})
        return attrs


class ForgotPasswordRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate(self, attrs):
        email = attrs.get('email').strip().lower()
        try:
            user = User.objects.get(email__iexact=email)
            attrs['user'] = user
        except User.DoesNotExist:
            raise serializers.ValidationError({"email": "No account registered with this email address."})
        return attrs


class ResetPasswordWithOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6, min_length=6)
    new_password = serializers.CharField(min_length=8, write_only=True, style={'input_type': 'password'})
    confirm_password = serializers.CharField(min_length=8, write_only=True, style={'input_type': 'password'})

    def validate_new_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        if attrs.get('new_password') != attrs.get('confirm_password'):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})

        email = attrs.get('email').strip().lower()
        otp = attrs.get('otp').strip()

        try:
            user = User.objects.get(email__iexact=email)
            attrs['user'] = user
        except User.DoesNotExist:
            raise serializers.ValidationError({"email": "User not found."})

        try:
            otp_record = EmailOTP.objects.filter(
                email__iexact=email,
                purpose=EmailOTP.PURPOSE_PASSWORD_RESET,
                is_verified=False
            ).latest('created_at')
        except EmailOTP.DoesNotExist:
            raise serializers.ValidationError({"otp": "No password reset request found. Please request a new code."})

        if otp_record.is_expired():
            raise serializers.ValidationError({"otp": "This reset code has expired."})

        if otp_record.otp != otp:
            raise serializers.ValidationError({"otp": "Invalid reset code."})

        attrs['otp_record'] = otp_record
        return attrs

    def save(self):
        user = self.validated_data['user']
        otp_record = self.validated_data['otp_record']

        user.set_password(self.validated_data['new_password'])
        user.save()

        otp_record.is_verified = True
        otp_record.save()
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True, style={'input_type': 'password'})

    def validate(self, attrs):
        username = attrs.get('username')
        password = attrs.get('password')

        user = None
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


class UserProfileSerializer(AccountFieldRulesMixin, serializers.ModelSerializer):
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    # Short human-friendly ID shown on the profile (derived from the UUID, never stored)
    citizen_code = serializers.SerializerMethodField()
    has_avatar = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'citizen_code', 'has_avatar', 'has_password', 'username', 'email', 'first_name', 'last_name',
            'role', 'role_display', 'phone_number', 'date_of_birth',
            'address', 'city', 'district', 'state', 'pincode',
            'emergency_contact_name', 'emergency_contact_phone',
            'skills', 'vehicle_type', 'experience_notes', 'is_available',
            'is_email_verified', 'is_verified', 'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'citizen_code', 'has_avatar', 'has_password', 'username', 'email', 'role', 'role_display',
            'is_email_verified', 'is_verified', 'created_at', 'updated_at'
        ]

    def get_has_avatar(self, obj):
        return bool(obj.avatar)

    def get_has_password(self, obj):
        # False for Google-only accounts (they never set a password)
        return obj.has_usable_password()

    def get_citizen_code(self, obj):
        prefix = 'CTZ' if obj.role == 'CITIZEN' else ('VOL' if obj.role == 'VOLUNTEER' else 'ADM')
        return f"{prefix}-{str(obj.id).split('-')[0][:8].upper()}"

    # --- field validation (the profile is user-editable, so never trust the input) ---
    def validate_district(self, value):
        return v.clean_place(value, 'District') if (value or '').strip() else None

    def validate_state(self, value):
        return v.clean_place(value, 'State') if (value or '').strip() else None

    def validate_pincode(self, value):
        return v.clean_pincode(value) if (value or '').strip() else None

    def validate_date_of_birth(self, value):
        return v.clean_dob(value) if value else value

    def validate_skills(self, value):
        return (value or '').strip()[:255]

    def validate_experience_notes(self, value):
        return (value or '').strip()[:1000]


class VolunteerVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            'id', 'username', 'first_name', 'last_name', 'email',
            'phone_number', 'skills', 'vehicle_type', 'is_available',
            'is_email_verified', 'is_verified'
        ]


class GoogleAuthSerializer(serializers.Serializer):
    # The browser sends ONLY the access token from Google's popup; identity comes from Google, not the client.
    access_token = serializers.CharField(write_only=True)

    def validate(self, attrs):
        import secrets
        from .google_auth import verify_google_access_token, GoogleAuthError

        try:
            google = verify_google_access_token(attrs['access_token'])
        except GoogleAuthError as exc:
            raise serializers.ValidationError({"detail": str(exc)})

        email = google['email']
        try:
            user = User.objects.get(email__iexact=email)
        except User.DoesNotExist:
            # First Google sign-in = new Citizen (email already verified by Google)
            username = email.split('@')[0] + "_" + secrets.token_hex(2)
            user = User.objects.create_user(
                username=username,
                email=email,
                first_name=google['first_name'],
                last_name=google['last_name'],
                role=UserRole.CITIZEN,
                is_email_verified=True,
                is_verified=True,
                password=secrets.token_urlsafe(16)
            )

        # Admin must always use the password login (Google can never open the Admin account)
        if user.role == UserRole.ADMIN:
            raise serializers.ValidationError({"detail": "Admin accounts must sign in with email and password."})

        if not user.is_active:
            raise serializers.ValidationError({"detail": "This user account is disabled."})

        tokens = generate_tokens_for_user(user)
        return {
            'user': UserSummarySerializer(user).data,
            'tokens': tokens
        }


class ChangePasswordSerializer(serializers.Serializer):
    """Logged-in user changes their own password (must prove they know the current one)."""
    current_password = serializers.CharField(write_only=True, required=False, allow_blank=True, style={'input_type': 'password'})
    new_password = serializers.CharField(write_only=True, style={'input_type': 'password'})
    confirm_password = serializers.CharField(write_only=True, style={'input_type': 'password'})

    def validate_new_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        user = self.context['request'].user
        # Google-only accounts have no current password to check
        if user.has_usable_password():
            current = attrs.get('current_password', '')
            if not current:
                raise serializers.ValidationError({'current_password': 'Enter your current password.'})
            if not user.check_password(current):
                raise serializers.ValidationError({'current_password': 'Current password is incorrect.'})
            if current == attrs['new_password']:
                raise serializers.ValidationError({'new_password': 'New password must be different from the current one.'})
        if attrs['new_password'] != attrs['confirm_password']:
            raise serializers.ValidationError({'confirm_password': 'Passwords do not match.'})
        return attrs

    def save(self):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save(update_fields=['password', 'updated_at'])
        return user