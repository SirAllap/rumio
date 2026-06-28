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


class CollectionTests(APITestCase):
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

    def test_create_add_and_view(self):
        cid = self.client.post(
            "/api/collections/", {"name": "Wishlist"}, format="json"
        ).data["id"]
        add = self.client.post(
            f"/api/collections/{cid}/routes/{self.route_id}/", format="json"
        )
        self.assertEqual(add.status_code, 201)

        detail = self.client.get(f"/api/collections/{cid}/")
        self.assertEqual(detail.data["route_count"], 1)
        self.assertEqual(len(detail.data["routes"]), 1)
        self.assertEqual(detail.data["routes"][0]["id"], self.route_id)

    def test_remove_route(self):
        cid = self.client.post(
            "/api/collections/", {"name": "Temp"}, format="json"
        ).data["id"]
        self.client.post(f"/api/collections/{cid}/routes/{self.route_id}/")
        rm = self.client.delete(f"/api/collections/{cid}/routes/{self.route_id}/")
        self.assertEqual(rm.status_code, 204)
        detail = self.client.get(f"/api/collections/{cid}/")
        self.assertEqual(detail.data["route_count"], 0)

    def test_private_collection_hidden_from_others(self):
        cid = self.client.post(
            "/api/collections/",
            {"name": "Secret", "is_public": False},
            format="json",
        ).data["id"]
        self._auth("bob")
        resp = self.client.get(f"/api/collections/{cid}/")
        self.assertEqual(resp.status_code, 404)
        # And it must not appear in the owner's public collection list.
        listed = self.client.get("/api/users/owner/collections/")
        results = listed.data["results"] if "results" in listed.data else listed.data
        self.assertEqual(len(results), 0)

    def test_non_owner_cannot_add(self):
        cid = self.client.post(
            "/api/collections/", {"name": "Mine"}, format="json"
        ).data["id"]
        self._auth("bob")
        resp = self.client.post(
            f"/api/collections/{cid}/routes/{self.route_id}/", format="json"
        )
        self.assertEqual(resp.status_code, 404)


class CompletionTests(APITestCase):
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

    def test_log_completion_and_stats(self):
        self._auth("bob")
        resp = self.client.post(
            f"/api/routes/{self.route_id}/complete/",
            {"note": "Great day out"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201)

        detail = self.client.get(f"/api/routes/{self.route_id}/")
        self.assertTrue(detail.data["is_completed"])
        self.assertEqual(detail.data["completions_count"], 1)

        stats = self.client.get("/api/users/bob/stats/")
        self.assertEqual(stats.data["routes_completed"], 1)
        self.assertEqual(stats.data["total_activities"], 1)
        self.assertGreater(stats.data["total_distance_km"], 0)

    def test_completion_notifies_owner(self):
        self._auth("bob")
        self.client.post(f"/api/routes/{self.route_id}/complete/", format="json")
        self._auth("owner")
        notifs = self.client.get("/api/notifications/")
        results = (
            notifs.data["results"] if "results" in notifs.data else notifs.data
        )
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["verb"], "completed")

    def test_uncomplete_clears_logbook(self):
        self._auth("bob")
        self.client.post(f"/api/routes/{self.route_id}/complete/", format="json")
        resp = self.client.delete(f"/api/routes/{self.route_id}/complete/")
        self.assertEqual(resp.status_code, 204)
        stats = self.client.get("/api/users/bob/stats/")
        self.assertEqual(stats.data["total_activities"], 0)

    def test_completed_list_endpoint(self):
        self._auth("bob")
        self.client.post(f"/api/routes/{self.route_id}/complete/", format="json")
        resp = self.client.get("/api/users/bob/completed/")
        self.assertEqual(resp.status_code, 200)
        results = resp.data["results"] if "results" in resp.data else resp.data
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["id"], self.route_id)

    def _png_upload(self, name="trip.png"):
        from io import BytesIO

        from PIL import Image

        buf = BytesIO()
        Image.new("RGB", (8, 8), (12, 120, 60)).save(buf, "PNG")
        return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")

    def test_trip_report_with_photo(self):
        self._auth("bob")
        cid = self.client.post(
            f"/api/routes/{self.route_id}/complete/",
            {"note": "Stunning ridge views"},
            format="json",
        ).data["id"]
        up = self.client.post(
            f"/api/completions/{cid}/photos/",
            {"photo": self._png_upload()},
            format="multipart",
        )
        self.assertEqual(up.status_code, 201)

        # The route's completion log surfaces the note + photo as a trip report.
        log = self.client.get(f"/api/routes/{self.route_id}/complete/")
        self.assertEqual(log.status_code, 200)
        self.assertEqual(log.data[0]["note"], "Stunning ridge views")
        self.assertEqual(len(log.data[0]["photos"]), 1)
        self.assertIn(".png", log.data[0]["photos"][0]["photo"])

    def test_cannot_add_photo_to_others_completion(self):
        self._auth("bob")
        cid = self.client.post(
            f"/api/routes/{self.route_id}/complete/", format="json"
        ).data["id"]
        self._auth("owner")
        resp = self.client.post(
            f"/api/completions/{cid}/photos/",
            {"photo": self._png_upload()},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 404)
