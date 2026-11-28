from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status
from emergencies.models import EmergencyRequest, EmergencyStatusUpdate

User = get_user_model()


class EmergencyReportingTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.citizen_user = User.objects.create_user(
            username="citizen_user",
            email="citizen@example.com",
            password="Password123!",
            first_name="Citizen",
            last_name="One",
            phone_number="+919876500001",
            role=User.ROLE_CITIZEN
        )

        self.other_user = User.objects.create_user(
            username="other_user",
            email="other@example.com",
            password="Password123!",
            first_name="Citizen",
            last_name="Two",
            phone_number="+919876500002",
            role=User.ROLE_CITIZEN
        )

        login_res = self.client.post('/api/accounts/login/', {
            "username": "citizen_user",
            "password": "Password123!"
        }, format='json')
        self.citizen_token = login_res.data["tokens"]["access"]

        self.report_url = '/api/emergencies/report/'
        self.guest_report_url = '/api/emergencies/guest-report/'
        self.history_url = '/api/emergencies/history/'
        self.track_url = '/api/emergencies/track/'

    def test_citizen_emergency_submission(self):
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.citizen_token}')
        payload = {
            "title": "Severe flooding near residential area",
            "description": "Flood water entering ground floor, need boat rescue.",
            "emergency_type": "FLOOD_RESCUE",
            "severity": "CRITICAL",
            "latitude": 10.0158,
            "longitude": 76.3418,
            "address": "Kalamassery, Kochi",
            "landmark": "Near CUSAT metro station",
            "affected_people_count": 6,
            "requires_ambulance": False,
            "requires_fire_service": True
        }

        response = self.client.post(self.report_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("tracking_id", response.data)
        tracking_id = response.data["tracking_id"]

        # Verify DB object
        emergency = EmergencyRequest.objects.get(tracking_id=tracking_id)
        self.assertEqual(emergency.reporter, self.citizen_user)
        self.assertEqual(emergency.reporter_type, EmergencyRequest.REPORTER_CITIZEN)
        self.assertEqual(emergency.status, EmergencyRequest.STATUS_REPORTED)
        self.assertEqual(emergency.status_history.count(), 1)

    def test_citizen_report_requires_authentication(self):
        payload = {
            "title": "Road accident",
            "description": "Accident description",
            "emergency_type": "ACCIDENT",
            "severity": "HIGH",
            "address": "Ernakulam"
        }
        # No credentials provided
        response = self.client.post(self.report_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_guest_emergency_submission_without_registration(self):
        payload = {
            "reporter_name": "Anonymous Guest",
            "reporter_phone": "+919447000111",
            "title": "Fire broke out in warehouse",
            "description": "Heavy smoke visible, warehouse contains plastic goods.",
            "emergency_type": "FIRE",
            "severity": "CRITICAL",
            "address": "Industrial Area, Angamaly",
            "landmark": "Near Railway overbridge",
            "affected_people_count": 2,
            "requires_fire_service": True
        }

        response = self.client.post(self.guest_report_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("tracking_id", response.data)
        self.assertIn("guest_tracking_token", response.data)
        self.assertIsNotNone(response.data["guest_tracking_token"])

        # Check DB
        tracking_id = response.data["tracking_id"]
        emergency = EmergencyRequest.objects.get(tracking_id=tracking_id)
        self.assertIsNone(emergency.reporter)
        self.assertEqual(emergency.reporter_type, EmergencyRequest.REPORTER_GUEST)

    def test_guest_emergency_tracking_with_valid_token(self):
        # Create a guest emergency first
        guest_res = self.client.post(self.guest_report_url, {
            "reporter_name": "Guest Tracker",
            "reporter_phone": "+919447000222",
            "title": "Medical help required",
            "description": "Elderly person collapsed",
            "emergency_type": "MEDICAL",
            "severity": "HIGH",
            "address": "Aluva"
        }, format='json')

        tracking_id = guest_res.data["tracking_id"]
        token = guest_res.data["guest_tracking_token"]

        # Track via GET query params
        get_res = self.client.get(f"{self.track_url}?tracking_id={tracking_id}&token={token}")
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data["tracking_id"], tracking_id)
        self.assertEqual(get_res.data["status"], "REPORTED")

        # Track via POST body
        post_res = self.client.post(self.track_url, {
            "tracking_id": tracking_id,
            "token": token
        }, format='json')
        self.assertEqual(post_res.status_code, status.HTTP_200_OK)
        self.assertEqual(post_res.data["tracking_id"], tracking_id)

    def test_guest_emergency_tracking_with_invalid_token(self):
        guest_res = self.client.post(self.guest_report_url, {
            "reporter_name": "Guest Tracker",
            "reporter_phone": "+919447000222",
            "title": "Accident report",
            "description": "Minor crash",
            "emergency_type": "ACCIDENT",
            "severity": "LOW",
            "address": "Kochi"
        }, format='json')

        tracking_id = guest_res.data["tracking_id"]

        # Attempt tracking with forged/wrong token
        response = self.client.get(f"{self.track_url}?tracking_id={tracking_id}&token=wrong_fraudulent_token")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_citizen_emergency_history_isolation(self):
        # Create emergency for citizen_user
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {self.citizen_token}')
        self.client.post(self.report_url, {
            "title": "Citizen 1 Emergency",
            "description": "Details",
            "emergency_type": "MEDICAL",
            "severity": "MEDIUM",
            "address": "Kochi"
        }, format='json')

        # Create emergency for other_user directly in DB
        EmergencyRequest.objects.create(
            reporter=self.other_user,
            reporter_type=EmergencyRequest.REPORTER_CITIZEN,
            reporter_name="Citizen Two",
            reporter_phone="+919876500002",
            title="Citizen 2 Emergency",
            description="Other details",
            address="Kottayam"
        )

        # citizen_user calls history endpoint
        response = self.client.get(self.history_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["title"], "Citizen 1 Emergency")
