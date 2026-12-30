from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.jwt_auth import generate_tokens_for_user
from accounts.models import UserRole
from emergencies.models import EmergencyRequest

User = get_user_model()
PASSWORD = "Password123!"


def make_user(username, role=UserRole.CITIZEN, **extra):
    extra.setdefault("email", f"{username}@example.com")
    user = User.objects.create_user(username=username, password=PASSWORD, role=role, **extra)
    return user


def client_for(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {generate_tokens_for_user(user)['access']}")
    return client


class AdminLoginTests(TestCase):
    url = "/api/accounts/admin/login/"

    def setUp(self):
        cache.clear()  # the login throttle keeps its counter in the cache
        self.admin = make_user("boss", role=UserRole.ADMIN, is_staff=True)
        make_user("citizen1")

    def test_admin_can_login_with_username_or_email(self):
        for ident in ("boss", "BOSS@example.com"):
            res = APIClient().post(self.url, {"username": ident, "password": PASSWORD}, format="json")
            self.assertEqual(res.status_code, 200, res.content)
            self.assertEqual(res.data["user"]["role"], UserRole.ADMIN)
            self.assertIn("access", res.data["tokens"])

    def test_non_admin_gets_same_error_as_wrong_password(self):
        not_admin = APIClient().post(self.url, {"username": "citizen1", "password": PASSWORD}, format="json")
        wrong_pw = APIClient().post(self.url, {"username": "boss", "password": "nope-nope"}, format="json")
        self.assertEqual(not_admin.status_code, 400)
        self.assertEqual(not_admin.data, wrong_pw.data)

    def test_login_is_throttled(self):
        for _ in range(10):
            APIClient().post(self.url, {"username": "boss", "password": "bad-bad-bad"}, format="json")
        res = APIClient().post(self.url, {"username": "boss", "password": PASSWORD}, format="json")
        self.assertEqual(res.status_code, 429)


class AdminPermissionTests(TestCase):
    def setUp(self):
        self.citizen = make_user("citizen1")

    def test_only_admin_can_use_admin_endpoints(self):
        urls = [
            "/api/accounts/admin/dashboard/",
            "/api/accounts/admin/users/",
            f"/api/accounts/admin/users/{self.citizen.id}/",
        ]
        for url in urls:
            self.assertIn(APIClient().get(url).status_code, (401, 403))
            self.assertEqual(client_for(self.citizen).get(url).status_code, 403)


class AdminDashboardTests(TestCase):
    def setUp(self):
        self.admin = make_user("boss", role=UserRole.ADMIN, is_staff=True)
        self.citizen = make_user("citizen1")
        make_user("vol1", role=UserRole.VOLUNTEER, is_verified=False)
        make_user("vol2", role=UserRole.VOLUNTEER, is_verified=True)
        base = dict(reporter=self.citizen, reporter_name="C", reporter_phone="9876543210", description="d", address="a")
        EmergencyRequest.objects.create(title="t1", status="REPORTED", severity="CRITICAL", **base)
        EmergencyRequest.objects.create(title="t2", status="RESOLVED", **base)

    def test_dashboard_numbers_and_shape(self):
        data = client_for(self.admin).get("/api/accounts/admin/dashboard/").data
        self.assertEqual(data["users"]["citizens"], 1)
        self.assertEqual(data["users"]["volunteers"], 2)
        self.assertEqual(data["users"]["pending_volunteers"], 1)
        self.assertEqual(data["emergencies"]["total"], 2)
        self.assertEqual(data["emergencies"]["active"], 1)
        self.assertEqual(data["emergencies"]["critical_active"], 1)
        self.assertEqual(data["users"]["available_volunteers"], 1)
        self.assertEqual(data["emergencies"]["resolution_rate"], 50.0)
        self.assertEqual(len(data["trend"]), 14)
        self.assertEqual(sum(day["received"] for day in data["trend"]), 2)
        self.assertEqual(len(data["recent_emergencies"]), 2)
        self.assertEqual(data["recent_emergencies"][0]["reporter_name"], "C")
        self.assertTrue(any(a["type"] == "volunteer" for a in data["activities"]))

    def test_trend_ranges(self):
        api = client_for(self.admin)
        for key, size in (("daily", 14), ("weekly", 8), ("monthly", 6), ("nonsense", 14)):
            data = api.get("/api/accounts/admin/dashboard/", {"range": key}).data
            self.assertEqual(len(data["trend"]), size, key)
            # both reports were created just now, so the newest bucket holds them
            self.assertEqual(data["trend"][-1]["received"], 2, key)


class AdminUserManagementTests(TestCase):
    base = "/api/accounts/admin/users/"

    def setUp(self):
        self.admin = make_user("boss", role=UserRole.ADMIN, is_staff=True)
        self.api = client_for(self.admin)
        self.rahul = make_user("rahul", first_name="Rahul", last_name="Nair", city="Kochi")
        self.vol = make_user("vol1", role=UserRole.VOLUNTEER, is_verified=False)

    def test_list_filters_search_and_summary(self):
        data = self.api.get(self.base, {"role": "VOLUNTEER"}).data
        self.assertEqual([u["username"] for u in data["results"]], ["vol1"])
        self.assertEqual(data["summary"]["total"], 3)
        self.assertEqual(data["summary"]["active"], 3)
        self.assertTrue(data["results"][0]["display_id"].startswith("USR-VOL-"))
        self.assertEqual(self.api.get(self.base, {"q": "nair"}).data["count"], 1)
        self.assertEqual(self.api.get(self.base, {"status": "pending"}).data["count"], 1)

    def test_volunteer_availability_and_verified_filters(self):
        # vol1 (set up above) is unverified; is_available defaults to True, so pin it down
        # explicitly here too — it isn't the one this test is about.
        self.vol.is_available = False
        self.vol.save(update_fields=["is_available"])
        # Add a verified, available one and a verified, unavailable one.
        verified_available = make_user("vol2", role=UserRole.VOLUNTEER, is_verified=True)
        verified_available.is_available = True
        verified_available.save(update_fields=["is_available"])
        verified_busy = make_user("vol3", role=UserRole.VOLUNTEER, is_verified=True)
        verified_busy.is_available = False
        verified_busy.save(update_fields=["is_available"])

        data = self.api.get(self.base, {"role": "VOLUNTEER", "availability": "available"}).data
        self.assertEqual([u["username"] for u in data["results"]], ["vol2"])

        data = self.api.get(self.base, {"role": "VOLUNTEER", "status": "verified"}).data
        self.assertEqual(sorted(u["username"] for u in data["results"]), ["vol2", "vol3"])

        summary = self.api.get(self.base).data["summary"]
        self.assertEqual(summary["verified_volunteers"], 2)
        self.assertEqual(summary["available_volunteers"], 1)

    def test_pagination_is_capped_and_safe(self):
        data = self.api.get(self.base, {"page_size": 1, "page": 99}).data
        self.assertEqual(data["pages"], 3)
        self.assertEqual(data["page"], 3)
        self.assertEqual(self.api.get(self.base, {"page_size": "abc", "page": "x"}).status_code, 200)
        self.assertEqual(self.api.get(self.base, {"page_size": 9999}).data["page_size"], 50)

    def test_detail_has_profile_and_reports(self):
        EmergencyRequest.objects.create(
            reporter=self.rahul, title="t", reporter_name="R", reporter_phone="9876543210", description="d", address="a"
        )
        data = self.api.get(f"{self.base}{self.rahul.id}/").data
        self.assertEqual(data["city"], "Kochi")
        self.assertEqual(data["reports"]["count"], 1)

    def test_block_needs_a_real_reason(self):
        url = f"{self.base}{self.rahul.id}/block/"
        self.assertEqual(self.api.post(url, {}, format="json").status_code, 400)
        self.assertEqual(self.api.post(url, {"reason": "short"}, format="json").status_code, 400)
        self.rahul.refresh_from_db()
        self.assertTrue(self.rahul.is_active)

    def test_block_takes_effect_immediately_and_unblock_restores(self):
        victim_api = client_for(self.rahul)
        self.assertEqual(victim_api.get("/api/accounts/profile/").status_code, 200)

        res = self.api.post(
            f"{self.base}{self.rahul.id}/block/", {"reason": "Repeated false emergency reports"}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.rahul.refresh_from_db()
        self.assertFalse(self.rahul.is_active)
        self.assertEqual(self.rahul.blocked_by, self.admin)
        self.assertIsNotNone(self.rahul.blocked_at)
        self.assertIn(victim_api.get("/api/accounts/profile/").status_code, (401, 403))
        login = APIClient().post("/api/accounts/login/", {"username": "rahul", "password": PASSWORD}, format="json")
        self.assertEqual(login.status_code, 400)

        self.assertEqual(self.api.post(f"{self.base}{self.rahul.id}/unblock/").status_code, 200)
        self.rahul.refresh_from_db()
        self.assertTrue(self.rahul.is_active)
        self.assertEqual(self.rahul.block_reason, "")

    def test_cannot_block_self_admins_or_twice(self):
        reason = {"reason": "This is a long enough reason"}
        self.assertEqual(self.api.post(f"{self.base}{self.admin.id}/block/", reason, format="json").status_code, 400)
        other_admin = make_user("boss2", role=UserRole.ADMIN)
        self.assertEqual(self.api.post(f"{self.base}{other_admin.id}/block/", reason, format="json").status_code, 403)
        self.api.post(f"{self.base}{self.rahul.id}/block/", reason, format="json")
        self.assertEqual(self.api.post(f"{self.base}{self.rahul.id}/block/", reason, format="json").status_code, 400)
        self.assertEqual(self.api.post(f"{self.base}{self.vol.id}/unblock/").status_code, 400)


class AdminVolunteerVerificationTests(TestCase):
    """Approve / Reject a pending volunteer application."""

    def setUp(self):
        self.admin = make_user("chief2", role=UserRole.ADMIN, is_staff=True)
        self.api = client_for(self.admin)
        self.pending = make_user("newvol", role=UserRole.VOLUNTEER, is_verified=False)
        self.verify_url = f"/api/accounts/admin/volunteers/{self.pending.id}/verify/"
        self.reject_url = f"/api/accounts/admin/volunteers/{self.pending.id}/reject/"

    def test_approve_marks_volunteer_verified(self):
        res = self.api.post(self.verify_url)
        self.assertEqual(res.status_code, 200, res.content)
        self.pending.refresh_from_db()
        self.assertTrue(self.pending.is_verified)
        self.assertTrue(self.pending.is_active)

    def test_cannot_approve_twice(self):
        self.api.post(self.verify_url)
        res = self.api.post(self.verify_url)
        self.assertEqual(res.status_code, 400)

    def test_reject_requires_a_reason_long_enough(self):
        res = self.api.post(self.reject_url, {"reason": "too short"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_reject_blocks_login_and_records_who_and_why(self):
        res = self.api.post(self.reject_url, {"reason": "Could not verify identity documents"}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.pending.refresh_from_db()
        self.assertFalse(self.pending.is_verified)
        self.assertFalse(self.pending.is_active)
        self.assertEqual(self.pending.block_reason, "Could not verify identity documents")
        self.assertEqual(self.pending.blocked_by, self.admin)
        self.assertIsNotNone(self.pending.blocked_at)

        login = APIClient().post("/api/accounts/login/", {"username": "newvol", "password": PASSWORD}, format="json")
        self.assertEqual(login.status_code, 400)

    def test_cannot_reject_twice_or_an_already_verified_volunteer(self):
        self.api.post(self.reject_url, {"reason": "Incomplete application details"}, format="json")
        res = self.api.post(self.reject_url, {"reason": "Incomplete application details"}, format="json")
        self.assertEqual(res.status_code, 400)

        other = make_user("newvol2", role=UserRole.VOLUNTEER, is_verified=True)
        res = self.api.post(f"/api/accounts/admin/volunteers/{other.id}/reject/", {"reason": "x" * 15}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_approving_after_an_earlier_rejection_clears_the_rejection(self):
        self.api.post(self.reject_url, {"reason": "Incomplete application details"}, format="json")
        res = self.api.post(self.verify_url)
        self.assertEqual(res.status_code, 200, res.content)
        self.pending.refresh_from_db()
        self.assertTrue(self.pending.is_verified)
        self.assertTrue(self.pending.is_active)
        self.assertEqual(self.pending.block_reason, "")
        self.assertIsNone(self.pending.blocked_by)
