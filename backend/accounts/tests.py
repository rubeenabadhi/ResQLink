from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from accounts.models import UserRole, EmailOTP

User = get_user_model()


class AccountsAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_citizen_url = "/api/accounts/register/citizen/"
        self.register_volunteer_url = "/api/accounts/register/volunteer/"
        self.verify_otp_url = "/api/accounts/verify-email-otp/"
        self.resend_otp_url = "/api/accounts/resend-otp/"
        self.forgot_pw_url = "/api/accounts/forgot-password/"
        self.reset_pw_url = "/api/accounts/reset-password/"
        self.login_url = "/api/accounts/login/"
        self.profile_url = "/api/accounts/profile/"
        self.token_refresh_url = "/api/accounts/token/refresh/"

        self.citizen_data = {
            "username": "citizen_rahul",
            "email": "rahul@example.com",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "first_name": "Rahul",
            "last_name": "Nair",
            "phone_number": "+919876543210",
            "city": "Kochi",
            "emergency_contact_name": "Anil Nair",
            "emergency_contact_phone": "+919876543211",
        }

        self.volunteer_data = {
            "username": "volunteer_vineeth",
            "email": "vineeth@example.com",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "first_name": "Vineeth",
            "last_name": "S",
            "phone_number": "+919847001122",
            "city": "Aluva",
            "skills": "Water Rescue, First Aid, Swimming",
            "vehicle_type": "Boat, 4x4 Jeep",
            "experience_notes": "Active in rescue ops",
        }

    def test_citizen_registration_and_email_otp_flow(self):
        # 1. Register Citizen
        with self.captureOnCommitCallbacks(execute=True):  # the OTP e-mail is sent after the commit
            res = self.client.post(self.register_citizen_url, self.citizen_data, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        user = User.objects.get(username="citizen_rahul")
        self.assertFalse(user.is_email_verified)

        # 2. Check OTP generated in DB
        otp_record = EmailOTP.objects.get(email="rahul@example.com", purpose=EmailOTP.PURPOSE_REGISTRATION)
        self.assertEqual(len(otp_record.otp), 6)

        # 3. Wrong OTP returns 400
        bad_verify = self.client.post(
            self.verify_otp_url, {"email": "rahul@example.com", "otp": "000000"}, format="json"
        )
        self.assertEqual(bad_verify.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Correct OTP verifies email and returns tokens
        good_verify = self.client.post(
            self.verify_otp_url, {"email": "rahul@example.com", "otp": otp_record.otp}, format="json"
        )
        self.assertEqual(good_verify.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", good_verify.data)

        user.refresh_from_db()
        self.assertTrue(user.is_email_verified)

    def test_forgot_and_reset_password_with_otp(self):
        # Create user
        with self.captureOnCommitCallbacks(execute=True):  # the OTP e-mail is sent after the commit
            self.client.post(self.register_citizen_url, self.citizen_data, format="json")

        # Request reset OTP
        forgot_res = self.client.post(self.forgot_pw_url, {"email": "rahul@example.com"}, format="json")
        self.assertEqual(forgot_res.status_code, status.HTTP_200_OK)

        reset_otp = (
            EmailOTP.objects.filter(email="rahul@example.com", purpose=EmailOTP.PURPOSE_PASSWORD_RESET)
            .latest("created_at")
            .otp
        )

        # Reset password
        reset_res = self.client.post(
            self.reset_pw_url,
            {
                "email": "rahul@example.com",
                "otp": reset_otp,
                "new_password": "NewSecretPassword123!",
                "confirm_password": "NewSecretPassword123!",
            },
            format="json",
        )
        self.assertEqual(reset_res.status_code, status.HTTP_200_OK)

        # Login with new password
        login_res = self.client.post(
            self.login_url, {"username": "citizen_rahul", "password": "NewSecretPassword123!"}, format="json"
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

    def test_volunteer_registration_requires_verification(self):
        with self.captureOnCommitCallbacks(execute=True):  # the OTP e-mail is sent after the commit
            response = self.client.post(self.register_volunteer_url, self.volunteer_data, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("user", response.data)
        self.assertEqual(response.data["user"]["role"], "VOLUNTEER")

        volunteer = User.objects.get(username="volunteer_vineeth")
        self.assertFalse(volunteer.is_verified)

    def test_admin_volunteer_verification_flow(self):
        admin = User.objects.create_superuser(
            username="admin_user", email="admin@resqlink.org", password="AdminPassword123!"
        )
        self.assertEqual(admin.role, UserRole.ADMIN)

        with self.captureOnCommitCallbacks(execute=True):  # the OTP e-mail is sent after the commit
            self.client.post(self.register_volunteer_url, self.volunteer_data, format="json")
        volunteer = User.objects.get(username="volunteer_vineeth")

        admin_login = self.client.post(
            self.login_url, {"username": "admin_user", "password": "AdminPassword123!"}, format="json"
        )
        admin_token = admin_login.data["tokens"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")

        verify_url = f"/api/accounts/admin/volunteers/{volunteer.id}/verify/"
        verify_res = self.client.post(verify_url)
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)

        volunteer.refresh_from_db()
        self.assertTrue(volunteer.is_verified)
