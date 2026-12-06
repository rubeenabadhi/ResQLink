import random
from datetime import timedelta
from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone
from .models import EmailOTP


def generate_otp() -> str:
    """Generate secure 6-digit numeric OTP."""
    return f"{random.randint(100000, 999999)}"


def create_and_send_otp(email: str, purpose: str = EmailOTP.PURPOSE_REGISTRATION) -> str:
    """
    Creates an OTP record valid for 10 minutes and dispatches an email.
    """
    otp_code = generate_otp()
    expires_at = timezone.now() + timedelta(minutes=10)

    # Invalidate older pending OTPs for the same email and purpose
    EmailOTP.objects.filter(email=email, purpose=purpose, is_verified=False).delete()

    EmailOTP.objects.create(
        email=email,
        otp=otp_code,
        purpose=purpose,
        expires_at=expires_at
    )

    if purpose == EmailOTP.PURPOSE_REGISTRATION:
        subject = "🚨 ResQLink - Verify Your Email Address"
        message = (
            f"Hello,\n\n"
            f"Welcome to ResQLink Emergency Response Network!\n\n"
            f"Your 6-digit Email Verification OTP is:\n\n"
            f"    👉  {otp_code}  👈\n\n"
            f"This code will expire in 10 minutes.\n"
            f"If you did not request this verification, please ignore this email.\n\n"
            f"Best regards,\n"
            f"ResQLink Emergency Coordination Team"
        )
    else:
        subject = "🔒 ResQLink - Password Reset Code"
        message = (
            f"Hello,\n\n"
            f"We received a request to reset your ResQLink password.\n\n"
            f"Your 6-digit Password Reset OTP is:\n\n"
            f"    👉  {otp_code}  👈\n\n"
            f"This code will expire in 10 minutes.\n"
            f"If you did not request a password reset, you can safely ignore this email.\n\n"
            f"Best regards,\n"
            f"ResQLink Emergency Coordination Team"
        )

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'no-reply@resqlink.org')

    send_mail(
        subject=subject,
        message=message,
        from_email=from_email,
        recipient_list=[email],
        fail_silently=False,
    )

    return otp_code
