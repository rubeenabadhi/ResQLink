import io
import shutil
import tempfile
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APITestCase

from accounts.models import CustomUser
from emergencies import ai_assist
from emergencies.models import EmergencyRequest, IncidentCategory

TMP_BASE = tempfile.mkdtemp()


def png_file(name="a.png"):
    buf = io.BytesIO()
    Image.new("RGB", (4, 4), "red").save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class ReportPageBackendTests(APITestCase):
    def setUp(self):
        cache.clear()  # throttles use the cache

    def guest_payload(self, **extra):
        data = {
            "reporter_phone": "+91 9876543210",
            "emergency_type": "MEDICAL",
            "severity": "HIGH",
            "description": "Elderly man collapsed, not breathing.",
            "address": "Sector 4B, Kochi",
            "latitude": 9.97,
            "longitude": 76.28,
            "affected_people_count": 1,
        }
        data.update(extra)
        return data

    def test_meta_returns_active_categories_from_database(self):
        res = self.client.get(reverse("emergencies:metadata"))
        codes = [c["code"] for c in res.data["categories"]]
        self.assertIn("MEDICAL", codes)
        self.assertNotIn("FLOOD_RESCUE", codes)  # legacy one is hidden

    def test_guest_report_without_title_or_name(self):
        res = self.client.post(reverse("emergencies:guest-report"), self.guest_payload(), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        emergency = EmergencyRequest.objects.get(tracking_id=res.data["tracking_id"])
        self.assertTrue(emergency.title.startswith("Medical"))
        self.assertEqual(emergency.reporter_name, "Anonymous")
        self.assertEqual(res.data["emergency"]["emergency_type_display"], "Medical")

    def test_guest_report_requires_valid_phone(self):
        res = self.client.post(
            reverse("emergencies:guest-report"), self.guest_payload(reporter_phone="abc"), format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_inactive_or_unknown_category_rejected(self):
        res = self.client.post(
            reverse("emergencies:guest-report"), self.guest_payload(emergency_type="FLOOD_RESCUE"), format="json"
        )
        self.assertEqual(res.status_code, 400)
        IncidentCategory.objects.filter(code="FIRE").update(is_active=False)
        res = self.client.post(
            reverse("emergencies:guest-report"), self.guest_payload(emergency_type="FIRE"), format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_citizen_report_uses_profile_and_optional_phone(self):
        user = CustomUser.objects.create_user(
            username="cit", email="c@x.com", password="Pass12345!", phone_number="+919000000000"
        )
        self.client.force_authenticate(user)
        res = self.client.post(
            reverse("emergencies:citizen-report"),
            {
                "emergency_type": "FIRE",
                "description": "Kitchen fire",
                "address": "Main road",
                "reporter_phone": "+919111111111",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(
            EmergencyRequest.objects.get(tracking_id=res.data["tracking_id"]).reporter_phone, "+919111111111"
        )


class AiAssistTests(APITestCase):
    def setUp(self):
        cache.clear()

    def test_medical_text(self):
        r = ai_assist.rules_assist("My father is unconscious and bleeding, please send an ambulance")
        self.assertEqual(r["category"], "MEDICAL")
        self.assertEqual(r["severity"], "CRITICAL")
        self.assertTrue(r["needs_ambulance"])

    def test_fire_text_needs_fire_service(self):
        r = ai_assist.rules_assist("Fire and heavy smoke in the building")
        self.assertEqual(r["category"], "FIRE")
        self.assertTrue(r["needs_fire_service"])

    def test_malayalam_text(self):
        r = ai_assist.rules_assist("ഇവിടെ വെള്ളപ്പൊക്കം ആണ്, വെള്ളം കയറി")
        self.assertEqual(r["category"], "FLOOD")

    def test_no_match_falls_back_to_other(self):
        r = ai_assist.rules_assist("Something unusual is happening nearby")
        self.assertEqual(r["category"], "OTHER")
        self.assertFalse(r["matched"])

    def test_children_raise_severity(self):
        base = ai_assist.rules_assist("We need drinking water")["severity"]
        raised = ai_assist.rules_assist("We need drinking water for small children")["severity"]
        self.assertGreater(ai_assist.SEVERITY_ORDER.index(raised), ai_assist.SEVERITY_ORDER.index(base))

    def test_llm_output_is_validated(self):
        bad = {"category": "HACKED", "severity": "ULTRA", "summary": "x" * 1000}
        with mock.patch.object(ai_assist, "_llm_call", return_value=bad):
            r = ai_assist.assist("Fire and smoke everywhere in the flat")
        self.assertEqual(r["category"], "FIRE")  # unknown category ignored, rules kept
        self.assertNotEqual(r["severity"], "ULTRA")
        self.assertLessEqual(len(r["summary"]), 300)

    def test_llm_good_output_used(self):
        good = {"category": "RESCUE", "severity": "HIGH", "summary": "Person trapped."}
        with mock.patch.object(ai_assist, "_llm_call", return_value=good):
            r = ai_assist.assist("Someone is stuck somewhere")
        self.assertEqual((r["category"], r["source"]), ("RESCUE", "llm"))

    def test_endpoint_needs_enough_text_and_works_without_login(self):
        self.assertEqual(
            self.client.post(reverse("emergencies:ai-assist"), {"description": "hi"}, format="json").status_code, 400
        )
        res = self.client.post(
            reverse("emergencies:ai-assist"), {"description": "Flood water is rising fast"}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["category"], "FLOOD")

    def test_endpoint_is_rate_limited(self):
        codes = [
            self.client.post(
                reverse("emergencies:ai-assist"), {"description": "Flood water rising fast"}, format="json"
            ).status_code
            for _ in range(22)
        ]
        self.assertIn(429, codes)


@override_settings(BASE_DIR=__import__("pathlib").Path(TMP_BASE))
class PhotoUploadTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(TMP_BASE, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        cache.clear()
        res = self.client.post(
            reverse("emergencies:guest-report"),
            {
                "reporter_phone": "+919876543210",
                "emergency_type": "MEDICAL",
                "description": "Injured person",
                "address": "Somewhere",
            },
            format="json",
        )
        self.tid, self.token = res.data["tracking_id"], res.data["guest_tracking_token"]

    def upload(self, files, **extra):
        data = {"tracking_id": self.tid, "token": self.token, "images": files}
        data.update(extra)
        return self.client.post(reverse("emergencies:media-upload"), data, format="multipart")

    def test_guest_with_token_can_upload(self):
        self.assertEqual(self.upload([png_file()]).status_code, 201)

    def test_wrong_token_is_404(self):
        self.assertEqual(self.upload([png_file()], token="nope").status_code, 404)

    def test_non_image_rejected_even_if_named_png(self):
        fake = SimpleUploadedFile("evil.png", b"not an image", content_type="image/png")
        self.assertEqual(self.upload([fake]).status_code, 400)

    def test_max_three_photos(self):
        self.assertEqual(self.upload([png_file("1.png"), png_file("2.png"), png_file("3.png")]).status_code, 201)
        self.assertEqual(self.upload([png_file("4.png")]).status_code, 400)

    def test_other_citizen_cannot_upload_to_citizen_report(self):
        owner = CustomUser.objects.create_user(username="o", email="o@x.com", password="Pass12345!")
        other = CustomUser.objects.create_user(username="p", email="p@x.com", password="Pass12345!")
        self.client.force_authenticate(owner)
        res = self.client.post(
            reverse("emergencies:citizen-report"),
            {"emergency_type": "FIRE", "description": "fire", "address": "x"},
            format="json",
        )
        self.client.force_authenticate(other)
        r = self.client.post(
            reverse("emergencies:media-upload"),
            {"tracking_id": res.data["tracking_id"], "images": [png_file()]},
            format="multipart",
        )
        self.assertEqual(r.status_code, 404)


class OwnerTrackingTests(APITestCase):
    """A logged-in citizen tracks their own report with the Tracking ID only (no token)."""

    def setUp(self):
        self.owner = CustomUser.objects.create_user(
            username="owner_user",
            email="o@example.com",
            password="Password123!",
            phone_number="+919876500011",
            role=CustomUser.ROLE_CITIZEN,
        )
        self.other = CustomUser.objects.create_user(
            username="other_user2",
            email="x@example.com",
            password="Password123!",
            phone_number="+919876500012",
            role=CustomUser.ROLE_CITIZEN,
        )
        self.em = EmergencyRequest.objects.create(
            reporter=self.owner,
            reporter_type=EmergencyRequest.REPORTER_CITIZEN,
            reporter_name="Owner",
            reporter_phone="9876500011",
            title="Flood",
            description="Water rising",
            emergency_type="FLOOD",
            severity="HIGH",
            address="Kochi",
        )
        self.url = "/api/emergencies/track/"

    def _login(self, username):
        res = self.client.post(
            "/api/accounts/login/", {"username": username, "password": "Password123!"}, format="json"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['tokens']['access']}")

    def test_owner_can_track_with_id_only(self):
        self._login("owner_user")
        res = self.client.get(f"{self.url}?tracking_id={self.em.tracking_id}")
        self.assertEqual(res.status_code, 200)

    def test_other_user_cannot_track_with_id_only(self):
        self._login("other_user2")
        res = self.client.get(f"{self.url}?tracking_id={self.em.tracking_id}")
        self.assertEqual(res.status_code, 404)

    def test_guest_without_token_is_rejected(self):
        res = self.client.get(f"{self.url}?tracking_id={self.em.tracking_id}")
        self.assertEqual(res.status_code, 400)
