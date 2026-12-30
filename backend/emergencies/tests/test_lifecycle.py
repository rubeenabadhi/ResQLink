from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import UserRole
from emergencies.models import (
    EmergencyChatRead,
    EmergencyFeedback,
    EmergencyMessage,
    EmergencyRequest,
    EmergencyStatus,
    VolunteerOffer,
)
from emergencies.tests_offers import make_user, make_emergency


class LifecycleBase(APITestCase):
    """A citizen's request with one confirmed lead volunteer (status ASSIGNED)."""

    def setUp(self):
        self.admin = make_user("adm", role=UserRole.ADMIN)
        self.citizen = make_user("cit")
        self.other_citizen = make_user("cit2")
        self.vol = make_user("vol", role=UserRole.VOLUNTEER)
        self.stranger = make_user("str", role=UserRole.VOLUNTEER)
        self.emergency = make_emergency(self.citizen)
        offer = VolunteerOffer.objects.create(emergency=self.emergency, volunteer=self.vol)
        self.client.force_authenticate(self.admin)
        self.client.post(reverse("emergencies:admin-confirm-offer", args=[offer.id]))
        self.emergency.refresh_from_db()

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def progress(self, user, action, notes=""):
        return self.as_user(user).post(
            reverse("emergencies:volunteer-progress", args=[self.emergency.id]),
            {"action": action, "notes": notes},
            format="json",
        )

    def set_status(self, status_value, notes=""):
        return self.as_user(self.admin).post(
            reverse("emergencies:admin-set-status", args=[self.emergency.id]),
            {"status": status_value, "notes": notes},
            format="json",
        )


class VolunteerProgressTests(LifecycleBase):
    def test_full_happy_path(self):
        self.assertEqual(self.emergency.status, EmergencyStatus.ASSIGNED)
        self.assertEqual(self.progress(self.vol, "on_the_way").status_code, 200)
        self.emergency.refresh_from_db()
        self.assertEqual(self.emergency.status, EmergencyStatus.IN_PROGRESS)
        self.assertEqual(self.progress(self.vol, "arrived").status_code, 200)
        res = self.progress(self.vol, "completed", "Patient handed to ambulance")
        self.assertEqual(res.status_code, 200, res.data)
        self.emergency.refresh_from_db()
        self.assertIsNotNone(self.emergency.completion_requested_at)
        self.assertEqual(self.emergency.status, EmergencyStatus.IN_PROGRESS)  # waits for Admin sign-off
        self.assertEqual(self.set_status("RESOLVED", "Good work").status_code, 200)
        self.emergency.refresh_from_db()
        self.assertEqual(self.emergency.status, EmergencyStatus.RESOLVED)
        self.assertGreaterEqual(self.emergency.status_history.count(), 5)

    def test_order_is_enforced(self):
        self.assertEqual(self.progress(self.vol, "arrived").status_code, 400)  # not started yet
        self.assertEqual(self.progress(self.vol, "completed").status_code, 400)  # not started yet
        self.progress(self.vol, "on_the_way")
        self.assertEqual(self.progress(self.vol, "on_the_way").status_code, 400)  # already started

    def test_completed_only_once(self):
        self.progress(self.vol, "on_the_way")
        self.assertEqual(self.progress(self.vol, "completed").status_code, 200)
        self.assertEqual(self.progress(self.vol, "completed").status_code, 400)

    def test_volunteer_not_on_the_team_gets_404(self):
        self.assertEqual(self.progress(self.stranger, "on_the_way").status_code, 404)

    def test_citizen_cannot_use_volunteer_progress(self):
        self.assertEqual(self.progress(self.citizen, "on_the_way").status_code, 403)

    def test_unknown_action_rejected(self):
        self.assertEqual(self.progress(self.vol, "teleport").status_code, 400)


class AdminStatusTests(LifecycleBase):
    def test_resolve_needs_an_assigned_request(self):
        fresh = make_emergency(self.citizen)
        res = self.as_user(self.admin).post(
            reverse("emergencies:admin-set-status", args=[fresh.id]), {"status": "RESOLVED"}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_verify_a_reported_request(self):
        fresh = make_emergency(self.citizen)
        res = self.as_user(self.admin).post(
            reverse("emergencies:admin-set-status", args=[fresh.id]), {"status": "VERIFIED"}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        fresh.refresh_from_db()
        self.assertEqual(fresh.status, "VERIFIED")

    def test_cancel_needs_a_reason(self):
        self.assertEqual(self.set_status("CANCELLED").status_code, 400)
        self.assertEqual(self.set_status("CANCELLED", "False alarm").status_code, 200)

    def test_closed_request_cannot_change_again(self):
        self.set_status("CANCELLED", "Duplicate")
        self.assertEqual(self.set_status("RESOLVED").status_code, 400)

    def test_non_admin_cannot_set_status(self):
        res = self.as_user(self.citizen).post(
            reverse("emergencies:admin-set-status", args=[self.emergency.id]), {"status": "RESOLVED"}, format="json"
        )
        self.assertEqual(res.status_code, 403)


class CitizenActionTests(LifecycleBase):
    def edit(self, user, payload):
        return self.as_user(user).patch(
            reverse("emergencies:citizen-edit", args=[self.emergency.id]), payload, format="json"
        )

    def test_edit_details_and_timeline_entry(self):
        res = self.edit(
            self.citizen,
            {"description": "Two people now trapped", "affected_people_count": 2, "reporter_phone": "9876543210"},
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.emergency.refresh_from_db()
        self.assertEqual(self.emergency.affected_people_count, 2)
        self.assertEqual(self.emergency.reporter_phone, "9876543210")
        self.assertIn("Details updated", self.emergency.status_history.first().notes)

    def test_edit_validates(self):
        res = self.edit(self.citizen, {"affected_people_count": 0, "reporter_phone": "123", "description": "x"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(set(res.data), {"affected_people_count", "reporter_phone", "description"})

    def test_other_citizen_cannot_edit(self):
        self.assertEqual(self.edit(self.other_citizen, {"description": "hacked request"}).status_code, 404)

    def test_no_edit_or_cancel_once_the_response_is_in_progress(self):
        # The volunteer is on the way: the reporter can no longer edit or cancel
        self.assertEqual(self.progress(self.vol, "on_the_way").status_code, 200)
        self.assertEqual(self.edit(self.citizen, {"description": "Changed my mind about this"}).status_code, 400)
        res = self.as_user(self.citizen).post(
            reverse("emergencies:citizen-cancel", args=[self.emergency.id]), {"reason": "Not needed"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.emergency.refresh_from_db()
        self.assertEqual(self.emergency.status, EmergencyStatus.IN_PROGRESS)
        # The Admin can still cancel it (for example a proven false alarm)
        self.assertEqual(self.set_status("CANCELLED", "False alarm confirmed on site").status_code, 200)

    def test_cancel_then_soft_delete(self):
        client = self.as_user(self.citizen)
        # An open request cannot be deleted
        self.assertEqual(
            client.delete(reverse("emergencies:citizen-remove", args=[self.emergency.id])).status_code, 400
        )
        res = client.post(
            reverse("emergencies:citizen-cancel", args=[self.emergency.id]), {"reason": "Not needed"}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            client.delete(reverse("emergencies:citizen-remove", args=[self.emergency.id])).status_code, 204
        )
        # Soft delete: hidden from the citizen, still in the database, still visible to the Admin
        self.assertEqual(client.get(reverse("emergencies:citizen-history")).data["count"], 0)
        self.assertEqual(client.get(reverse("emergencies:citizen-detail", args=[self.emergency.id])).status_code, 404)
        self.assertTrue(EmergencyRequest.objects.get(pk=self.emergency.id).is_deleted)
        admin_res = self.as_user(self.admin).get(
            reverse("emergencies:admin-emergency-detail", args=[self.emergency.id])
        )
        self.assertEqual(admin_res.status_code, 200)
        self.assertTrue(admin_res.data["is_deleted"])

    def test_edit_after_close_is_refused(self):
        self.set_status("CANCELLED", "Closed")
        self.assertEqual(self.edit(self.citizen, {"description": "too late now"}).status_code, 400)


class FeedbackTests(LifecycleBase):
    def give(self, user, rating=5, comment="Quick and kind"):
        return self.as_user(user).post(
            reverse("emergencies:emergency-feedback", args=[self.emergency.id]),
            {"rating": rating, "comment": comment},
            format="json",
        )

    def test_feedback_only_after_resolved(self):
        self.assertEqual(self.give(self.citizen).status_code, 400)

    def test_feedback_once_and_visible_in_detail(self):
        self.emergency.status = EmergencyStatus.RESOLVED
        self.emergency.save(update_fields=["status"])
        self.assertEqual(self.give(self.citizen, 7).status_code, 400)
        res = self.give(self.citizen, 4)
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["feedback"]["rating"], 4)
        self.assertEqual(self.give(self.citizen).status_code, 400)
        self.assertEqual(EmergencyFeedback.objects.count(), 1)
        admin_res = self.as_user(self.admin).get(
            reverse("emergencies:admin-emergency-detail", args=[self.emergency.id])
        )
        self.assertEqual(admin_res.data["feedback"]["comment"], "Quick and kind")

    def test_other_citizen_cannot_rate(self):
        self.emergency.status = EmergencyStatus.RESOLVED
        self.emergency.save(update_fields=["status"])
        self.assertEqual(self.give(self.other_citizen).status_code, 404)


class AdminFeedbackListTests(LifecycleBase):
    """The Admin's "Complaints & Feedback" page: summary cards plus a filterable list."""

    url = None

    def setUp(self):
        super().setUp()
        self.url = reverse("emergencies:admin-feedback")
        self.emergency.status = EmergencyStatus.RESOLVED
        self.emergency.save(update_fields=["status"])
        EmergencyFeedback.objects.create(
            emergency=self.emergency,
            reporter=self.citizen,
            rating=2,
            response_helpful=False,
            responders_courteous="NO",
            comment="Came late",
        )
        second = make_emergency(self.other_citizen)
        EmergencyFeedback.objects.create(
            emergency=second,
            reporter=self.other_citizen,
            rating=5,
            response_helpful=True,
            responders_courteous="YES",
            comment="Excellent team",
        )

    def test_summary_and_list(self):
        res = self.as_user(self.admin).get(self.url)
        self.assertEqual(res.status_code, 200, res.data)
        summary = res.data["summary"]
        self.assertEqual(summary["total"], 2)
        self.assertEqual(summary["average"], 3.5)
        self.assertEqual(summary["helpful_pct"], 50)
        self.assertEqual(summary["courteous_pct"], 50)
        self.assertEqual(summary["low_ratings"], 1)
        self.assertEqual(summary["distribution"][2], 1)
        self.assertEqual(len(res.data["results"]), 2)
        row = next(r for r in res.data["results"] if r["rating"] == 2)
        self.assertEqual(row["tracking_id"], self.emergency.tracking_id)
        self.assertEqual(row["volunteers"], [self.vol.get_full_name() or self.vol.username])

    def test_filters_do_not_change_the_summary(self):
        res = self.as_user(self.admin).get(self.url, {"rating": "LOW"})
        self.assertEqual([r["rating"] for r in res.data["results"]], [2])
        self.assertEqual(res.data["summary"]["total"], 2)
        res = self.as_user(self.admin).get(self.url, {"q": "excellent"})
        self.assertEqual([r["rating"] for r in res.data["results"]], [5])
        res = self.as_user(self.admin).get(self.url, {"rating": "5"})
        self.assertEqual(len(res.data["results"]), 1)

    def test_only_admin_can_open_it(self):
        for user in (self.citizen, self.vol):
            self.assertEqual(self.as_user(user).get(self.url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, (401, 403))


class ChatTests(LifecycleBase):
    def send(self, user, body="On my way"):
        return self.as_user(user).post(
            reverse("emergencies:emergency-messages", args=[self.emergency.id]), {"body": body}, format="json"
        )

    def read(self, user, **params):
        return self.as_user(user).get(reverse("emergencies:emergency-messages", args=[self.emergency.id]), params)

    def send_to(self, user, channel, body="hi"):
        return self.as_user(user).post(
            reverse("emergencies:emergency-messages", args=[self.emergency.id]),
            {"body": body, "channel": channel},
            format="json",
        )

    def mark_read(self, user, channel):
        return self.as_user(user).post(
            reverse("emergencies:emergency-messages-read", args=[self.emergency.id]),
            {"channel": channel},
            format="json",
        )

    def test_reporter_thread_is_reporter_and_volunteer_only(self):
        # The reporter and the volunteer talk in the REPORTER thread; the admin may read it but not write
        self.assertEqual(self.send(self.citizen, "Please hurry").status_code, 201)
        self.assertEqual(self.send(self.vol, "Coming now").status_code, 201)
        self.assertEqual(self.send(self.admin, "Coordinator here").status_code, 403)
        for user in (self.citizen, self.vol, self.admin):
            res = self.read(user, channel="REPORTER")
            self.assertEqual([m["body"] for m in res.data["results"]], ["Please hurry", "Coming now"])
        self.assertEqual([m["mine"] for m in self.read(self.vol, channel="REPORTER").data["results"]], [False, True])
        self.assertTrue(self.read(self.citizen).data["can_send"])
        self.assertFalse(self.read(self.admin, channel="REPORTER").data["can_send"])

    def test_citizen_never_sees_the_team_thread(self):
        self.assertEqual(self.send_to(self.admin, "TEAM", "Staging at the school").status_code, 201)
        self.assertEqual(self.send_to(self.vol, "TEAM", "Understood").status_code, 201)
        # The volunteer and the admin both read it
        for user in (self.vol, self.admin):
            res = self.read(user, channel="TEAM")
            self.assertEqual([m["body"] for m in res.data["results"]], ["Staging at the school", "Understood"])
        # The citizen cannot read it, write in it, or even see that it exists
        self.assertEqual(self.read(self.citizen, channel="TEAM").status_code, 404)
        self.assertEqual(self.send_to(self.citizen, "TEAM").status_code, 404)
        self.assertEqual([c["key"] for c in self.read(self.citizen).data["channels"]], ["REPORTER"])
        self.assertEqual([c["key"] for c in self.read(self.vol).data["channels"]], ["REPORTER", "TEAM"])
        # The admin starts in the team thread
        self.assertEqual(self.read(self.admin).data["channel"], "TEAM")

    def test_unread_counts_are_saved_and_cleared_by_reading(self):
        self.send(self.vol, "one")
        self.send(self.vol, "two")
        self.send_to(self.admin, "TEAM", "admin note")
        # The citizen has 2 unread from the volunteer, and none of the admin's note
        citizen_channels = {c["key"]: c["unread"] for c in self.read(self.citizen).data["channels"]}
        self.assertEqual(citizen_channels, {"REPORTER": 2})
        # My own messages never count as unread for me
        self.assertEqual(
            {c["key"]: c["unread"] for c in self.read(self.vol).data["channels"]}, {"REPORTER": 0, "TEAM": 1}
        )
        # Reading clears it, and it stays cleared on the next request (nothing is kept in the browser)
        self.assertEqual(self.mark_read(self.citizen, "REPORTER").status_code, 200)
        self.assertEqual({c["key"]: c["unread"] for c in self.read(self.citizen).data["channels"]}, {"REPORTER": 0})
        # A new message after reading is counted again
        self.send(self.vol, "three")
        self.assertEqual({c["key"]: c["unread"] for c in self.read(self.citizen).data["channels"]}, {"REPORTER": 1})
        # Marking the thread read twice is fine, and one person's marker does not clear another's
        self.mark_read(self.citizen, "REPORTER")
        self.mark_read(self.citizen, "REPORTER")
        self.assertEqual(EmergencyChatRead.objects.filter(user=self.citizen).count(), 1)
        self.assertEqual(
            {c["key"]: c["unread"] for c in self.read(self.admin).data["channels"]}, {"REPORTER": 3, "TEAM": 0}
        )

    def test_cannot_mark_a_thread_read_that_you_cannot_see(self):
        self.assertEqual(self.mark_read(self.citizen, "TEAM").status_code, 404)
        self.assertEqual(self.mark_read(self.stranger, "REPORTER").status_code, 404)

    def test_outsiders_get_404(self):
        self.assertEqual(self.send(self.stranger).status_code, 404)
        self.assertEqual(self.read(self.stranger).status_code, 404)
        self.assertEqual(self.read(self.other_citizen).status_code, 404)

    def test_empty_and_too_long_rejected(self):
        self.assertEqual(self.send(self.citizen, "   ").status_code, 400)
        self.assertEqual(self.send(self.citizen, "x" * 1001).status_code, 400)

    def test_incremental_fetch_with_after(self):
        first = self.send(self.citizen, "one").data
        self.send(self.citizen, "two")
        res = self.read(self.citizen, after=first["created_at"])
        self.assertEqual([m["body"] for m in res.data["results"]], ["two"])

    def test_no_chat_before_a_volunteer_is_assigned(self):
        fresh = make_emergency(self.citizen)
        self.client.force_authenticate(self.citizen)
        res = self.client.post(
            reverse("emergencies:emergency-messages", args=[fresh.id]), {"body": "hello"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertFalse(self.client.get(reverse("emergencies:emergency-messages", args=[fresh.id])).data["can_send"])

    def test_closed_request_is_read_only(self):
        self.send(self.citizen, "before")
        self.set_status("CANCELLED", "Done")
        self.assertEqual(self.send(self.citizen, "after").status_code, 400)
        res = self.read(self.citizen)
        self.assertEqual(len(res.data["results"]), 1)
        self.assertFalse(res.data["can_send"])
        self.assertEqual(EmergencyMessage.objects.count(), 1)
