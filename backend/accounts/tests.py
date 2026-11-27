from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
import time

User = get_user_model()


class AccountsAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_url = '/api/accounts/register/'
        self.login_url = '/api/accounts/login/'
        self.profile_url = '/api/accounts/profile/'
        self.token_refresh_url = '/api/accounts/token/refresh/'

        self.user_data = {
            "username": "citizen_rahul",
            "email": "rahul@example.com",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "first_name": "Rahul",
            "last_name": "Nair",
            "phone_number": "+919876543210",
            "city": "Kochi",
            "emergency_contact_name": "Anil Nair",
            "emergency_contact_phone": "+919876543211"
        }

    def test_citizen_registration_success(self):
        response = self.client.post(self.register_url, self.user_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("user", response.data)
        self.assertEqual(response.data["user"]["username"], "citizen_rahul")
        self.assertEqual(response.data["user"]["role"], "CITIZEN")

        # Verify password is encrypted in database
        user = User.objects.get(username="citizen_rahul")
        self.assertTrue(user.check_password("Password123!"))

    def test_registration_password_mismatch(self):
        data = self.user_data.copy()
        data["confirm_password"] = "MismatchPass!"
        response = self.client.post(self.register_url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("confirm_password", response.data)

    def test_citizen_login_with_username_returns_jwt(self):
        # Register user first
        self.client.post(self.register_url, self.user_data, format='json')

        login_payload = {
            "username": "citizen_rahul",
            "password": "Password123!"
        }
        response = self.client.post(self.login_url, login_payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", response.data)
        self.assertIn("access", response.data["tokens"])
        self.assertIn("refresh", response.data["tokens"])

    def test_citizen_login_with_email_returns_jwt(self):
        self.client.post(self.register_url, self.user_data, format='json')

        login_payload = {
            "username": "rahul@example.com",
            "password": "Password123!"
        }
        response = self.client.post(self.login_url, login_payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", response.data)

    def test_protected_profile_requires_jwt_auth(self):
        # Accessing profile without token should return 401
        response = self.client.get(self.profile_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_protected_profile_access_with_valid_jwt(self):
        # Register and login
        self.client.post(self.register_url, self.user_data, format='json')
        login_res = self.client.post(self.login_url, {
            "username": "citizen_rahul",
            "password": "Password123!"
        }, format='json')
        access_token = login_res.data["tokens"]["access"]

        # Request profile with Bearer header
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        response = self.client.get(self.profile_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "citizen_rahul")
        self.assertEqual(response.data["city"], "Kochi")

    def test_profile_update(self):
        self.client.post(self.register_url, self.user_data, format='json')
        login_res = self.client.post(self.login_url, {
            "username": "citizen_rahul",
            "password": "Password123!"
        }, format='json')
        access_token = login_res.data["tokens"]["access"]

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        patch_res = self.client.patch(self.profile_url, {
            "city": "Thiruvananthapuram",
            "phone_number": "+919999988888"
        }, format='json')

        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["user"]["city"], "Thiruvananthapuram")
        self.assertEqual(patch_res.data["user"]["phone_number"], "+919999988888")

    def test_refresh_token(self):
        self.client.post(self.register_url, self.user_data, format='json')
        login_res = self.client.post(self.login_url, {
            "username": "citizen_rahul",
            "password": "Password123!"
        }, format='json')
        refresh_token = login_res.data["tokens"]["refresh"]

        refresh_res = self.client.post(self.token_refresh_url, {"refresh": refresh_token}, format='json')
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        self.assertIn("access", refresh_res.data)
