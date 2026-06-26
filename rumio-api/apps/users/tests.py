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


class ProfileTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_update_profile(self):
        resp = self.client.patch(
            "/api/auth/me/", {"name": "Alice A.", "bio": "Hiker"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["name"], "Alice A.")
        self.assertEqual(resp.data["bio"], "Hiker")

    def test_change_password(self):
        resp = self.client.post(
            "/api/auth/password/",
            {"old_password": "testpass123", "new_password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(resp.status_code, 204)
        # New password works, old one doesn't.
        ok = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)

    def test_change_password_wrong_old(self):
        resp = self.client.post(
            "/api/auth/password/",
            {"old_password": "wrong", "new_password": "brandnewpass1"},
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
