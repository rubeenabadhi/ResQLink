from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import UserRole
from emergencies.models import CallRing, VolunteerOffer
from emergencies.tests_offers import make_user, make_emergency


class IncomingCallTests(APITestCase):
    """A caller rings; the other people on the request see it, until they join, decline, or it ends."""

    def setUp(self):
        self.admin = make_user("adm", role=UserRole.ADMIN)
        self.citizen = make_user("cit")
        self.volunteer = make_user("vol", role=UserRole.VOLUNTEER)
        self.teammate = make_user("mate", role=UserRole.VOLUNTEER)
        self.stranger = make_user("stranger", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)
        # Admin confirms a lead volunteer and adds a second team member
        offer = VolunteerOffer.objects.create(emergency=self.emergency, volunteer=self.volunteer)
        self.client.force_authenticate(self.admin)
        self.client.post(reverse("emergencies:admin-confirm-offer", args=[offer.id]))
        self.client.post(
            reverse("emergencies:admin-team-add", args=[self.emergency.id]),
            {"volunteer_id": str(self.teammate.id), "team_role": "Co-pilot"},
            format="json",
        )

    def ring(self, user, mode="video"):
        self.client.force_authenticate(user)
        return self.client.post(
            reverse("emergencies:call-ring", args=[self.emergency.id]), {"mode": mode}, format="json"
        )

    def incoming(self, user):
        self.client.force_authenticate(user)
        return self.client.get(reverse("emergencies:incoming-calls")).data

    def test_volunteer_rings_citizen_team_and_admin_but_not_caller_or_strangers(self):
        self.assertEqual(self.ring(self.volunteer, "audio").status_code, 201)
        calls = self.incoming(self.citizen)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0]["mode"], "audio")
        self.assertEqual(calls[0]["tracking_id"], self.emergency.tracking_id)
        self.assertEqual(len(self.incoming(self.teammate)), 1)
        self.assertEqual(len(self.incoming(self.admin)), 1)
        self.assertEqual(self.incoming(self.volunteer), [])  # the caller is not rung
        self.assertEqual(self.incoming(self.stranger), [])  # unrelated volunteer sees nothing

    def test_stranger_cannot_start_a_ring(self):
        self.assertEqual(self.ring(self.stranger).status_code, 404)

    def test_bad_mode_is_rejected(self):
        self.assertEqual(self.ring(self.volunteer, "hologram").status_code, 400)

    def test_ringing_again_reuses_the_same_ring(self):
        self.ring(self.volunteer, "audio")
        self.ring(self.volunteer, "video")
        self.assertEqual(CallRing.objects.count(), 1)
        self.assertEqual(CallRing.objects.get().mode, "video")

    def test_dismiss_hides_it_only_for_that_person(self):
        res = self.ring(self.volunteer)
        ring_id = res.data["id"]
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.post(reverse("emergencies:call-ring-dismiss", args=[ring_id])).status_code, 204)
        self.assertEqual(self.incoming(self.citizen), [])
        self.assertEqual(len(self.incoming(self.teammate)), 1)

    def test_caller_hanging_up_stops_the_ring(self):
        ring_id = self.ring(self.volunteer).data["id"]
        self.client.force_authenticate(self.volunteer)
        self.assertEqual(self.client.post(reverse("emergencies:call-ring-end", args=[ring_id])).status_code, 204)
        self.assertEqual(self.incoming(self.citizen), [])

    def test_only_the_caller_can_end_a_ring(self):
        ring_id = self.ring(self.volunteer).data["id"]
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.post(reverse("emergencies:call-ring-end", args=[ring_id])).status_code, 404)

    def test_old_ring_expires(self):
        self.ring(self.volunteer)
        CallRing.objects.update(created_at=timezone.now() - timedelta(seconds=CallRing.RING_SECONDS + 5))
        self.assertEqual(self.incoming(self.citizen), [])

    def test_closed_request_stops_ringing(self):
        self.ring(self.volunteer)
        self.emergency.status = "RESOLVED"
        self.emergency.save(update_fields=["status"])
        self.assertEqual(self.incoming(self.citizen), [])

    def test_login_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("emergencies:incoming-calls")).status_code, 401)
