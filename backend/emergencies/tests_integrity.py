"""Tests for the account-delete safety rules, guest cancel and the new database constraints."""

from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import UserRole
from emergencies.models import EmergencyMessage, EmergencyRequest, EmergencyStatus, VolunteerOffer
from emergencies.tests_offers import make_emergency, make_user

PASSWORD = "Str0ng!Pass#1"
DELETE_URL = "/api/accounts/delete-account/"


class DeleteAccountRules(APITestCase):
    def setUp(self):
        self.citizen = make_user("cit")
        self.citizen.set_password(PASSWORD)
        self.citizen.save()

    def test_open_request_blocks_then_closed_allows_soft_delete(self):
        em = make_emergency(self.citizen)
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.post(DELETE_URL, {"password": PASSWORD}, format="json").status_code, 400)
        EmergencyRequest.objects.filter(pk=em.pk).update(status=EmergencyStatus.CANCELLED)
        self.assertEqual(self.client.post(DELETE_URL, {"password": PASSWORD}, format="json").status_code, 200)
        self.citizen.refresh_from_db()
        self.assertTrue(self.citizen.is_deleted)
        self.assertFalse(self.citizen.is_active)
        self.assertEqual(EmergencyRequest.objects.filter(pk=em.pk).count(), 1)  # data is kept

    def test_confirmed_volunteer_on_open_request_cannot_delete(self):
        vol = make_user("vol", role=UserRole.VOLUNTEER)
        vol.set_password(PASSWORD)
        vol.save()
        em = make_emergency(self.citizen)
        VolunteerOffer.objects.create(emergency=em, volunteer=vol, status=VolunteerOffer.Status.CONFIRMED)
        self.client.force_authenticate(vol)
        self.assertEqual(self.client.post(DELETE_URL, {"password": PASSWORD}, format="json").status_code, 400)

    def test_pending_offers_are_withdrawn_on_delete(self):
        vol = make_user("vol", role=UserRole.VOLUNTEER)
        vol.set_password(PASSWORD)
        vol.save()
        em = make_emergency(self.citizen)
        offer = VolunteerOffer.objects.create(emergency=em, volunteer=vol)
        self.client.force_authenticate(vol)
        self.assertEqual(self.client.post(DELETE_URL, {"password": PASSWORD}, format="json").status_code, 200)
        offer.refresh_from_db()
        self.assertEqual(offer.status, VolunteerOffer.Status.DECLINED)

    def test_admin_cannot_unblock_a_self_deleted_user(self):
        admin = make_user("adm", role=UserRole.ADMIN)
        self.client.force_authenticate(self.citizen)
        self.client.post(DELETE_URL, {"password": PASSWORD}, format="json")
        self.client.force_authenticate(admin)
        r = self.client.post(reverse("accounts:admin-user-unblock", args=[self.citizen.pk]))
        self.assertEqual(r.status_code, 400)


class GuestCancelTests(APITestCase):
    def setUp(self):
        citizen = make_user("cit")
        self.em = make_emergency(citizen)
        EmergencyRequest.objects.filter(pk=self.em.pk).update(reporter=None, guest_tracking_token="tok-guest-123")
        self.em.refresh_from_db()
        self.url = reverse("emergencies:guest-cancel")

    def test_wrong_token_is_rejected(self):
        r = self.client.post(self.url, {"tracking_id": self.em.tracking_id, "token": "nope"}, format="json")
        self.assertEqual(r.status_code, 404)

    def test_guest_can_cancel_open_request_once(self):
        body = {"tracking_id": self.em.tracking_id, "token": "tok-guest-123", "reason": "false alarm"}
        self.assertEqual(self.client.post(self.url, body, format="json").status_code, 200)
        self.em.refresh_from_db()
        self.assertEqual(self.em.status, EmergencyStatus.CANCELLED)
        self.assertEqual(self.client.post(self.url, body, format="json").status_code, 400)  # already closed

    def test_guest_cannot_cancel_once_in_progress(self):
        EmergencyRequest.objects.filter(pk=self.em.pk).update(status=EmergencyStatus.IN_PROGRESS)
        body = {"tracking_id": self.em.tracking_id, "token": "tok-guest-123", "reason": "false alarm"}
        res = self.client.post(self.url, body, format="json")
        self.assertEqual(res.status_code, 400)
        self.em.refresh_from_db()
        self.assertEqual(self.em.status, EmergencyStatus.IN_PROGRESS)


class ConstraintTests(APITestCase):
    def setUp(self):
        self.citizen = make_user("cit")
        self.em = make_emergency(self.citizen)

    def test_only_closed_requests_can_be_hidden(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            EmergencyRequest.objects.filter(pk=self.em.pk).update(is_deleted=True, deleted_at=timezone.now())

    def test_two_confirmed_leads_are_rejected(self):
        a, b = make_user("a", role=UserRole.VOLUNTEER), make_user("b", role=UserRole.VOLUNTEER)
        VolunteerOffer.objects.create(emergency=self.em, volunteer=a, status="CONFIRMED", is_lead=True)
        with self.assertRaises(IntegrityError), transaction.atomic():
            VolunteerOffer.objects.create(emergency=self.em, volunteer=b, status="CONFIRMED", is_lead=True)

    def test_empty_chat_message_is_rejected(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            EmergencyMessage.objects.create(emergency=self.em, sender=self.citizen, body="")

    def test_deleted_user_must_be_inactive(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            type(self.citizen).objects.filter(pk=self.citizen.pk).update(
                is_deleted=True, deleted_at=timezone.now(), is_active=True
            )


class CancelReasonAndFeedbackTests(APITestCase):
    def setUp(self):
        self.citizen = make_user("cit")
        self.em = make_emergency(self.citizen)

    def test_citizen_cancel_needs_a_reason(self):
        self.client.force_authenticate(self.citizen)
        url = reverse("emergencies:citizen-cancel", args=[self.em.id])
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 400)
        self.assertEqual(self.client.post(url, {"reason": "  "}, format="json").status_code, 400)
        self.assertEqual(self.client.post(url, {"reason": "Other: we are safe now"}, format="json").status_code, 200)

    def test_guest_cancel_needs_a_reason(self):
        EmergencyRequest.objects.filter(pk=self.em.pk).update(reporter=None, guest_tracking_token="tok-1")
        url = reverse("emergencies:guest-cancel")
        body = {"tracking_id": self.em.tracking_id, "token": "tok-1"}
        self.assertEqual(self.client.post(url, body, format="json").status_code, 400)
        self.assertEqual(
            self.client.post(url, {**body, "reason": "We are already safe"}, format="json").status_code, 200
        )

    def test_feedback_stores_the_extra_answers(self):
        EmergencyRequest.objects.filter(pk=self.em.pk).update(status=EmergencyStatus.RESOLVED)
        self.client.force_authenticate(self.citizen)
        url = reverse("emergencies:emergency-feedback", args=[self.em.id])
        bad = self.client.post(url, {"rating": 5, "responders_courteous": "maybe"}, format="json")
        self.assertEqual(bad.status_code, 400)
        ok = self.client.post(
            url,
            {"rating": 5, "response_helpful": True, "responders_courteous": "yes", "comment": "Quick help"},
            format="json",
        )
        self.assertEqual(ok.status_code, 201)
        fb = ok.json()["feedback"]
        self.assertTrue(fb["response_helpful"])
        self.assertEqual(fb["responders_courteous"], "YES")
