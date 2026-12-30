import io
from PIL import Image
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient, APITestCase

from accounts.jwt_auth import generate_tokens_for_user

User = get_user_model()


def good_citizen(**over):
    data = {
        "username": "rahul_nair",
        "email": "rahul.n@example.com",
        "password": "Passw0rd!x",
        "confirm_password": "Passw0rd!x",
        "first_name": "Rahul",
        "last_name": "Nair",
        "phone_number": "9876543210",
        "city": "Kochi",
    }
    data.update(over)
    return data


class RegistrationValidationTests(APITestCase):
    url = "/api/accounts/register/citizen/"

    def test_valid_registration_normalises_phone(self):
        res = self.client.post(self.url, good_citizen(phone_number="+91 98765 43210"), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(username="rahul_nair").phone_number, "9876543210")

    def test_each_bad_field_is_reported_separately(self):
        res = self.client.post(
            self.url,
            good_citizen(
                first_name="R",
                username="ab",
                phone_number="12345",
                city="Ko",
                password="weakpass",
                confirm_password="weakpass",
                address="x",
                emergency_contact_phone="98765",
            ),
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        for field in (
            "first_name",
            "username",
            "phone_number",
            "city",
            "password",
            "address",
            "emergency_contact_phone",
        ):
            self.assertIn(field, res.data, field)

    def test_phone_must_be_10_digits_starting_6_to_9(self):
        for bad in ("98765", "98765432101", "1234567890", "abcdefghij", "98765 4321a"):
            res = self.client.post(self.url, good_citizen(phone_number=bad), format="json")
            self.assertEqual(res.status_code, 400, bad)
            self.assertIn("phone_number", res.data)

    def test_names_reject_digits_and_symbols(self):
        for bad in ("R4hul", "Rahul@", "123"):
            res = self.client.post(self.url, good_citizen(first_name=bad), format="json")
            self.assertIn("first_name", res.data, bad)

    def test_malayalam_name_is_accepted(self):
        res = self.client.post(self.url, good_citizen(first_name="രാഹുൽ"), format="json")
        self.assertEqual(res.status_code, 201, res.data)


class ProfileFieldRuleTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="rahul", email="r@example.com", password="Passw0rd!x", first_name="Rahul"
        )
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + generate_tokens_for_user(self.user)["access"])
        self.url = "/api/accounts/profile/"

    def test_profile_rules(self):
        res = self.client.patch(
            self.url,
            {"city": "Ko", "district": "Er", "state": "K", "pincode": "012345", "phone_number": "123"},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        for field in ("city", "district", "state", "pincode", "phone_number"):
            self.assertIn(field, res.data, field)


def image_bytes(fmt="PNG", size=(800, 600)):
    buf = io.BytesIO()
    Image.new("RGB", size, (20, 90, 160)).save(buf, format=fmt)
    return buf.getvalue()


class AvatarAndPasswordTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="rahul", email="r@example.com", password="Passw0rd!x", first_name="Rahul"
        )
        self.other = User.objects.create_user(username="other", email="o@example.com", password="Passw0rd!x")
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + generate_tokens_for_user(self.user)["access"])
        self.avatar_url = "/api/accounts/profile/avatar/"

    def test_upload_serve_and_delete_avatar(self):
        up = SimpleUploadedFile("me.png", image_bytes(), content_type="image/png")
        res = self.client.post(self.avatar_url, {"avatar": up}, format="multipart")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(self.client.get("/api/accounts/profile/").data["has_avatar"])
        got = self.client.get(self.avatar_url)
        self.assertEqual(got.status_code, 200)
        img = Image.open(io.BytesIO(b"".join(got.streaming_content)))
        self.assertLessEqual(max(img.size), 512)  # shrunk
        self.assertEqual(self.client.delete(self.avatar_url).status_code, 200)
        self.assertEqual(self.client.get(self.avatar_url).status_code, 404)

    def test_avatar_requires_login_and_valid_image(self):
        self.assertEqual(APIClient().get(self.avatar_url).status_code, 401)
        fake = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        self.assertEqual(self.client.post(self.avatar_url, {"avatar": fake}, format="multipart").status_code, 400)
        big = SimpleUploadedFile("big.png", b"0" * (2 * 1024 * 1024 + 1), content_type="image/png")
        self.assertEqual(self.client.post(self.avatar_url, {"avatar": big}, format="multipart").status_code, 400)

    def test_change_password(self):
        url = "/api/accounts/change-password/"
        bad = self.client.post(
            url,
            {"current_password": "wrong", "new_password": "Newpass1!", "confirm_password": "Newpass1!"},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)
        self.assertIn("current_password", bad.data)
        weak = self.client.post(
            url, {"current_password": "Passw0rd!x", "new_password": "weak", "confirm_password": "weak"}, format="json"
        )
        self.assertIn("new_password", weak.data)
        mism = self.client.post(
            url,
            {"current_password": "Passw0rd!x", "new_password": "Newpass1!", "confirm_password": "Other1!x"},
            format="json",
        )
        self.assertIn("confirm_password", mism.data)
        ok = self.client.post(
            url,
            {"current_password": "Passw0rd!x", "new_password": "Newpass1!", "confirm_password": "Newpass1!"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Newpass1!"))
