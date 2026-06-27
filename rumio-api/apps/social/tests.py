from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

User = get_user_model()

SAMPLE_GPX = """<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>
    <trkpt lat="37.31" lon="-5.89"><ele>50</ele></trkpt>
    <trkpt lat="37.33" lon="-5.87"><ele>120</ele></trkpt>
  </trkseg></trk>
</gpx>
"""


class CommentDeleteTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="owner", email="o@x.com", password="testpass123"
        )
        self._auth("owner")
        self.route_id = self.client.post(
            "/api/routes/",
            {
                "title": "R",
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "a.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        ).data["id"]
        self.comment_id = self.client.post(
            f"/api/routes/{self.route_id}/comments/", {"body": "Nice"}, format="json"
        ).data["id"]

    def _auth(self, username):
        login = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_owner_can_delete_comment(self):
        resp = self.client.delete(f"/api/comments/{self.comment_id}/")
        self.assertEqual(resp.status_code, 204)

    def test_other_user_cannot_delete_comment(self):
        User.objects.create_user(username="bob", email="b@x.com", password="testpass123")
        self._auth("bob")
        resp = self.client.delete(f"/api/comments/{self.comment_id}/")
        self.assertEqual(resp.status_code, 404)


class NotificationTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="owner", email="o@x.com", password="testpass123"
        )
        User.objects.create_user(
            username="bob", email="b@x.com", password="testpass123"
        )
        self._auth("owner")
        self.route_id = self.client.post(
            "/api/routes/",
            {
                "title": "R",
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "a.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        ).data["id"]

    def _auth(self, username):
        login = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def test_like_creates_notification_for_route_owner(self):
        self._auth("bob")
        self.client.post(f"/api/routes/{self.route_id}/like/", format="json")
        self._auth("owner")
        resp = self.client.get("/api/notifications/")
        self.assertEqual(resp.status_code, 200)
        results = resp.data["results"] if "results" in resp.data else resp.data
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["verb"], "liked")
        self.assertEqual(results[0]["actor"], "bob")
        self.assertEqual(results[0]["route_id"], self.route_id)

    def test_no_self_notification(self):
        # Owner liking their own route should not notify themselves.
        self.client.post(f"/api/routes/{self.route_id}/like/", format="json")
        resp = self.client.get("/api/notifications/")
        results = resp.data["results"] if "results" in resp.data else resp.data
        self.assertEqual(len(results), 0)

    def test_unread_count_and_mark_read(self):
        self._auth("bob")
        self.client.post(f"/api/routes/{self.route_id}/like/", format="json")
        self._auth("owner")
        count = self.client.get("/api/notifications/unread_count/")
        self.assertEqual(count.data["count"], 1)
        marked = self.client.post("/api/notifications/mark_read/", format="json")
        self.assertEqual(marked.status_code, 204)
        after = self.client.get("/api/notifications/unread_count/")
        self.assertEqual(after.data["count"], 0)
