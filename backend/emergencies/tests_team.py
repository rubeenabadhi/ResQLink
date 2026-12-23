from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import UserRole
from emergencies.models import EmergencyStatus, VolunteerOffer
from emergencies.tests_offers import make_user, make_emergency


class ResponseTeamTests(APITestCase):
    """Admin adds more volunteers to one request, removes them, and every team member can join the call."""

    def setUp(self):
        self.admin = make_user("adm", role=UserRole.ADMIN)
        self.citizen = make_user("cit")
        self.lead = make_user("lead", role=UserRole.VOLUNTEER)
        self.extra = make_user("extra", role=UserRole.VOLUNTEER)
        self.other = make_user("other", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)
        # lead volunteer offers and the admin confirms
        self.offer = VolunteerOffer.objects.create(emergency=self.emergency, volunteer=self.lead)
        self.client.force_authenticate(self.admin)
        res = self.client.post(reverse("emergencies:admin-confirm-offer", args=[self.offer.id]))
        self.assertEqual(res.status_code, 200, res.data)

    def add(self, volunteer, role="Dinghy Co-pilot"):
        return self.client.post(
            reverse("emergencies:admin-team-add", args=[self.emergency.id]),
            {"volunteer_id": str(volunteer.id), "team_role": role},
            format="json",
        )

    def test_first_confirmed_volunteer_is_lead(self):
        self.offer.refresh_from_db()
        self.assertTrue(self.offer.is_lead)
        self.assertEqual(self.offer.team_role, "Team Lead")

    def test_admin_adds_a_volunteer_directly(self):
        res = self.add(self.extra)
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["status"], "CONFIRMED")
        self.assertTrue(res.data["added_by_admin"])
        self.assertEqual(res.data["team_role"], "Dinghy Co-pilot")
        self.assertEqual(VolunteerOffer.objects.filter(emergency=self.emergency, status="CONFIRMED").count(), 2)

    def test_pending_offer_becomes_team_member(self):
        pending = VolunteerOffer.objects.create(emergency=self.emergency, volunteer=self.extra)
        res = self.add(self.extra)
        self.assertEqual(res.status_code, 201, res.data)
        pending.refresh_from_db()
        self.assertEqual(pending.status, "CONFIRMED")
        self.assertFalse(pending.added_by_admin)

    def test_cannot_add_same_volunteer_twice(self):
        self.assertEqual(self.add(self.extra).status_code, 201)
        self.assertEqual(self.add(self.extra).status_code, 400)

    def test_cannot_add_before_a_lead_is_assigned(self):
        fresh = make_emergency(self.citizen)
        res = self.client.post(
            reverse("emergencies:admin-team-add", args=[fresh.id]), {"volunteer_id": str(self.extra.id)}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_rejects_unverified_or_non_volunteer(self):
        pending_vol = make_user("unv", role=UserRole.VOLUNTEER, is_verified=False)
        self.assertEqual(self.add(pending_vol).status_code, 400)
        self.assertEqual(self.add(self.citizen).status_code, 400)
        res = self.client.post(
            reverse("emergencies:admin-team-add", args=[self.emergency.id]),
            {"volunteer_id": "not-a-uuid"},
            format="json",
        )
        self.assertEqual(res.status_code, 400)

    def test_only_admin_can_add(self):
        self.client.force_authenticate(self.lead)
        self.assertEqual(self.add(self.extra).status_code, 403)

    def test_remove_member_but_not_lead(self):
        member = self.add(self.extra).data
        res = self.client.post(reverse("emergencies:admin-team-remove", args=[member["id"]]))
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["status"], "DECLINED")
        res = self.client.post(reverse("emergencies:admin-team-remove", args=[self.offer.id]))
        self.assertEqual(res.status_code, 400)

    def test_available_volunteers_list(self):
        res = self.client.get(reverse("emergencies:admin-available-volunteers", args=[self.emergency.id]))
        self.assertEqual(res.status_code, 200)
        names = {r["name"] for r in res.data["results"]}
        self.assertIn("extra", names)
        self.assertIn("other", names)
        self.assertNotIn("lead", names)  # already on the team
        self.assertNotIn("cit", names)  # not a volunteer
        self.add(self.extra)
        res = self.client.get(reverse("emergencies:admin-available-volunteers", args=[self.emergency.id]), {"q": "oth"})
        self.assertEqual([r["name"] for r in res.data["results"]], ["other"])

    def test_busy_volunteer_shows_active_assignment_count(self):
        second = make_emergency(self.citizen)
        VolunteerOffer.objects.create(emergency=second, volunteer=self.other, status="CONFIRMED")
        second.status = EmergencyStatus.ASSIGNED
        second.save()
        res = self.client.get(reverse("emergencies:admin-available-volunteers", args=[self.emergency.id]))
        row = next(r for r in res.data["results"] if r["name"] == "other")
        self.assertEqual(row["active_assignments"], 1)

    def test_every_team_member_can_open_the_call_room(self):
        self.add(self.extra)
        rooms = set()
        for user in (self.admin, self.citizen, self.lead, self.extra):
            self.client.force_authenticate(user)
            res = self.client.get(reverse("emergencies:call-room", args=[self.emergency.id]))
            self.assertEqual(res.status_code, 200, (user.username, res.data))
            rooms.add(res.data["room"])
        self.assertEqual(len(rooms), 1)  # everyone lands in the same room
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(reverse("emergencies:call-room", args=[self.emergency.id])).status_code, 404)

    def test_call_room_closed_before_assignment(self):
        fresh = make_emergency(self.citizen)
        self.client.force_authenticate(self.citizen)
        self.assertEqual(self.client.get(reverse("emergencies:call-room", args=[fresh.id])).status_code, 400)

    def test_admin_search_assignments_and_monitoring(self):
        self.client.force_authenticate(self.admin)
        search_res = self.client.get(reverse("emergencies:admin-emergency-list"), {"q": self.emergency.tracking_id})
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.data["count"], 1)

        assign_res = self.client.get(
            reverse("emergencies:admin-assignments"), {"status": "LIVE", "q": self.emergency.tracking_id}
        )
        self.assertEqual(assign_res.status_code, 200)
        self.assertEqual(assign_res.data["count"], 1)
        self.assertEqual(assign_res.data["results"][0]["team"][0]["name"], "lead")

        mon_res = self.client.get(reverse("emergencies:admin-monitoring"))
        self.assertEqual(mon_res.status_code, 200)
        self.assertGreaterEqual(mon_res.data["summary"]["active_total"], 1)
