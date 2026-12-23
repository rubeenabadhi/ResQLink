"""OTP helpers: create the code, store it, and e-mail it."""

import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .models import EmailOTP

logger = logging.getLogger(__name__)

OTP_VALID_MINUTES = 10  # the OTP page countdown in the frontend uses the same 10 minutes
OTP_RESEND_COOLDOWN_SECONDS = 60  # same 60 seconds as the Resend button timer in the frontend

# Subject + body for each purpose. {code} and {minutes} are filled in by build_otp_email().
OTP_EMAILS = {
    EmailOTP.PURPOSE_REGISTRATION: (
        "🚨 ResQLink - Verify Your Email Address",
        "Hello,\n\nWelcome to ResQLink Emergency Response Network!\n\n"
        "Your 6-digit Email Verification OTP is:\n\n    👉  {code}  👈\n\n"
        "This code will expire in {minutes} minutes.\n"
        "If you did not request this verification, please ignore this email.\n\n"
        "Best regards,\nResQLink Emergency Coordination Team",
    ),
    EmailOTP.PURPOSE_PASSWORD_RESET: (
        "🔒 ResQLink - Password Reset Code",
        "Hello,\n\nWe received a request to reset your ResQLink password.\n\n"
        "Your 6-digit Password Reset OTP is:\n\n    👉  {code}  👈\n\n"
        "This code will expire in {minutes} minutes.\n"
        "If you did not request a password reset, you can safely ignore this email.\n\n"
        "Best regards,\nResQLink Emergency Coordination Team",
    ),
}


def generate_otp() -> str:
    """6-digit code from the operating system's secure random source (random.randint is NOT safe for codes)."""
    return f"{secrets.randbelow(900000) + 100000}"


def create_otp(email: str, purpose: str) -> EmailOTP:
    """Replace any unused code for this email + purpose with a fresh one and return the new record."""
    code = generate_otp()
    # Old pending codes are removed first, so only the newest code can ever work
    EmailOTP.objects.filter(email__iexact=email, purpose=purpose, is_verified=False).delete()
    return EmailOTP.objects.create(
        email=email,
        otp=code,
        purpose=purpose,
        expires_at=timezone.now() + timedelta(minutes=OTP_VALID_MINUTES),
    )


def resend_wait_seconds(email: str, purpose: str) -> int:
    """Seconds the user must still wait before a new code may be sent (0 = allowed now)."""
    latest = EmailOTP.objects.filter(email__iexact=email, purpose=purpose, is_verified=False).first()
    if latest is None:
        return 0
    elapsed = (timezone.now() - latest.created_at).total_seconds()
    return max(0, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))


def send_otp_email(email: str, purpose: str, code: str) -> None:
    """Send the code by e-mail (console in development, SMTP in production - see EMAIL_BACKEND)."""
    subject, body = OTP_EMAILS[purpose]
    send_mail(
        subject=subject,
        message=body.format(code=code, minutes=OTP_VALID_MINUTES),
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "no-reply@resqlink.org"),
        recipient_list=[email],
        fail_silently=False,
    )


def create_and_send_otp(email: str, purpose: str = EmailOTP.PURPOSE_REGISTRATION) -> EmailOTP:
    """
    Create a code and queue the e-mail on Celery so the API answers immediately.
    If the broker (Redis) is down, the e-mail is sent right here instead, so users are never stuck.
    """
    from .tasks import send_otp_email_task  # imported here: tasks.py itself imports this module

    record = create_otp(email, purpose)
    try:
        send_otp_email_task.delay(str(record.pk))
    except Exception:  # kombu raises several different errors when the broker is unreachable
        logger.exception("Celery broker unavailable; sending the OTP e-mail directly")
        send_otp_email(record.email, record.purpose, record.otp)
    return record
