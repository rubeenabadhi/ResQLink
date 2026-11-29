from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from accounts.models import UserRole

User = get_user_model()


class AccountsAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_citizen_url = '/api/accounts/register/citizen/'
        self.register_volunteer_url = '/api/accounts/register/volunteer/'
        self.login_url = '/api/accounts/login/'
        self.profile_url = '/api/accounts/profile/'
        self.token_refresh_url = '/api/accounts/token/refresh/'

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
            "emergency_contact_phone": "+919876543211"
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
            "experience_notes": "Active in rescue ops"
        }

    def test_citizen_registration_success(self):
        response = self.client.post(self.register_citizen_url, self.citizen_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("user", response.data)
        self.assertEqual(response.data["user"]["username"], "citizen_rahul")
        self.assertEqual(response.data["user"]["role"], "CITIZEN")

        user = User.objects.get(username="citizen_rahul")
        self.assertTrue(user.check_password("Password123!"))
        self.assertTrue(user.is_verified)

    def test_volunteer_registration_requires_verification(self):
        response = self.client.post(self.register_volunteer_url, self.volunteer_data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("user", response.data)
        self.assertEqual(response.data["user"]["role"], "VOLUNTEER")
        self.assertEqual(response.data["user"]["skills"], "Water Rescue, First Aid, Swimming")

        # Newly registered volunteer must have is_verified=False until admin verifies
        volunteer = User.objects.get(username="volunteer_vineeth")
        self.assertFalse(volunteer.is_verified)

    def test_registration_password_mismatch(self):
        data = self.citizen_data.copy()
        data["confirm_password"] = "MismatchPass!"
        response = self.client.post(self.register_citizen_url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("confirm_password", response.data)

    def test_citizen_login_with_username_returns_jwt(self):
        self.client.post(self.register_citizen_url, self.citizen_data, format='json')

        login_payload = {
            "username": "citizen_rahul",
            "password": "Password123!"
        }
        response = self.client.post(self.login_url, login_payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("tokens", response.data)
        self.assertIn("access", response.data["tokens"])
        self.assertIn("refresh", response.data["tokens"])

    def test_protected_profile_access_with_valid_jwt(self):
        self.client.post(self.register_citizen_url, self.citizen_data, format='json')
        login_res = self.client.post(self.login_url, {
            "username": "citizen_rahul",
            "password": "Password123!"
        }, format='json')
        access_token = login_res.data["tokens"]["access"]

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        response = self.client.get(self.profile_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "citizen_rahul")
        self.assertEqual(response.data["city"], "Kochi")

    def test_admin_volunteer_verification_flow(self):
        # 1. Create superuser admin
        admin = User.objects.create_superuser(
            username="admin_user",
            email="admin@resqnet.org",
            password="AdminPassword123!"
        )
        self.assertEqual(admin.role, UserRole.ADMIN)

        # 2. Register volunteer
        self.client.post(self.register_volunteer_url, self.volunteer_data, format='json')
        volunteer = User.objects.get(username="volunteer_vineeth")
        self.assertFalse(volunteer.is_verified)

        # 3. Login as Admin
        admin_login = self.client.post(self.login_url, {
            "username": "admin_user",
            "password": "AdminPassword123!"
        }, format='json')
        admin_token = admin_login.data["tokens"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {admin_token}')

        # 4. Admin lists pending volunteers
        list_res = self.client.get('/api/accounts/admin/volunteers/?status=pending')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["count"], 1)

        # 5. Admin verifies volunteer
        verify_url = f'/api/accounts/admin/volunteers/{volunteer.id}/verify/'
        verify_res = self.client.post(verify_url)
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)

        # 6. Check volunteer is verified now
        volunteer.refresh_from_db()
        self.assertTrue(volunteer.is_verified)

    def test_non_admin_cannot_verify_volunteers(self):
        self.client.post(self.register_citizen_url, self.citizen_data, format='json')
        login_res = self.client.post(self.login_url, {
            "username": "citizen_rahul",
            "password": "Password123!"
        }, format='json')
        citizen_token = login_res.data["tokens"]["access"]

        # Citizen tries to access admin endpoint
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {citizen_token}')
        res = self.client.get('/api/accounts/admin/volunteers/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
