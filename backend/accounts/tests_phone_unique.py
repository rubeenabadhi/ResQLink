from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from accounts.tests_validation import good_citizen

User = get_user_model()


class PhoneUniqueAtRegistrationTests(APITestCase):
    citizen_url = "/api/accounts/register/citizen/"
    volunteer_url = "/api/accounts/register/volunteer/"

    def test_same_mobile_number_cannot_register_twice(self):
        self.assertEqual(self.client.post(self.citizen_url, good_citizen(), format="json").status_code, 201)
        res = self.client.post(
            self.citizen_url, good_citizen(username="second_user", email="second@example.com"), format="json"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("phone_number", res.data)
        self.assertIn("already registered", str(res.data["phone_number"][0]))

    def test_same_number_in_other_format_is_still_a_duplicate(self):
        self.client.post(self.citizen_url, good_citizen(), format="json")
        res = self.client.post(
            self.citizen_url,
            good_citizen(username="second_user", email="second@example.com", phone_number="+91 98765 43210"),
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("phone_number", res.data)

    def test_volunteer_cannot_reuse_a_citizens_number(self):
        self.client.post(self.citizen_url, good_citizen(), format="json")
        data = good_citizen(username="vol_one", email="vol@example.com")
        data.update({"skills": "First Aid", "vehicle_type": "NONE"})
        res = self.client.post(self.volunteer_url, data, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("phone_number", res.data)

    def test_emergency_contact_number_may_be_shared(self):
        self.client.post(
            self.citizen_url,
            good_citizen(emergency_contact_name="Mum", emergency_contact_phone="9123456780"),
            format="json",
        )
        res = self.client.post(
            self.citizen_url,
            good_citizen(
                username="second_user",
                email="second@example.com",
                phone_number="9988776655",
                emergency_contact_name="Mum",
                emergency_contact_phone="9123456780",
            ),
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
