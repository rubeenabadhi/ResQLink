import secrets
import time

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import F
from rest_framework import serializers

from . import validators as v
from .auth_helpers import authenticate_by_identifier
from .jwt_auth import decode_jwt, encode_jwt, generate_tokens_for_user
from .models import EmailOTP, UserRole
from .utils import create_and_send_otp, resend_wait_seconds

User = get_user_model()

# (nothing saved yet, code expired, wrong code) - the text the user sees for each OTP purpose
OTP_MESSAGES = {
    EmailOTP.PURPOSE_REGISTRATION: (
        "No active registration OTP found. Please request a new one.",
        "This OTP has expired. Please request a new code.",
        "Invalid verification code.",
    ),
    EmailOTP.PURPOSE_PASSWORD_RESET: (
        "No password reset request found. Please request a new code.",
        "This reset code has expired.",
        "Invalid reset code.",
    ),
}


def normalize_email(value):
    """Emails are compared in lower case everywhere (the database lookups use __iexact as well)."""
    return value.strip().lower()


def get_user_by_email(email):
    """The user with this email, or None. One query, no try/except."""
    return User.objects.filter(email__iexact=email).first()


OTP_LOCKED_MESSAGE = "Too many wrong attempts. Please request a new code."


def check_resend_cooldown(email, purpose):
    """Blocks code spamming: one new code per OTP_RESEND_COOLDOWN_SECONDS (matches the frontend timer)."""
    wait = resend_wait_seconds(email, purpose)
    if wait:
        raise serializers.ValidationError({"email": f"Please wait {wait} seconds before requesting another code."})


def verify_otp(email, code, purpose):
    """
    Returns the matching OTP record, or raises a ValidationError on {'otp': ...}.
    Meta.ordering of EmailOTP is newest-first, so .first() is the latest code the user was sent.
    """
    missing, expired, invalid = OTP_MESSAGES[purpose]
    record = EmailOTP.objects.filter(email__iexact=email, purpose=purpose, is_verified=False).first()
    if record is None:
        raise serializers.ValidationError({"otp": missing})
    if record.is_expired():
        raise serializers.ValidationError({"otp": expired})
    if record.is_locked():
        # A 6-digit code has only 1,000,000 values, so unlimited guessing would break it
        raise serializers.ValidationError({"otp": OTP_LOCKED_MESSAGE})
    # compare_digest takes the same time for right and wrong codes, so timing cannot leak digits
    if not secrets.compare_digest(record.otp, code.strip()):
        # F() increments inside the database, so two parallel guesses cannot both be counted as one
        EmailOTP.objects.filter(pk=record.pk).update(failed_attempts=F("failed_attempts") + 1)
        raise serializers.ValidationError({"otp": invalid})
    return record


class AvatarFlagMixin(serializers.Serializer):
    """Adds has_avatar (the photo itself is private and fetched through its own endpoint)."""

    has_avatar = serializers.SerializerMethodField()

    def get_has_avatar(self, obj):
        return bool(obj.avatar)


class UserSummarySerializer(AvatarFlagMixin, serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "has_avatar",
            "role",
            "role_display",
            "phone_number",
            "city",
            "skills",
            "vehicle_type",
            "is_available",
            "is_email_verified",
            "is_verified",
        ]


class AccountFieldRulesMixin:
    """Field-level rules shared by registration and profile serializers (see accounts/validators.py)."""

    def validate_first_name(self, value):
        return v.clean_name(value, "First name")

    def validate_last_name(self, value):
        # Last name may be a single initial (e.g. "S"), so it only needs 1 letter
        return v.clean_name(value, "Last name", min_len=1)

    def validate_phone_number(self, value):
        if not (value or "").strip():
            return None
        phone = v.clean_phone(value, "Phone number")
        # On a profile update `self.instance` is the user: their own number is allowed to stay
        instance = getattr(self, "instance", None)
        return v.ensure_phone_unique(
            phone, current_phone=getattr(instance, "phone_number", None), exclude_pk=getattr(instance, "pk", None)
        )

    def validate_city(self, value):
        return v.clean_place(value, "City") if (value or "").strip() else None

    def validate_address(self, value):
        return v.clean_address(value, "Address") if (value or "").strip() else None

    def validate_emergency_contact_name(self, value):
        return v.clean_name(value, "Contact name") if (value or "").strip() else None

    def validate_emergency_contact_phone(self, value):
        return v.clean_phone(value, "Contact phone") if (value or "").strip() else None


class PasswordConfirmMixin:
    """
    Cross-field rule used by every form that has two password boxes.
    Set `password_field` to the name of the first box ('password' or 'new_password').
    """

    password_field = "password"

    def check_passwords_match(self, attrs):
        if attrs.get(self.password_field) != attrs.get("confirm_password"):
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})


# ----------------------------------------------------------------------------
# Registration
# ----------------------------------------------------------------------------
class BaseRegisterSerializer(PasswordConfirmMixin, AccountFieldRulesMixin, serializers.ModelSerializer):
    """
    Everything Citizen and Volunteer sign-up have in common. A subclass only says which role it creates
    and which extra fields it accepts.

    Why `password` and `confirm_password` are declared by hand (the other fields come from the model):
      * `password` IS a model field, but the automatic version would be readable in the response and has
        no strength rule. Declaring it makes it write_only (the hash is never sent back).
      * `confirm_password` does not exist on the model at all, so it must be declared to be accepted.
    The strength rule itself (8+ characters, upper/lower/number/special) lives in validate_password().
    """

    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    confirm_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    # Overridden by the subclasses
    role = None
    is_verified = False  # True = usable at once, False = needs Admin approval

    class Meta:
        model = User
        fields = [
            "username",
            "email",
            "password",
            "confirm_password",
            "first_name",
            "last_name",
            "phone_number",
            "address",
            "city",
            "emergency_contact_name",
            "emergency_contact_phone",
        ]
        extra_kwargs = {"email": {"required": True}}

    def validate_username(self, value):
        return v.clean_username(value)

    def validate_email(self, value):
        email = normalize_email(value)
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return email

    def validate_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        self.check_passwords_match(attrs)
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        validated_data.pop("confirm_password")
        password = validated_data.pop("password")
        user = User.objects.create_user(
            password=password,
            role=self.role,
            is_verified=self.is_verified,
            is_email_verified=False,  # becomes True after the OTP step
            **validated_data,
        )
        # Send the code only after the user row is really committed
        transaction.on_commit(lambda: create_and_send_otp(user.email, EmailOTP.PURPOSE_REGISTRATION))
        return user


class CitizenRegisterSerializer(BaseRegisterSerializer):
    role = UserRole.CITIZEN
    is_verified = True  # a citizen is active as soon as the email is verified


class VolunteerRegisterSerializer(BaseRegisterSerializer):
    role = UserRole.VOLUNTEER
    is_verified = False  # a volunteer also needs Admin / Coordinator approval

    class Meta(BaseRegisterSerializer.Meta):
        fields = BaseRegisterSerializer.Meta.fields + ["skills", "vehicle_type", "experience_notes"]
        extra_kwargs = {
            **BaseRegisterSerializer.Meta.extra_kwargs,
            "skills": {"required": True},
            "phone_number": {"required": True},  # coordinators must be able to call a volunteer
        }

    def validate_phone_number(self, value):
        # Required for volunteers, and also must not belong to another account
        phone = v.clean_phone(value, "Phone number")
        return v.ensure_phone_unique(phone)


# ----------------------------------------------------------------------------
# OTP, password reset, login, tokens
# ----------------------------------------------------------------------------
class VerifyEmailOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6, min_length=6)

    def validate(self, attrs):
        email = normalize_email(attrs["email"])
        user = get_user_by_email(email)
        if user is None:
            raise serializers.ValidationError({"email": "User with this email not found."})

        # verify_otp() is called OUTSIDE any atomic block: on a wrong guess it counts the attempt
        # (an UPDATE that must survive), then raises. Wrapping this in @transaction.atomic would
        # undo that UPDATE together with the raised error, and the attempt limit would never bite.
        record = verify_otp(email, attrs["otp"], EmailOTP.PURPOSE_REGISTRATION)

        with transaction.atomic():
            record.is_verified = True
            record.save(update_fields=["is_verified"])
            user.is_email_verified = True
            user.save(update_fields=["is_email_verified", "updated_at"])

        return {
            "message": "Email address verified successfully.",
            "user": UserSummarySerializer(user).data,
            "tokens": generate_tokens_for_user(user),
        }


class ResendOTPSerializer(serializers.Serializer):
    email = serializers.EmailField()
    purpose = serializers.ChoiceField(choices=EmailOTP.PURPOSE_CHOICES, default=EmailOTP.PURPOSE_REGISTRATION)

    def validate_email(self, value):
        email = normalize_email(value)
        user = get_user_by_email(email)
        if user is None or user.is_deleted or not user.is_active:
            raise serializers.ValidationError("No active account found with this email.")
        return email

    def validate(self, attrs):
        check_resend_cooldown(attrs["email"], attrs["purpose"])
        return attrs


class ForgotPasswordRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate(self, attrs):
        user = get_user_by_email(normalize_email(attrs["email"]))
        if user is None or user.is_deleted or not user.is_active:
            raise serializers.ValidationError({"email": "No active account registered with this email address."})
        check_resend_cooldown(user.email, EmailOTP.PURPOSE_PASSWORD_RESET)
        attrs["user"] = user
        return attrs


class ResetPasswordWithOTPSerializer(PasswordConfirmMixin, serializers.Serializer):
    password_field = "new_password"

    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6, min_length=6)
    new_password = serializers.CharField(write_only=True, style={"input_type": "password"})
    confirm_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate_new_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        self.check_passwords_match(attrs)
        email = normalize_email(attrs["email"])
        user = get_user_by_email(email)
        if user is None:
            raise serializers.ValidationError({"email": "User not found."})
        attrs["user"] = user
        attrs["otp_record"] = verify_otp(email, attrs["otp"], EmailOTP.PURPOSE_PASSWORD_RESET)
        return attrs

    @transaction.atomic
    def save(self):
        user = self.validated_data["user"]
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        otp_record = self.validated_data["otp_record"]
        otp_record.is_verified = True
        otp_record.save(update_fields=["is_verified"])
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()  # the box accepts a username OR an email
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate(self, attrs):
        # Q(username__iexact) | Q(email__iexact) inside authenticate_by_identifier: one query, no '@' guessing
        user = authenticate_by_identifier(attrs["username"], attrs["password"])
        # Same message for "no such user" and "wrong password" so nobody can probe which accounts exist
        if user is None:
            raise serializers.ValidationError({"detail": "Invalid username or password."})
        if user.is_deleted:
            raise serializers.ValidationError({"detail": "This account has been deleted."})
        if not user.is_active:
            raise serializers.ValidationError({"detail": "This user account is disabled."})
        return {"user": UserSummarySerializer(user).data, "tokens": generate_tokens_for_user(user)}


class RefreshTokenSerializer(serializers.Serializer):
    refresh = serializers.CharField()

    def validate(self, attrs):
        payload = decode_jwt(attrs["refresh"])
        if payload.get("token_type") != "refresh":
            raise serializers.ValidationError({"refresh": "Provided token is not a refresh token."})

        user = User.objects.filter(id=payload.get("user_id")).first()
        if user is None:
            raise serializers.ValidationError({"refresh": "User associated with token not found."})
        if not user.is_active:
            raise serializers.ValidationError({"refresh": "User account is disabled."})

        now = int(time.time())
        access_lifetime = getattr(settings, "JWT_ACCESS_TOKEN_LIFETIME_SECONDS", 60 * 60)
        return {
            "access": encode_jwt(
                {
                    "token_type": "access",
                    "user_id": str(user.id),
                    "username": user.username,
                    "email": user.email,
                    "role": user.role,
                    "iat": now,
                    "exp": now + access_lifetime,
                }
            )
        }


class UserProfileSerializer(AvatarFlagMixin, AccountFieldRulesMixin, serializers.ModelSerializer):
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    # Short human-friendly ID shown on the profile (derived from the UUID, never stored)
    citizen_code = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "citizen_code",
            "has_avatar",
            "has_password",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "role_display",
            "phone_number",
            "date_of_birth",
            "address",
            "city",
            "district",
            "state",
            "pincode",
            "emergency_contact_name",
            "emergency_contact_phone",
            "skills",
            "vehicle_type",
            "experience_notes",
            "is_available",
            "is_email_verified",
            "is_verified",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "citizen_code",
            "has_avatar",
            "has_password",
            "username",
            "email",
            "role",
            "role_display",
            "is_email_verified",
            "is_verified",
            "created_at",
            "updated_at",
        ]

    def get_has_password(self, obj):
        # False for Google-only accounts (they never set a password)
        return obj.has_usable_password()

    def get_citizen_code(self, obj):
        prefix = "CTZ" if obj.role == "CITIZEN" else ("VOL" if obj.role == "VOLUNTEER" else "ADM")
        return f"{prefix}-{str(obj.id).split('-')[0][:8].upper()}"

    # --- field validation (the profile is user-editable, so never trust the input) ---
    def validate_district(self, value):
        return v.clean_place(value, "District") if (value or "").strip() else None

    def validate_state(self, value):
        return v.clean_place(value, "State") if (value or "").strip() else None

    def validate_pincode(self, value):
        return v.clean_pincode(value) if (value or "").strip() else None

    def validate_date_of_birth(self, value):
        return v.clean_dob(value) if value else value

    def validate_skills(self, value):
        return (value or "").strip()[:255]

    def validate_experience_notes(self, value):
        return (value or "").strip()[:1000]


class VolunteerVerificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "phone_number",
            "skills",
            "vehicle_type",
            "is_available",
            "is_email_verified",
            "is_verified",
        ]


class GoogleAuthSerializer(serializers.Serializer):
    # The browser sends ONLY the access token from Google's popup; identity comes from Google, not the client.
    access_token = serializers.CharField(write_only=True)

    def validate(self, attrs):
        from .google_auth import verify_google_access_token, GoogleAuthError

        try:
            google = verify_google_access_token(attrs["access_token"])
        except GoogleAuthError as exc:
            raise serializers.ValidationError({"detail": str(exc)})

        email = google["email"]
        user = get_user_by_email(email)
        if user is None:
            # First Google sign-in = new Citizen (email already verified by Google)
            username = email.split("@")[0] + "_" + secrets.token_hex(2)
            user = User.objects.create_user(
                username=username,
                email=email,
                first_name=google["first_name"],
                last_name=google["last_name"],
                role=UserRole.CITIZEN,
                is_email_verified=True,
                is_verified=True,
                password=secrets.token_urlsafe(16),
            )

        # Admin must always use the password login (Google can never open the Admin account)
        if user.role == UserRole.ADMIN:
            raise serializers.ValidationError({"detail": "Admin accounts must sign in with email and password."})

        if not user.is_active:
            raise serializers.ValidationError({"detail": "This user account is disabled."})

        tokens = generate_tokens_for_user(user)
        return {"user": UserSummarySerializer(user).data, "tokens": tokens}


class ChangePasswordSerializer(PasswordConfirmMixin, serializers.Serializer):
    """Logged-in user changes their own password (must prove they know the current one)."""

    password_field = "new_password"
    current_password = serializers.CharField(
        write_only=True, required=False, allow_blank=True, style={"input_type": "password"}
    )
    new_password = serializers.CharField(write_only=True, style={"input_type": "password"})
    confirm_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate_new_password(self, value):
        return v.check_password_strength(value)

    def validate(self, attrs):
        user = self.context["request"].user
        # Google-only accounts have no current password to check
        if user.has_usable_password():
            current = attrs.get("current_password", "")
            if not current:
                raise serializers.ValidationError({"current_password": "Enter your current password."})
            if not user.check_password(current):
                raise serializers.ValidationError({"current_password": "Current password is incorrect."})
            if current == attrs["new_password"]:
                raise serializers.ValidationError(
                    {"new_password": "New password must be different from the current one."}
                )
        self.check_passwords_match(attrs)
        return attrs

    def save(self):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        return user
