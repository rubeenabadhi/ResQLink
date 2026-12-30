from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from accounts.jwt_auth import generate_tokens_for_user

User = get_user_model()


class ProfileApiTests(APITestCase):
    """The My Profile page reads and edits the logged-in user's own data only."""

    def setUp(self):
        self.url = "/api/accounts/profile/"
        self.user = User.objects.create_user(
            username="rahul",
            email="rahul@example.com",
            password="Password123!",
            first_name="Rahul",
            last_name="Menon",
            is_email_verified=True,
        )
        self.other = User.objects.create_user(username="other", email="o@example.com", password="Password123!")
        access = generate_tokens_for_user(self.user)["access"]
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def test_requires_login(self):
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_returns_profile_with_citizen_code(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["citizen_code"].startswith("CTZ-"))
        for key in ("date_of_birth", "district", "state", "pincode", "is_email_verified", "created_at"):
            self.assertIn(key, res.data)

    def test_patch_updates_new_fields(self):
        res = self.client.patch(
            self.url,
            {
                "first_name": "Rahul",
                "date_of_birth": "1988-05-14",
                "district": "Ernakulam",
                "state": "Kerala",
                "pincode": "683101",
                "phone_number": "+91 98450 12345",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.district, "Ernakulam")
        self.assertEqual(str(self.user.date_of_birth), "1988-05-14")

    def test_bad_pincode_phone_dob_rejected(self):
        self.assertEqual(self.client.patch(self.url, {"pincode": "12ab"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.url, {"phone_number": "call-me"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.url, {"date_of_birth": "2999-01-01"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.url, {"first_name": "  "}, format="json").status_code, 400)

    def test_cannot_change_protected_fields(self):
        self.client.patch(self.url, {"email": "x@evil.com", "role": "ADMIN", "is_verified": True}, format="json")
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "rahul@example.com")
        self.assertEqual(self.user.role, "CITIZEN")
        self.assertFalse(self.user.is_verified)

    def test_soft_delete_account_blocks_login_and_tokens(self):
        bad = self.client.post("/api/accounts/delete-account/", {"password": "WrongPassword1!"}, format="json")
        self.assertEqual(bad.status_code, 400)

        res = self.client.post("/api/accounts/delete-account/", {"password": "Password123!"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_deleted)
        self.assertFalse(self.user.is_active)
        self.assertIsNotNone(self.user.deleted_at)

        self.assertEqual(self.client.get(self.url).status_code, 401)
        login_res = APIClient().post(
            "/api/accounts/login/", {"username": "rahul", "password": "Password123!"}, format="json"
        )
        self.assertEqual(login_res.status_code, 400)
