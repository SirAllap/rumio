from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from apps.routes.models import Route
from apps.social.models import Completion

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

    def test_completed_list_says_the_day_of_the_last_walk(self):
        bob = User.objects.get(username="bob")
        for day in ("2026-12-20", "2026-12-26"):
            Completion.objects.create(user=bob, route_id=self.route_id, completed_on=day)
        resp = self.client.get("/api/users/bob/completed/")
        self.assertEqual([r["completed_on"] for r in resp.data["results"]], ["2026-12-26"])

    def test_completed_list_shows_private_routes_only_to_their_owner(self):
        route = Route.objects.get(pk=self.route_id)
        Route.objects.filter(pk=route.pk).update(is_public=False)
        Completion.objects.create(user=route.user, route=route)
        url = f"/api/users/{route.user.username}/completed/"
        self.client.credentials()
        self.assertEqual(self.client.get(url).data["results"], [])
        self._auth("bob")
        self.assertEqual(self.client.get(url).data["results"], [])
        self._auth(route.user.username)
        self.assertEqual(len(self.client.get(url).data["results"]), 1)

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


class ModerationTests(APITestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            username="alice", email="al@x.com", password="testpass123"
        )
        self.bob = User.objects.create_user(
            username="bob", email="bo@x.com", password="testpass123"
        )

    def _auth(self, username):
        login = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    def _make_route(self, title="R"):
        return self.client.post(
            "/api/routes/",
            {
                "title": title,
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile(
                    "a.gpx", SAMPLE_GPX.encode(), content_type="application/gpx+xml"
                ),
            },
            format="multipart",
        ).data["id"]

    def _titles(self):
        return [r["title"] for r in self.client.get("/api/routes/").data["results"]]

    def test_report_route_is_idempotent(self):
        self._auth("bob")
        rid = self._make_route("Bob route")
        self._auth("alice")
        r1 = self.client.post(
            "/api/reports/",
            {"target_type": "route", "target_id": rid, "reason": "spam"},
            format="json",
        )
        self.assertEqual(r1.status_code, 201, r1.data)
        r2 = self.client.post(
            "/api/reports/",
            {"target_type": "route", "target_id": rid, "reason": "inappropriate"},
            format="json",
        )
        self.assertEqual(r2.status_code, 201)
        from .models import ContentReport

        reports = ContentReport.objects.filter(reporter=self.alice)
        self.assertEqual(reports.count(), 1)  # deduped
        self.assertEqual(reports.first().reason, "inappropriate")  # updated

    def test_report_requires_valid_target(self):
        self._auth("alice")
        resp = self.client.post(
            "/api/reports/",
            {"target_type": "route", "target_id": 999999, "reason": "spam"},
            format="json",
        )
        self.assertEqual(resp.status_code, 404)

    def test_block_hides_routes_and_unblock_restores(self):
        self._auth("bob")
        self._make_route("Bob route")
        self._auth("alice")
        self.assertIn("Bob route", self._titles())
        blk = self.client.post("/api/blocks/", {"username": "bob"}, format="json")
        self.assertEqual(blk.status_code, 201)
        self.assertNotIn("Bob route", self._titles())
        self.assertTrue(self.client.get("/api/users/bob/").data["is_blocked"])
        unblk = self.client.delete("/api/blocks/bob/")
        self.assertEqual(unblk.status_code, 204)
        self.assertIn("Bob route", self._titles())

    def test_block_is_bidirectional(self):
        self._auth("alice")
        self._make_route("Alice route")
        self._auth("bob")
        self._make_route("Bob route")
        self.client.post("/api/blocks/", {"username": "alice"}, format="json")
        self.assertNotIn("Alice route", self._titles())  # bob can't see alice
        self._auth("alice")
        self.assertNotIn("Bob route", self._titles())  # alice can't see bob

    def test_cannot_block_self(self):
        self._auth("alice")
        resp = self.client.post("/api/blocks/", {"username": "alice"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_blocks_list(self):
        self._auth("alice")
        self.client.post("/api/blocks/", {"username": "bob"}, format="json")
        resp = self.client.get("/api/blocks/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual([b["username"] for b in resp.data], ["bob"])
