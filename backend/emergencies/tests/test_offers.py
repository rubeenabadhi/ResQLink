from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import CustomUser, UserRole
from emergencies.models import EmergencyRequest, EmergencyStatus, VolunteerOffer

PASSWORD = "Pass12345!"


def make_user(username, role=UserRole.CITIZEN, is_verified=True, is_active=True, is_available=True):
    user = CustomUser.objects.create_user(
        username=username,
        email=f"{username}@x.com",
        password=PASSWORD,
        phone_number="+919000000000",
        role=role,
        is_verified=is_verified,
        is_active=is_active,
    )
    if role == UserRole.VOLUNTEER:
        user.is_available = is_available
        user.save(update_fields=["is_available"])
    return user


def make_emergency(reporter, status_value=EmergencyStatus.REPORTED):
    return EmergencyRequest.objects.create(
        reporter=reporter,
        reporter_name="Test Citizen",
        reporter_phone="+919000000000",
        emergency_type="MEDICAL",
        severity="HIGH",
        status=status_value,
        title="Medical: Test",
        description="Test emergency",
        address="Test address",
        affected_people_count=1,
    )


class AvailableRequestsTests(APITestCase):
    def setUp(self):
        self.citizen = make_user("cit1")
        self.volunteer = make_user("vol1", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)

    def test_verified_volunteer_sees_open_requests(self):
        self.client.force_authenticate(self.volunteer)
        res = self.client.get(reverse("emergencies:available-list"))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 1)

    def test_unverified_volunteer_is_blocked(self):
        pending_vol = make_user("vol2", role=UserRole.VOLUNTEER, is_verified=False)
        self.client.force_authenticate(pending_vol)
        res = self.client.get(reverse("emergencies:available-list"))
        self.assertEqual(res.status_code, 403)

    def test_citizen_cannot_see_available_requests(self):
        self.client.force_authenticate(self.citizen)
        res = self.client.get(reverse("emergencies:available-list"))
        self.assertEqual(res.status_code, 403)

    def test_resolved_emergency_is_not_available(self):
        make_emergency(self.citizen, status_value=EmergencyStatus.RESOLVED)
        self.client.force_authenticate(self.volunteer)
        res = self.client.get(reverse("emergencies:available-list"))
        self.assertEqual(res.data["count"], 1)  # only the REPORTED one from setUp


class VolunteerOfferTests(APITestCase):
    def setUp(self):
        self.citizen = make_user("cit3")
        self.volunteer = make_user("vol3", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)
        self.offer_url = reverse("emergencies:volunteer-offer", args=[self.emergency.id])

    def test_volunteer_can_offer_to_help(self):
        self.client.force_authenticate(self.volunteer)
        res = self.client.post(self.offer_url)
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["status"], "PENDING")
        self.assertTrue(VolunteerOffer.objects.filter(emergency=self.emergency, volunteer=self.volunteer).exists())

    def test_cannot_offer_twice(self):
        self.client.force_authenticate(self.volunteer)
        self.client.post(self.offer_url)
        res = self.client.post(self.offer_url)
        self.assertEqual(res.status_code, 400)

    def test_cannot_offer_on_an_already_assigned_request(self):
        self.emergency.status = EmergencyStatus.ASSIGNED
        self.emergency.save(update_fields=["status"])
        self.client.force_authenticate(self.volunteer)
        res = self.client.post(self.offer_url)
        self.assertEqual(res.status_code, 400)

    def test_my_offers_lists_what_i_applied_for(self):
        self.client.force_authenticate(self.volunteer)
        self.client.post(self.offer_url)
        res = self.client.get(reverse("emergencies:my-offers"))
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["emergency"]["id"], str(self.emergency.id))


class AdminOfferDecisionTests(APITestCase):
    def setUp(self):
        self.admin = make_user("chief", role=UserRole.ADMIN, is_verified=True)
        self.admin.is_staff = True
        self.admin.save(update_fields=["is_staff"])
        self.citizen = make_user("cit4")
        self.vol_a = make_user("vola", role=UserRole.VOLUNTEER)
        self.vol_b = make_user("volb", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)

        self.client.force_authenticate(self.vol_a)
        self.client.post(reverse("emergencies:volunteer-offer", args=[self.emergency.id]))
        self.offer_a = VolunteerOffer.objects.get(volunteer=self.vol_a)

        self.client.force_authenticate(self.vol_b)
        self.client.post(reverse("emergencies:volunteer-offer", args=[self.emergency.id]))
        self.offer_b = VolunteerOffer.objects.get(volunteer=self.vol_b)

    def test_admin_sees_both_offers(self):
        self.client.force_authenticate(self.admin)
        res = self.client.get(reverse("emergencies:admin-emergency-offers", args=[self.emergency.id]))
        self.assertEqual(res.data["count"], 2)

    def test_confirming_one_offer_auto_declines_the_other_and_assigns_the_emergency(self):
        self.client.force_authenticate(self.admin)
        res = self.client.post(reverse("emergencies:admin-confirm-offer", args=[self.offer_a.id]))
        self.assertEqual(res.status_code, 200, res.data)

        self.offer_a.refresh_from_db()
        self.offer_b.refresh_from_db()
        self.emergency.refresh_from_db()
        self.assertEqual(self.offer_a.status, VolunteerOffer.Status.CONFIRMED)
        self.assertEqual(self.offer_b.status, VolunteerOffer.Status.DECLINED)
        self.assertEqual(self.emergency.status, EmergencyStatus.ASSIGNED)
        self.assertEqual(self.emergency.status_history.first().status, EmergencyStatus.ASSIGNED)

    def test_cannot_confirm_an_already_decided_offer(self):
        self.client.force_authenticate(self.admin)
        self.client.post(reverse("emergencies:admin-confirm-offer", args=[self.offer_a.id]))
        res = self.client.post(reverse("emergencies:admin-confirm-offer", args=[self.offer_b.id]))
        self.assertEqual(res.status_code, 400)  # offer_b was already auto-declined

    def test_admin_can_decline_a_single_offer_without_assigning(self):
        self.client.force_authenticate(self.admin)
        res = self.client.post(reverse("emergencies:admin-decline-offer", args=[self.offer_a.id]))
        self.assertEqual(res.status_code, 200, res.data)
        self.offer_a.refresh_from_db()
        self.emergency.refresh_from_db()
        self.assertEqual(self.offer_a.status, VolunteerOffer.Status.DECLINED)
        self.assertEqual(self.emergency.status, EmergencyStatus.REPORTED)  # still open

    def test_non_admin_cannot_decide_offers(self):
        self.client.force_authenticate(self.vol_a)
        res = self.client.post(reverse("emergencies:admin-confirm-offer", args=[self.offer_a.id]))
        self.assertEqual(res.status_code, 403)


class AdminEmergencyListDetailTests(APITestCase):
    """Covers the new Admin entry-point views: AdminEmergencyListView / AdminEmergencyDetailView —
    these are what let the Admin find an emergency and reach its offers in the first place."""

    def setUp(self):
        self.admin = make_user("admin2", role=UserRole.ADMIN)
        self.citizen = make_user("cit2")
        self.volunteer = make_user("vol3", role=UserRole.VOLUNTEER)
        self.open_emergency = make_emergency(self.citizen, status_value=EmergencyStatus.REPORTED)
        self.resolved_emergency = make_emergency(self.citizen, status_value=EmergencyStatus.RESOLVED)

    def test_admin_lists_all_emergencies_regardless_of_reporter(self):
        self.client.force_authenticate(self.admin)
        res = self.client.get(reverse("emergencies:admin-emergency-list"))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 2)

    def test_admin_can_filter_by_status(self):
        self.client.force_authenticate(self.admin)
        res = self.client.get(reverse("emergencies:admin-emergency-list"), {"status": "resolved"})
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["id"], str(self.resolved_emergency.id))

    def test_needs_attention_filter_only_shows_open_requests_with_a_pending_offer(self):
        self.client.force_authenticate(self.volunteer)
        self.client.post(reverse("emergencies:volunteer-offer", args=[self.open_emergency.id]))

        self.client.force_authenticate(self.admin)
        res = self.client.get(reverse("emergencies:admin-emergency-list"), {"needs_attention": "true"})
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["id"], str(self.open_emergency.id))

    def test_admin_can_view_any_emergencys_full_detail(self):
        self.client.force_authenticate(self.admin)
        res = self.client.get(reverse("emergencies:admin-emergency-detail", args=[self.open_emergency.id]))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["id"], str(self.open_emergency.id))

    def test_non_admin_cannot_use_admin_emergency_views(self):
        self.client.force_authenticate(self.citizen)
        res = self.client.get(reverse("emergencies:admin-emergency-list"))
        self.assertEqual(res.status_code, 403)


class AssignedVolunteerVisibilityTests(APITestCase):
    """Once an offer is CONFIRMED, the citizen's own detail view and the guest tracking view
    should both surface the assigned volunteer's name/phone (what TeamPanel renders)."""

    def setUp(self):
        self.admin = make_user("admin3", role=UserRole.ADMIN)
        self.citizen = make_user("cit3")
        self.volunteer = make_user("vol4", role=UserRole.VOLUNTEER)
        self.volunteer.first_name, self.volunteer.last_name = "Anoop", "Nair"
        self.volunteer.save(update_fields=["first_name", "last_name"])
        self.emergency = make_emergency(self.citizen)

    def _confirm_an_offer(self):
        self.client.force_authenticate(self.volunteer)
        self.client.post(reverse("emergencies:volunteer-offer", args=[self.emergency.id]))
        offer = VolunteerOffer.objects.get(emergency=self.emergency, volunteer=self.volunteer)
        self.client.force_authenticate(self.admin)
        self.client.post(reverse("emergencies:admin-confirm-offer", args=[offer.id]))

    def test_citizen_detail_has_no_assigned_volunteer_before_confirmation(self):
        self.client.force_authenticate(self.citizen)
        res = self.client.get(reverse("emergencies:citizen-detail", args=[self.emergency.id]))
        self.assertIsNone(res.data["assigned_volunteer"])

    def test_citizen_detail_shows_assigned_volunteer_after_confirmation(self):
        self._confirm_an_offer()
        self.client.force_authenticate(self.citizen)
        res = self.client.get(reverse("emergencies:citizen-detail", args=[self.emergency.id]))
        self.assertEqual(res.data["assigned_volunteer"]["name"], "Anoop Nair")
        self.assertEqual(res.data["assigned_volunteer"]["phone"], self.volunteer.phone_number)

    def test_guest_tracking_shows_assigned_volunteer_after_confirmation(self):
        # This emergency was reported by a logged-in citizen, so it carries no guest token —
        # the owner can still track it with the tracking_id alone while authenticated.
        self._confirm_an_offer()
        self.client.force_authenticate(self.citizen)
        res = self.client.get(reverse("emergencies:guest-track"), {"tracking_id": self.emergency.tracking_id})
        self.assertEqual(res.data["data"]["assigned_volunteer"]["name"], "Anoop Nair")
