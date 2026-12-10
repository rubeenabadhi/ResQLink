"""Background tasks for the accounts app (they run inside the Celery worker, not the web request)."""
import logging

from celery import shared_task

from .models import EmailOTP
from .utils import send_otp_email

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    autoretry_for=(OSError,),   # SMTP / network failures are retried, programming errors are not
    retry_backoff=10,           # wait 10s, 20s, 40s ... between attempts
    retry_backoff_max=120,      # never wait more than 2 minutes
    retry_jitter=True,          # small random delay so retries do not all hit SMTP together
    max_retries=4,
)
def send_otp_email_task(self, otp_id: str) -> None:
    """E-mail an OTP. Only the record id travels through the broker; the code itself is read here."""
    record = EmailOTP.objects.filter(pk=otp_id).first()
    if record is None or record.is_verified or record.is_expired():
        # The user already verified, asked for a newer code, or the code expired while queued
        logger.info('Skipping OTP e-mail %s: no longer valid', otp_id)
        return
    send_otp_email(record.email, record.purpose, record.otp)