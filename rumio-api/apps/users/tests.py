from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class HealthTests(APITestCase):
    def test_health_ok(self):
        resp = self.client.get("/api/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "ok")


class LogoutTests(APITestCase):
    def setUp(self):
        User.objects.create_user(
            username="alice", email="a@x.com", password="testpass123"
        )
        self.tokens = self.client.post(
            "/api/auth/login/",
            {"username": "alice", "password": "testpass123"},
            format="json",
        ).data

    def test_logout_blacklists_refresh_token(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tokens['access']}")
        out = self.client.post(
            "/api/auth/logout/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(out.status_code, 205)
        # The blacklisted refresh token can no longer be used.
        refreshed = self.client.post(
            "/api/auth/refresh/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)

    def test_refresh_rotates_token(self):
        refreshed = self.client.post(
            "/api/auth/refresh/", {"refresh": self.tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 200)
        self.assertIn("refresh", refreshed.data)
        self.assertNotEqual(refreshed.data["refresh"], self.tokens["refresh"])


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

    def test_is_following_flag(self):
        self.assertFalse(self.client.get("/api/users/bob/").data["is_following"])
        self.client.post("/api/users/bob/follow/")
        self.assertTrue(self.client.get("/api/users/bob/").data["is_following"])

    def test_followers_and_following_lists(self):
        # alice follows bob
        self.client.post("/api/users/bob/follow/")
        bobs_followers = self.client.get("/api/users/bob/followers/")
        self.assertEqual(bobs_followers.data["count"], 1)
        self.assertEqual(bobs_followers.data["results"][0]["username"], "alice")

        alice_following = self.client.get("/api/users/alice/following/")
        self.assertEqual(alice_following.data["count"], 1)
        self.assertEqual(alice_following.data["results"][0]["username"], "bob")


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

    def test_email_only_visible_to_owner(self):
        User.objects.create_user(
            username="bob", email="bob@x.com", password="testpass123"
        )
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.data["email"], "a@x.com")
        bob = self.client.get("/api/users/bob/")
        self.assertIsNone(bob.data["email"])

    def test_oversized_avatar_rejected(self):
        from io import BytesIO

        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        buf = BytesIO()
        Image.new("RGB", (8, 8), (0, 0, 0)).save(buf, "PNG")
        avatar = SimpleUploadedFile("a.png", buf.getvalue(), content_type="image/png")
        with override_settings(MAX_PHOTO_UPLOAD_BYTES=10):
            resp = self.client.patch(
                "/api/auth/me/", {"avatar": avatar}, format="multipart"
            )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("avatar", resp.data)
