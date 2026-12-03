from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase

User = get_user_model()


class TrackingTests(APITestCase):
    def setUp(self):
        self.free = User.objects.create_user(
            username="free", email="free@x.com", password="testpass123"
        )
        self.premium = User.objects.create_user(
            username="prem", email="prem@x.com", password="testpass123", is_premium=True
        )

    def auth(self, username):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    @override_settings(PREMIUM_FREE_FOR_ALL=False)
    def test_free_user_cannot_start_session(self):
        self.auth("free")
        resp = self.client.post(
            "/api/tracking/sessions/", {"title": "Hike"}, format="json"
        )
        self.assertEqual(resp.status_code, 403)

    @override_settings(PREMIUM_FREE_FOR_ALL=True)
    def test_free_user_can_start_session_while_everything_is_free(self):
        self.auth("free")
        resp = self.client.post(
            "/api/tracking/sessions/", {"title": "Hike"}, format="json"
        )
        self.assertEqual(resp.status_code, 201)

    def test_anonymous_cannot_start_session(self):
        resp = self.client.post("/api/tracking/sessions/", {}, format="json")
        self.assertIn(resp.status_code, (401, 403))

    def test_premium_session_lifecycle(self):
        self.auth("prem")
        resp = self.client.post(
            "/api/tracking/sessions/", {"title": "Hike"}, format="json"
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        token = resp.data["token"]
        self.assertTrue(resp.data["is_active"])
        self.assertIn(f"/track/{token}", resp.data["share_url"])

        ping = self.client.post(
            f"/api/tracking/sessions/{token}/pings/",
            {"points": [{"lng": -5.99, "lat": 37.38}, {"lng": -5.98, "lat": 37.39}]},
            format="json",
        )
        self.assertEqual(ping.status_code, 201, ping.data)
        self.assertEqual(ping.data["created"], 2)

        # Public read needs no auth and exposes the path but not the owner's email.
        self.client.credentials()
        pub = self.client.get(f"/api/tracking/sessions/{token}/")
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(len(pub.data["pings"]), 2)
        self.assertEqual(pub.data["owner"], "prem")
        self.assertNotIn("email", pub.data)

        # Owner stops the session.
        self.auth("prem")
        stop = self.client.post(f"/api/tracking/sessions/{token}/stop/")
        self.assertEqual(stop.status_code, 200)
        self.assertFalse(stop.data["is_active"])

        # Pings are rejected once ended.
        late = self.client.post(
            f"/api/tracking/sessions/{token}/pings/",
            {"points": [{"lng": 0, "lat": 0}]},
            format="json",
        )
        self.assertEqual(late.status_code, 400)

    def test_non_owner_cannot_ping(self):
        self.auth("prem")
        token = self.client.post(
            "/api/tracking/sessions/", {}, format="json"
        ).data["token"]
        User.objects.create_user(
            username="prem2", email="p2@x.com", password="testpass123", is_premium=True
        )
        self.auth("prem2")
        resp = self.client.post(
            f"/api/tracking/sessions/{token}/pings/",
            {"points": [{"lng": 0, "lat": 0}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 403)
