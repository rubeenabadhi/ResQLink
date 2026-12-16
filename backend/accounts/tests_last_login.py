from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import CustomUser, UserRole
from emergencies.tests_offers import make_user, PASSWORD


class LastLoginTests(APITestCase):
    """Logging in must record the time, so the Admin pages stop showing "Never logged in"."""

    def test_new_account_has_never_logged_in(self):
        user = make_user('fresh', role=UserRole.VOLUNTEER)
        self.assertIsNone(user.last_login)

    def test_login_records_last_login(self):
        user = make_user('vol', role=UserRole.VOLUNTEER)
        res = self.client.post(reverse('accounts:login'), {'username': 'vol', 'password': PASSWORD}, format='json')
        self.assertEqual(res.status_code, 200, res.data)
        user.refresh_from_db()
        self.assertIsNotNone(user.last_login)

    def test_wrong_password_does_not_record_login(self):
        user = make_user('vol2', role=UserRole.VOLUNTEER)
        self.client.post(reverse('accounts:login'), {'username': 'vol2', 'password': 'nope'}, format='json')
        user.refresh_from_db()
        self.assertIsNone(user.last_login)

    def test_admin_sees_last_login_in_user_detail(self):
        admin = make_user('adm', role=UserRole.ADMIN)
        vol = make_user('vol3', role=UserRole.VOLUNTEER)
        self.client.post(reverse('accounts:login'), {'username': 'vol3', 'password': PASSWORD}, format='json')
        self.client.force_authenticate(admin)
        res = self.client.get(reverse('accounts:admin-user-detail', args=[vol.id]))
        self.assertEqual(res.status_code, 200)
        self.assertIsNotNone(res.data['last_login'])
