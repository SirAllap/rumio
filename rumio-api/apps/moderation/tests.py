from io import BytesIO

from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from django.contrib.gis.geos import LineString, Point
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APITestCase

from apps.moderation.models import ModerationAction
from apps.routes.models import Route, RoutePhoto
from apps.social.models import Comment, ContentReport

User = get_user_model()

_TRACK = [(-5.365, 36.760), (-5.352, 36.768), (-5.340, 36.775)]


def _png():
    buf = BytesIO()
    Image.new("RGB", (8, 8), (10, 20, 30)).save(buf, "PNG")
    return SimpleUploadedFile("p.png", buf.getvalue(), content_type="image/png")


def _make_route(user, title="Trail", public=True):
    track = LineString(*_TRACK, srid=4326)
    return Route.objects.create(
        user=user,
        title=title,
        path=track,
        start_point=Point(_TRACK[0], srid=4326),
        bbox=track.envelope,
        gpx_file=SimpleUploadedFile(f"{title}.gpx", b"<gpx/>"),
        is_public=public,
    )


class ModerationTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(username="owner", email="o@x.com", password="x")
        self.normal = User.objects.create_user(username="joe", email="j@x.com", password="x")
        self.mod = User.objects.create_user(
            username="mod", email="m@x.com", password="x", is_moderator=True
        )
        self.admin = User.objects.create_superuser(
            username="boss", email="b@x.com", password="x"
        )
        self.route = _make_route(self.owner, "El Chorro")

    # --- gating ---------------------------------------------------------------

    def test_non_moderator_forbidden(self):
        self.client.force_authenticate(self.normal)
        self.assertEqual(self.client.get("/api/moderation/reports/").status_code, 403)
        resp = self.client.post(
            "/api/moderation/hide/",
            {"target_type": "route", "target_id": self.route.id},
            format="json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_moderator_can_list_reports(self):
        ContentReport.objects.create(
            reporter=self.normal,
            content_type=ContentType.objects.get_for_model(Route),
            object_id=self.route.id,
            reason="spam",
        )
        self.client.force_authenticate(self.mod)
        resp = self.client.get("/api/moderation/reports/")
        self.assertEqual(resp.status_code, 200)
        row = resp.data["results"][0] if "results" in resp.data else resp.data[0]
        self.assertEqual(row["target_type"], "route")
        self.assertEqual(row["target"]["title"], "El Chorro")
        self.assertEqual(row["report_count"], 1)

    # --- hide / restore -------------------------------------------------------

    def test_hide_removes_from_public_and_logs(self):
        self.client.force_authenticate(self.mod)
        resp = self.client.post(
            "/api/moderation/hide/",
            {"target_type": "route", "target_id": self.route.id, "reason": "bad"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.route.refresh_from_db()
        self.assertTrue(self.route.is_hidden)
        self.assertEqual(self.route.hidden_by, self.mod)
        # Public can no longer see it.
        self.assertEqual(self.client.get(f"/api/routes/{self.route.id}/").status_code, 404)
        # Audited.
        self.assertTrue(
            ModerationAction.objects.filter(
                action="hide", actor=self.mod, object_id=self.route.id
            ).exists()
        )

    def test_hide_actions_linked_reports(self):
        ContentReport.objects.create(
            reporter=self.normal,
            content_type=ContentType.objects.get_for_model(Route),
            object_id=self.route.id,
            reason="spam",
        )
        self.client.force_authenticate(self.mod)
        self.client.post(
            "/api/moderation/hide/",
            {"target_type": "route", "target_id": self.route.id},
            format="json",
        )
        self.assertEqual(
            ContentReport.objects.get(object_id=self.route.id).status,
            ContentReport.Status.ACTIONED,
        )

    def test_restore_reverses_hide(self):
        self.route.hide(by=self.mod, reason="x")
        self.client.force_authenticate(self.mod)
        resp = self.client.post(
            "/api/moderation/restore/",
            {"target_type": "route", "target_id": self.route.id},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.route.refresh_from_db()
        self.assertFalse(self.route.is_hidden)
        self.assertEqual(self.client.get(f"/api/routes/{self.route.id}/").status_code, 200)

    def test_hidden_comment_excluded(self):
        comment = Comment.objects.create(user=self.normal, route=self.route, body="junk")
        self.client.force_authenticate(self.mod)
        self.client.post(
            "/api/moderation/hide/",
            {"target_type": "comment", "target_id": comment.id},
            format="json",
        )
        listed = self.client.get(f"/api/routes/{self.route.id}/comments/")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.data), 0)

    # --- photo removal --------------------------------------------------------

    def test_remove_photo_hides_row_and_deletes_blob(self):
        photo = RoutePhoto.objects.create(route=self.route, user=self.normal, photo=_png())
        name = photo.photo.name
        from apps.storage.models import StoredFile

        self.assertTrue(StoredFile.objects.filter(name=name).exists())
        self.client.force_authenticate(self.mod)
        resp = self.client.post(
            "/api/moderation/photos/remove/",
            {"photo_type": "route_photo", "photo_id": photo.id, "reason": "nsfw"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        photo.refresh_from_db()
        self.assertTrue(photo.is_hidden)
        # Blob is gone → the public media URL would 404.
        self.assertFalse(StoredFile.objects.filter(name=name).exists())

    # --- superuser-only actions ----------------------------------------------

    def test_purge_requires_superuser(self):
        self.client.force_authenticate(self.mod)
        denied = self.client.post(
            "/api/moderation/purge/",
            {"target_type": "route", "target_id": self.route.id},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.admin)
        ok = self.client.post(
            "/api/moderation/purge/",
            {"target_type": "route", "target_id": self.route.id, "reason": "illegal"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)
        self.assertFalse(Route.objects.filter(id=self.route.id).exists())
        self.assertTrue(ModerationAction.objects.filter(action="purge").exists())

    def test_suspend_requires_superuser(self):
        self.client.force_authenticate(self.mod)
        self.assertEqual(
            self.client.post(f"/api/moderation/users/{self.normal.username}/suspend/").status_code,
            403,
        )
        self.client.force_authenticate(self.admin)
        resp = self.client.post(
            f"/api/moderation/users/{self.normal.username}/suspend/",
            {"reason": "repeat offender"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.normal.refresh_from_db()
        self.assertFalse(self.normal.is_active)

    def test_suspend_revokes_existing_session(self):
        # The user has a live session (refresh token) before being suspended.
        self.client.credentials()
        tokens = self.client.post(
            "/api/auth/login/",
            {"username": self.normal.username, "password": "x"},
            format="json",
        ).data
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/moderation/users/{self.normal.username}/suspend/")
        # Their refresh token can no longer mint a new access token.
        self.client.credentials()
        refreshed = self.client.post(
            "/api/auth/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)

    # --- report resolution ----------------------------------------------------

    def test_resolve_report_sets_status_and_logs(self):
        report = ContentReport.objects.create(
            reporter=self.normal,
            content_type=ContentType.objects.get_for_model(Route),
            object_id=self.route.id,
            reason="spam",
        )
        self.client.force_authenticate(self.mod)
        resp = self.client.post(
            f"/api/moderation/reports/{report.id}/resolve/",
            {"status": "dismissed", "note": "looks fine"},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        report.refresh_from_db()
        self.assertEqual(report.status, ContentReport.Status.DISMISSED)
        self.assertTrue(ModerationAction.objects.filter(action="dismiss_report").exists())


class MeFlagsTests(APITestCase):
    def test_me_exposes_can_moderate_for_self_only(self):
        mod = User.objects.create_user(
            username="mod2", email="m2@x.com", password="x", is_moderator=True
        )
        other = User.objects.create_user(username="other", email="ot@x.com", password="x")
        self.client.force_authenticate(mod)
        me = self.client.get("/api/auth/me/")
        self.assertTrue(me.data["can_moderate"])
        self.assertFalse(me.data["is_superuser"])
        # Another user's public profile must NOT leak moderator status.
        prof = self.client.get(f"/api/users/{other.username}/")
        self.assertFalse(prof.data.get("can_moderate", False))


class HiddenContentExclusionTests(APITestCase):
    """A hidden route must not leak through profile, completed, or collection views."""

    def setUp(self):
        self.owner = User.objects.create_user(username="walt", email="w@x.com", password="x")
        self.mod = User.objects.create_user(
            username="mod3", email="m3@x.com", password="x", is_moderator=True
        )
        self.route = _make_route(self.owner, "Hidden Trail")
        self.route.hide(by=self.mod, reason="bad")

    def test_absent_from_profile_routes(self):
        resp = self.client.get(f"/api/users/{self.owner.username}/routes/")
        self.assertEqual(resp.status_code, 200)
        titles = [r["title"] for r in resp.data["results"]]
        self.assertNotIn("Hidden Trail", titles)

    def test_absent_from_completed(self):
        from apps.social.models import Completion

        Completion.objects.create(user=self.owner, route=self.route)
        resp = self.client.get(f"/api/users/{self.owner.username}/completed/")
        self.assertEqual(resp.status_code, 200)
        titles = [r["title"] for r in resp.data["results"]]
        self.assertNotIn("Hidden Trail", titles)

    def test_absent_from_collection(self):
        from apps.social.models import Collection, CollectionItem

        col = Collection.objects.create(owner=self.owner, name="Faves", is_public=True)
        CollectionItem.objects.create(collection=col, route=self.route)
        resp = self.client.get(f"/api/collections/{col.id}/")
        self.assertEqual(resp.status_code, 200)
        titles = [r["title"] for r in resp.data["routes"]]
        self.assertNotIn("Hidden Trail", titles)

    def test_does_not_count_toward_challenge(self):
        from datetime import timedelta

        from django.utils import timezone

        from apps.challenges.models import Challenge
        from apps.challenges.services import qualifying_routes_count

        ch = Challenge.objects.create(
            title="C",
            activity_type="",
            target_count=1,
            start_date=timezone.localdate() - timedelta(days=1),
            end_date=timezone.localdate() + timedelta(days=1),
        )
        self.assertEqual(qualifying_routes_count(ch, self.owner), 0)
