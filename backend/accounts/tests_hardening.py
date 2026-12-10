"""Tests for Celery OTP delivery, OTP brute-force limits, resend cooldown and database constraints."""
from datetime import timedelta
from unittest import mock

from django.core import mail
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from emergencies.models import EmergencyRequest

from .models import CustomUser, EmailOTP, UserRole
from .tasks import send_otp_email_task
from .utils import create_and_send_otp, create_otp, OTP_RESEND_COOLDOWN_SECONDS


class OtpCeleryTests(TestCase):
    """Celery runs eagerly in tests (settings.CELERY_TASK_ALWAYS_EAGER), so no Redis is needed."""

    def test_queued_task_sends_the_email(self):
        create_and_send_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['rita@example.com'])
        self.assertIn(EmailOTP.objects.get(email='rita@example.com').otp, mail.outbox[0].body)

    def test_task_skips_a_code_that_was_already_used(self):
        record = create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        EmailOTP.objects.filter(pk=record.pk).update(is_verified=True)
        send_otp_email_task(str(record.pk))
        self.assertEqual(len(mail.outbox), 0)

    def test_task_skips_a_deleted_code(self):
        record = create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        pk = str(record.pk)
        record.delete()
        send_otp_email_task(pk)   # must not raise
        self.assertEqual(len(mail.outbox), 0)

    def test_falls_back_to_direct_email_when_broker_is_down(self):
        # Simulates Redis being unreachable: .delay() raises, the e-mail must still go out
        with mock.patch('accounts.tasks.send_otp_email_task.delay', side_effect=ConnectionError('redis down')):
            create_and_send_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        self.assertEqual(len(mail.outbox), 1)


class OtpAbuseTests(TestCase):
    def setUp(self):
        self.user = CustomUser.objects.create_user(
            username='rita_s', email='rita@example.com', password='Str0ng!Pass#1', is_email_verified=False,
        )
        self.verify_url = reverse('verify-email-otp') if False else '/api/accounts/verify-email-otp/'
        self.resend_url = '/api/accounts/resend-otp/'

    def _verify(self, code):
        return self.client.post(self.verify_url, {'email': 'rita@example.com', 'otp': code}, content_type='application/json')

    def test_code_is_locked_after_five_wrong_guesses(self):
        record = create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        wrong = '000000' if record.otp != '000000' else '111111'
        for _ in range(EmailOTP.MAX_FAILED_ATTEMPTS):
            self.assertEqual(self._verify(wrong).status_code, 400)
        # Even the CORRECT code is refused now: the attacker cannot keep guessing
        response = self._verify(record.otp)
        self.assertEqual(response.status_code, 400)
        self.assertIn('Too many', str(response.json()))

    def test_correct_code_works_before_the_limit(self):
        record = create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        self.assertEqual(self._verify(record.otp).status_code, 200)

    def test_resend_is_blocked_inside_the_cooldown(self):
        create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        response = self.client.post(self.resend_url, {'email': 'rita@example.com'}, content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('wait', str(response.json()))

    def test_resend_works_after_the_cooldown(self):
        record = create_otp('rita@example.com', EmailOTP.PURPOSE_REGISTRATION)
        EmailOTP.objects.filter(pk=record.pk).update(
            created_at=timezone.now() - timedelta(seconds=OTP_RESEND_COOLDOWN_SECONDS + 1),
        )
        response = self.client.post(self.resend_url, {'email': 'rita@example.com'}, content_type='application/json')
        self.assertEqual(response.status_code, 200)


class DatabaseConstraintTests(TestCase):
    """The database must reject bad data even if application code is bypassed."""

    def _fails(self, **fields):
        base = dict(reporter_name='A', reporter_phone='9876543210', title='t', description='d', address='a')
        base.update(fields)
        with self.assertRaises(IntegrityError), transaction.atomic():
            EmergencyRequest.objects.create(**base)

    def test_email_is_unique_ignoring_case(self):
        CustomUser.objects.create_user(username='user_one', email='Same@Example.com')
        with self.assertRaises(IntegrityError), transaction.atomic():
            CustomUser.objects.create_user(username='user_two', email='same@example.com')

    def test_blank_emails_do_not_clash(self):
        CustomUser.objects.create_user(username='user_one', email='')
        CustomUser.objects.create_user(username='user_two', email='')   # must not raise

    def test_unknown_role_is_rejected(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            CustomUser.objects.create_user(username='user_one', email='a@example.com', role='SUPERHERO')

    def test_latitude_out_of_range_is_rejected(self):
        self._fails(latitude=123.0, longitude=10.0)

    def test_half_a_location_is_rejected(self):
        self._fails(latitude=10.0, longitude=None)

    def test_zero_affected_people_is_rejected(self):
        self._fails(affected_people_count=0)

    def test_valid_location_is_accepted(self):
        EmergencyRequest.objects.create(
            reporter_name='A', reporter_phone='9876543210', title='t', description='d', address='a',
            latitude=9.93, longitude=76.26,
        )

    def test_otp_must_be_six_digits(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            EmailOTP.objects.create(
                email='a@example.com', otp='12ab56', purpose=EmailOTP.PURPOSE_REGISTRATION,
                expires_at=timezone.now() + timedelta(minutes=5),
            )