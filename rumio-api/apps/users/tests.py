from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class FollowTests(APITestCase):
    def setUp(self):
        self.a = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        self.b = User.objects.create_user(
            username="bob", email="b@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_follow_and_unfollow(self):
        resp = self.client.post("/api/users/bob/follow/")
        self.assertEqual(resp.status_code, 201)

        profile = self.client.get("/api/users/bob/")
        self.assertEqual(profile.data["followers_count"], 1)

        resp = self.client.delete("/api/users/bob/follow/")
        self.assertEqual(resp.status_code, 204)

    def test_cannot_follow_self(self):
        resp = self.client.post("/api/users/alice/follow/")
        self.assertEqual(resp.status_code, 400)
