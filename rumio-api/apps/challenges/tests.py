from datetime import date, timedelta

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Challenge

User = get_user_model()


class ChallengeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="david", email="d@x.com", password="testpass123"
        )
        self.challenge = Challenge.objects.create(
            title="3 mountain routes",
            activity_type="hiking",
            target_count=3,
            start_date=date.today(),
            end_date=date.today() + timedelta(days=30),
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "david", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_list_challenges(self):
        resp = self.client.get("/api/challenges/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)

    def test_join_challenge(self):
        resp = self.client.post(f"/api/challenges/{self.challenge.id}/join/")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data["progress"], 0)
