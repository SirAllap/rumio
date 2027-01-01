from datetime import UTC
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.gis.geos import LineString, Point, Polygon
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from PIL import Image
from rest_framework.test import APITestCase

from core import thumbnail
from core.difficulty import (
    EASY,
    HARD,
    MODERATE,
    VERY_HARD,
    calculate_difficulty,
)
from core.gpx import GPXParseError, parse_gpx
from core.times import estimate_minutes

from .models import Route, Waypoint

User = get_user_model()

_TRACK = [(-5.365, 36.760), (-5.352, 36.768), (-5.340, 36.775), (-5.330, 36.770)]


class ThumbnailTests(SimpleTestCase):
    def _png(self, data) -> bool:
        return bool(data) and data[:8] == b"\x89PNG\r\n\x1a\n"

    @override_settings(THUMBNAIL_TILES=False)
    def test_plain_thumbnail(self):
        self.assertTrue(self._png(thumbnail.render_track_thumbnail(_TRACK)))

    def test_empty_track_returns_none(self):
        self.assertIsNone(thumbnail.render_track_thumbnail([]))

    @override_settings(THUMBNAIL_TILES=True)
    def test_tiled_thumbnail_composits_tiles(self):
        tile = Image.new("RGB", (thumbnail.TILE_SIZE, thumbnail.TILE_SIZE), (200, 210, 190))
        with mock.patch.object(thumbnail, "_fetch_tile", return_value=tile) as fetch:
            data = thumbnail.render_track_thumbnail(_TRACK)
        self.assertTrue(self._png(data))
        self.assertTrue(fetch.called)  # tiles were actually requested

    @override_settings(THUMBNAIL_TILES=True)
    def test_tile_failure_falls_back_to_plain(self):
        with mock.patch.object(thumbnail, "_fetch_tile", side_effect=OSError("boom")):
            data = thumbnail.render_track_thumbnail(_TRACK)
        # Still produces a valid PNG rather than raising.
        self.assertTrue(self._png(data))

    @override_settings(THUMBNAIL_TILES=False)
    def test_detects_plain_vs_map_thumbnail(self):
        self.assertTrue(thumbnail.is_plain_thumbnail(thumbnail.render_track_thumbnail(_TRACK)))
        tile = Image.new("RGB", (thumbnail.TILE_SIZE, thumbnail.TILE_SIZE), (200, 180, 150))
        with override_settings(THUMBNAIL_TILES=True), mock.patch.object(
            thumbnail, "_fetch_tile", return_value=tile
        ):
            tiled = thumbnail.render_track_thumbnail(_TRACK)
        self.assertFalse(thumbnail.is_plain_thumbnail(tiled))

# Small GPX track near Seville with elevation and timestamps.
SAMPLE_GPX = """<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="rumio-test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Test</name><trkseg>
    <trkpt lat="37.31" lon="-5.89"><ele>50</ele><time>2024-01-01T08:00:00Z</time></trkpt>
    <trkpt lat="37.32" lon="-5.88"><ele>120</ele><time>2024-01-01T08:20:00Z</time></trkpt>
    <trkpt lat="37.33" lon="-5.87"><ele>90</ele><time>2024-01-01T08:40:00Z</time></trkpt>
    <trkpt lat="37.34" lon="-5.86"><ele>260</ele><time>2024-01-01T09:10:00Z</time></trkpt>
  </trkseg></trk>
</gpx>
"""


def gpx_upload(name="test.gpx"):
    return SimpleUploadedFile(name, SAMPLE_GPX.encode(), content_type="application/gpx+xml")


def png_upload(name="img.png"):
    from io import BytesIO

    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", (8, 8), (10, 20, 30)).save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class GPXParserTests(TestCase):
    def test_parse_metrics_and_geometry(self):
        parsed = parse_gpx(SAMPLE_GPX)
        self.assertGreater(parsed.distance_km, 0)
        # Climbs: 50->120 (+70) and 90->260 (+170) = 240m of positive gain.
        self.assertAlmostEqual(parsed.elevation_gain_m, 240, delta=1)
        # Duration from timestamps: 70 minutes.
        self.assertEqual(parsed.duration_min, 70)
        self.assertEqual(parsed.path.srid, 4326)
        # start_point stored as (lng, lat).
        self.assertAlmostEqual(parsed.start_point.x, -5.89, places=2)
        self.assertAlmostEqual(parsed.start_point.y, 37.31, places=2)
        self.assertIsNotNone(parsed.bbox)
        # Elevation profile: one [cumulative_km, elevation_m] entry per point.
        self.assertEqual(len(parsed.elevation_profile), 4)
        self.assertEqual(parsed.elevation_profile[0][0], 0.0)
        self.assertEqual(parsed.elevation_profile[0][1], 50.0)
        # Cumulative distance is non-decreasing.
        dists = [p[0] for p in parsed.elevation_profile]
        self.assertEqual(dists, sorted(dists))

    def test_rejects_doctype_and_entities(self):
        malicious = (
            '<?xml version="1.0"?>\n'
            '<!DOCTYPE gpx [<!ENTITY lol "lol">]>\n'
            "<gpx><trk><trkseg>"
            '<trkpt lat="1" lon="2"></trkpt>'
            '<trkpt lat="3" lon="4"></trkpt>'
            "</trkseg></trk></gpx>"
        )
        with self.assertRaises(GPXParseError):
            parse_gpx(malicious)

    def test_too_few_points_raises(self):
        bad = SAMPLE_GPX.split("<trkpt")[0] + "</trkseg></trk></gpx>"
        with self.assertRaises(GPXParseError):
            parse_gpx(bad)

    def test_no_timestamps_estimates_duration(self):
        no_time = SAMPLE_GPX.replace(
            '<time>2024-01-01T08:00:00Z</time>', ""
        ).replace('<time>2024-01-01T08:20:00Z</time>', "").replace(
            '<time>2024-01-01T08:40:00Z</time>', ""
        ).replace('<time>2024-01-01T09:10:00Z</time>', "")
        parsed = parse_gpx(no_time)
        self.assertFalse(parsed.timed)
        # The climb counts, and so do the stops.
        self.assertEqual(parsed.duration_min, estimate_minutes(parsed.distance_km, 240))

    def test_estimate_is_close_to_the_official_sheets(self):
        # Garganta de Barrida: 4 h on its sheet, 4 h 56 recorded with stops.
        self.assertEqual(estimate_minutes(10.3, 367), 268)
        self.assertLess(estimate_minutes(40, 300, "cycling"), 4 * 60)


class DifficultyTests(TestCase):
    def test_easy(self):
        self.assertEqual(calculate_difficulty(100, 10), EASY)

    def test_moderate(self):
        self.assertEqual(calculate_difficulty(400, 5), MODERATE)

    def test_hard(self):
        self.assertEqual(calculate_difficulty(800, 6), HARD)

    def test_very_hard(self):
        self.assertEqual(calculate_difficulty(1500, 8), VERY_HARD)

    def test_steep_short_route_not_easy(self):
        # Low D+ but very steep (25%) should be classified by slope.
        self.assertEqual(calculate_difficulty(150, 0.6), VERY_HARD)


class RouteAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="david", email="d@x.com", password="testpass123"
        )

    def authenticate(self):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": "david", "password": "testpass123"},
            format="json",
        )
        token = resp.data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_register_and_login(self):
        resp = self.client.post(
            "/api/auth/register/",
            {
                "username": "newbie",
                "email": "n@x.com",
                "password": "supersecret1",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        login = self.client.post(
            "/api/auth/login/",
            {"username": "newbie", "password": "supersecret1"},
            format="json",
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("access", login.data)

    def test_create_route_from_gpx(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Sierra route",
                "activity_type": "hiking",
                "gpx_file": gpx_upload(),
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertGreater(resp.data["distance_km"], 0)
        self.assertAlmostEqual(resp.data["elevation_gain_m"], 240, delta=1)
        self.assertEqual(resp.data["difficulty"], MODERATE)
        self.assertIn("path", resp.data)
        self.assertEqual(resp.data["path"]["type"], "LineString")
        self.assertTrue(len(resp.data["elevation_profile"]) >= 2)
        # A track thumbnail is auto-generated when none is uploaded.
        self.assertTrue(resp.data["thumbnail"])

    def test_create_route_from_drawn_path(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Drawn route",
                "activity_type": "cycling",
                "path": [
                    [-5.89, 37.31],
                    [-5.87, 37.33],
                    [-5.85, 37.35],
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertGreater(resp.data["distance_km"], 0)
        self.assertEqual(resp.data["elevation_gain_m"], 0)
        self.assertEqual(resp.data["path"]["type"], "LineString")
        self.assertTrue(resp.data["thumbnail"])

    def test_gpx_waypoints_become_route_waypoints(self):
        self.authenticate()
        gpx = SAMPLE_GPX.replace(
            "<trk>",
            '<wpt lat="37.315" lon="-5.885"><name>Fuente</name><desc>Agua potable</desc></wpt>'
            '<wpt lat="37.335" lon="-5.865"><name>Mirador</name></wpt><trk>',
        )
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "With POIs",
                "activity_type": "hiking",
                "gpx_file": SimpleUploadedFile("p.gpx", gpx.encode(), content_type="application/gpx+xml"),
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        names = sorted(Waypoint.objects.filter(route_id=resp.data["id"]).values_list("name", flat=True))
        self.assertEqual(names, ["Fuente", "Mirador"])
        fuente = Waypoint.objects.get(route_id=resp.data["id"], name="Fuente")
        self.assertEqual(fuente.description, "Agua potable")

    def test_oversized_gpx_rejected(self):
        from django.test import override_settings

        self.authenticate()
        with override_settings(MAX_GPX_UPLOAD_BYTES=10):
            resp = self.client.post(
                "/api/routes/",
                {"title": "Big", "activity_type": "hiking", "gpx_file": gpx_upload()},
                format="multipart",
            )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("gpx_file", resp.data)

    def test_invalid_drawn_coordinates_rejected(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Bad coords",
                "activity_type": "hiking",
                "path": [[200.0, 0.0], [0.0, 0.0]],  # lng out of range
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("path", resp.data)

    def test_too_short_drawn_route_rejected(self):
        # Two points ~12 m apart fall under the 100 m minimum.
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Blip",
                "activity_type": "hiking",
                "path": [[-5.8900, 37.3100], [-5.8901, 37.3101]],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("path", resp.data)

    def test_create_requires_gpx_or_path(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/", {"title": "Empty", "activity_type": "hiking"}, format="json"
        )
        self.assertEqual(resp.status_code, 400)

    def test_bbox_spatial_search(self):
        self.authenticate()
        self.client.post(
            "/api/routes/",
            {"title": "In Seville", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        # Box around Seville should match.
        inside = self.client.get("/api/routes/?bbox=-5.9,37.3,-5.8,37.4")
        self.assertEqual(inside.data["count"], 1)
        # Box elsewhere (Madrid) should not.
        outside = self.client.get("/api/routes/?bbox=-3.8,40.3,-3.6,40.5")
        self.assertEqual(outside.data["count"], 0)

    def test_near_spatial_search(self):
        self.authenticate()
        self.client.post(
            "/api/routes/",
            {"title": "Near Seville", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        near = self.client.get("/api/routes/?near=-5.87,37.33&radius_km=50")
        self.assertEqual(near.data["count"], 1)
        far = self.client.get("/api/routes/?near=-3.70,40.41&radius_km=10")
        self.assertEqual(far.data["count"], 0)

    def test_near_ordering_puts_the_closest_trailhead_first(self):
        self.authenticate()
        far = gpx_upload().read().decode().replace("37.3", "37.6")
        self.client.post(
            "/api/routes/",
            {"title": "Further", "activity_type": "hiking", "gpx_file": SimpleUploadedFile("f.gpx", far.encode(), content_type="application/gpx+xml")},
            format="multipart",
        )
        self.client.post(
            "/api/routes/",
            {"title": "Closer", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        resp = self.client.get("/api/routes/?near=-5.85,37.33&radius_km=100&ordering=near")
        self.assertEqual([r["title"] for r in resp.data["results"]], ["Closer", "Further"])

    def test_like_and_comment(self):
        self.authenticate()
        create = self.client.post(
            "/api/routes/",
            {"title": "Likeable", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        route_id = create.data["id"]

        like = self.client.post(f"/api/routes/{route_id}/like/")
        self.assertEqual(like.status_code, 201)

        comment = self.client.post(
            f"/api/routes/{route_id}/comments/", {"body": "Nice route!"}, format="json"
        )
        self.assertEqual(comment.status_code, 201)

        detail = self.client.get(f"/api/routes/{route_id}/")
        self.assertEqual(detail.data["likes_count"], 1)
        self.assertEqual(detail.data["comments_count"], 1)
        self.assertTrue(detail.data["is_liked"])

    def _create_route(self, title="R"):
        return self.client.post(
            "/api/routes/",
            {"title": title, "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        ).data["id"]

    def test_photo_upload_restricted_to_owner_or_completer(self):
        self.authenticate()
        rid = self._create_route("Owned")
        # Owner can always add.
        owner_add = self.client.post(
            f"/api/routes/{rid}/photos/", {"photo": png_upload()}, format="multipart"
        )
        self.assertEqual(owner_add.status_code, 201, owner_add.data)

        # A different user who hasn't completed the route is refused.
        User.objects.create_user(
            username="stranger", email="s@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "stranger", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        denied = self.client.post(
            f"/api/routes/{rid}/photos/", {"photo": png_upload()}, format="multipart"
        )
        self.assertEqual(denied.status_code, 403)

        # Once they've logged a completion, they can add.
        from apps.social.models import Completion

        Completion.objects.create(
            user=User.objects.get(username="stranger"), route=Route.objects.get(id=rid)
        )
        allowed = self.client.post(
            f"/api/routes/{rid}/photos/", {"photo": png_upload()}, format="multipart"
        )
        self.assertEqual(allowed.status_code, 201, allowed.data)

    def test_popular_orders_by_likes(self):
        self.authenticate()
        quiet = self._create_route("Quiet")
        loved = self._create_route("Loved")
        # A second user likes the "loved" route.
        User.objects.create_user(
            username="fan", email="f@x.com", password="testpass123"
        )
        fan = self.client.post(
            "/api/auth/login/",
            {"username": "fan", "password": "testpass123"},
            format="json",
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {fan}")
        self.client.post(f"/api/routes/{loved}/like/")

        resp = self.client.get("/api/routes/popular/")
        self.assertEqual(resp.status_code, 200)
        ids = [r["id"] for r in resp.data]
        self.assertIn(loved, ids)
        self.assertIn(quiet, ids)
        self.assertLess(ids.index(loved), ids.index(quiet))  # loved ranks first

    def test_nearby_returns_other_routes_near_the_start(self):
        self.authenticate()
        a = self._create_route("Anchor")
        b = self._create_route("Neighbour")  # same sample GPX → same start area
        resp = self.client.get(f"/api/routes/{a}/nearby/")
        self.assertEqual(resp.status_code, 200)
        ids = [r["id"] for r in resp.data]
        self.assertIn(b, ids)
        self.assertNotIn(a, ids)  # never includes itself

    def test_photo_url_is_absolute_and_consistent(self):
        # The photos action and the nested route-detail photos must both
        # return absolute URLs (the action used to omit serializer context).
        self.authenticate()
        rid = self._create_route("Withphoto")
        add = self.client.post(
            f"/api/routes/{rid}/photos/", {"photo": png_upload()}, format="multipart"
        )
        self.assertEqual(add.status_code, 201, add.data)
        self.assertTrue(
            add.data["photo"].startswith("http"),
            f"photos action returned a relative URL: {add.data['photo']}",
        )
        listed = self.client.get(f"/api/routes/{rid}/photos/")
        self.assertTrue(listed.data[0]["photo"].startswith("http"))
        detail = self.client.get(f"/api/routes/{rid}/")
        self.assertEqual(detail.data["photos"][0]["photo"], listed.data[0]["photo"])

    def test_add_and_list_waypoint_owner_only(self):
        self.authenticate()
        rid = self._create_route()
        resp = self.client.post(
            f"/api/routes/{rid}/waypoints/",
            {
                "name": "Summit",
                "description": "Top",
                "point": {"type": "Point", "coordinates": [-5.85, 37.35]},
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        # A non-owner cannot add a waypoint.
        User.objects.create_user(username="bob", email="b@x.com", password="testpass123")
        login = self.client.post(
            "/api/auth/login/", {"username": "bob", "password": "testpass123"}, format="json"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        resp = self.client.post(
            f"/api/routes/{rid}/waypoints/",
            {"name": "X", "point": {"type": "Point", "coordinates": [0, 0]}},
            format="json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_search_matches_description(self):
        self.authenticate()
        self.client.post(
            "/api/routes/",
            {
                "title": "Morning loop",
                "description": "Passes a hidden waterfall in the gorge.",
                "activity_type": "hiking",
                "gpx_file": gpx_upload(),
            },
            format="multipart",
        )
        # Word only present in the description.
        resp = self.client.get("/api/routes/?search=waterfall")
        self.assertEqual(resp.data["count"], 1)

    def test_region_is_derived_from_the_start_point(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {"title": "Near Sevilla", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        # SAMPLE_GPX starts at 37.31, -5.89 (Sevilla province).
        self.assertEqual(resp.data["region"], "andalucia")
        # The region is never client-editable.
        patched = self.client.patch(
            f"/api/routes/{resp.data['id']}/", {"region": "galicia"}, format="json"
        )
        self.assertEqual(patched.data["region"], "andalucia")

    def test_search_by_region_name_ignores_accents(self):
        self.authenticate()
        self.client.post(
            "/api/routes/",
            {"title": "Quiet trail", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        # The title and description never mention the region.
        for query in ("Andalucía", "andalucia", "ANDALUCIA"):
            resp = self.client.get("/api/routes/", {"search": query})
            self.assertEqual(resp.data["count"], 1, query)
        self.assertEqual(self.client.get("/api/routes/?search=Madrid").data["count"], 0)

    def test_province_search_and_filter(self):
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {"title": "Quiet trail", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        # SAMPLE_GPX starts at 37.31, -5.89 (Sevilla province).
        self.assertEqual(resp.data["province"], "sevilla")
        for query in ("Sevilla", "sevilla", "Seville"):
            self.assertEqual(
                self.client.get("/api/routes/", {"search": query}).data["count"], 1, query
            )
        self.assertEqual(self.client.get("/api/routes/?search=Málaga").data["count"], 0)
        self.assertEqual(self.client.get("/api/routes/?province=sevilla").data["count"], 1)
        self.assertEqual(self.client.get("/api/routes/?province=cadiz").data["count"], 0)

    def test_condition_report_post_and_latest(self):
        self.authenticate()
        rid = self._create_route("Conditions")
        post = self.client.post(
            f"/api/routes/{rid}/conditions/",
            {"status": "muddy", "note": "Boggy after the rain."},
            format="json",
        )
        self.assertEqual(post.status_code, 201, post.data)
        self.assertEqual(post.data["status_label"], "Muddy")
        listed = self.client.get(f"/api/routes/{rid}/conditions/")
        self.assertEqual(len(listed.data), 1)
        detail = self.client.get(f"/api/routes/{rid}/").data
        self.assertEqual(detail["latest_condition"]["status"], "muddy")
        # Invalid status rejected.
        bad = self.client.post(
            f"/api/routes/{rid}/conditions/", {"status": "nope"}, format="json"
        )
        self.assertEqual(bad.status_code, 400)

    def test_condition_retap_updates_instead_of_duplicating(self):
        self.authenticate()
        rid = self._create_route("Retap")
        url = f"/api/routes/{rid}/conditions/"
        first = self.client.post(url, {"status": "muddy"}, format="json")
        again = self.client.post(url, {"status": "muddy"}, format="json")
        changed = self.client.post(url, {"status": "good"}, format="json")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(changed.data["id"], first.data["id"])
        listed = self.client.get(url).data
        self.assertEqual([c["status"] for c in listed], ["good"])

    def test_condition_delete_own_only(self):
        self.authenticate()
        rid = self._create_route("Delete cond")
        cid = self.client.post(
            f"/api/routes/{rid}/conditions/", {"status": "wet"}, format="json"
        ).data["id"]
        other = User.objects.create_user(
            username="someone", email="someone@example.com", password="x-Long-pass-1"
        )
        self.client.force_authenticate(other)
        self.assertEqual(
            self.client.delete(f"/api/routes/{rid}/conditions/{cid}/").status_code, 403
        )
        self.client.force_authenticate(None)
        self.authenticate()
        self.assertEqual(
            self.client.delete(f"/api/routes/{rid}/conditions/{cid}/").status_code, 204
        )
        self.assertEqual(self.client.get(f"/api/routes/{rid}/conditions/").data, [])

    def test_tags_create_validate_and_filter(self):
        self.authenticate()
        # Valid tags accepted on create.
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Tagged",
                "activity_type": "hiking",
                "gpx_file": gpx_upload(),
                "tags": ["dog_friendly", "waterfall"],
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertCountEqual(resp.data["tags"], ["dog_friendly", "waterfall"])
        rid = resp.data["id"]
        # Filter by tag.
        f = self.client.get("/api/routes/?tags=dog_friendly").data
        self.assertIn(rid, [r["id"] for r in f["results"]])
        # Unknown tag rejected.
        bad = self.client.post(
            "/api/routes/",
            {"title": "Bad", "activity_type": "hiking", "gpx_file": gpx_upload(),
             "tags": ["not_a_tag"]},
            format="multipart",
        )
        self.assertEqual(bad.status_code, 400)

    def test_route_type_classified_and_filterable(self):
        from core.geo import classify_route_type

        # Pure geometry classification.
        out_back = [
            (0, 0), (0, 0.01), (0, 0.02), (0, 0.03), (0, 0.02), (0, 0.01), (0, 0)
        ]  # straight out and retrace back
        self.assertEqual(classify_route_type(out_back), "out_and_back")
        loop = [(0, 0), (0.01, 0), (0.01, 0.01), (0, 0.01), (0, 0)]  # square circuit
        self.assertEqual(classify_route_type(loop), "loop")
        line = [(0, 0), (0.05, 0.05), (0.1, 0.1)]  # linear
        self.assertEqual(classify_route_type(line), "point_to_point")
        # Down one river bank and back up the other (~45 m apart) is a loop;
        # the same with a few metres of GPS wobble is an out-and-back.
        bank = [(-6.21, 37.65 - i * 0.0003) for i in range(110)]
        other_bank = [(lng + 0.0005, lat) for lng, lat in reversed(bank)]
        self.assertEqual(classify_route_type(bank + other_bank), "loop")
        wobble = [(lng + 0.00005, lat) for lng, lat in reversed(bank)]
        self.assertEqual(classify_route_type(bank + wobble), "out_and_back")

        # End-to-end: a drawn point-to-point route is classified and filterable.
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Linear",
                "activity_type": "hiking",
                "path": [[-5.9, 37.3], [-5.8, 37.4], [-5.7, 37.5]],
            },
            format="json",
        )
        self.assertEqual(resp.data["route_type"], "point_to_point")
        filtered = self.client.get("/api/routes/?route_type=point_to_point").data
        self.assertGreaterEqual(filtered["count"], 1)

    def test_following_filter(self):
        from apps.social.models import Follow

        self.authenticate()
        mine = self._create_route("Mine")
        # A route authored by someone else.
        other = User.objects.create_user(
            username="other", email="o@x.com", password="testpass123"
        )
        theirs = Route.objects.get(pk=self._create_route("Theirs"))
        Route.objects.filter(pk=theirs.pk).update(user=other)

        # Not following yet → following=1 yields neither route.
        none = self.client.get("/api/routes/?following=1").data
        self.assertEqual(none["count"], 0)

        # After following `other`, their route shows; mine still doesn't.
        Follow.objects.create(follower=self.user, following=other)
        followed = self.client.get("/api/routes/?following=1").data
        ids = [r["id"] for r in followed["results"]]
        self.assertIn(theirs.pk, ids)
        self.assertNotIn(mine, ids)

    def test_month_filter(self):
        from datetime import datetime

        self.authenticate()
        june = Route.objects.get(pk=self._create_route("June"))
        august = Route.objects.get(pk=self._create_route("August"))
        Route.objects.filter(pk=june.pk).update(
            created_at=datetime(2025, 6, 15, tzinfo=UTC)
        )
        Route.objects.filter(pk=august.pk).update(
            created_at=datetime(2025, 8, 15, tzinfo=UTC)
        )
        # Single month.
        only_june = self.client.get("/api/routes/?month=6").data
        ids = [r["id"] for r in only_june["results"]]
        self.assertIn(june.pk, ids)
        self.assertNotIn(august.pk, ids)
        # Comma list matches either; bad tokens are ignored.
        both = self.client.get("/api/routes/?month=6,8,99,foo").data
        ids = [r["id"] for r in both["results"]]
        self.assertIn(june.pk, ids)
        self.assertIn(august.pk, ids)

    def test_review_create_update_and_aggregate(self):
        self.authenticate()
        rid = self._create_route("Reviewed")
        # First review (create).
        r1 = self.client.post(
            f"/api/routes/{rid}/reviews/",
            {"rating": 4, "body": "Solid."},
            format="json",
        )
        self.assertEqual(r1.status_code, 201, r1.data)
        # Posting again updates the same review (no duplicate).
        r2 = self.client.post(
            f"/api/routes/{rid}/reviews/", {"rating": 5}, format="json"
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(self.client.get(f"/api/routes/{rid}/reviews/").data.__len__(), 1)
        detail = self.client.get(f"/api/routes/{rid}/").data
        self.assertEqual(detail["rating_avg"], 5.0)
        self.assertEqual(detail["my_rating"], 5)
        self.assertEqual(detail["reviews_count"], 1)

    def test_review_rating_out_of_range_rejected(self):
        self.authenticate()
        rid = self._create_route("Badrating")
        resp = self.client.post(
            f"/api/routes/{rid}/reviews/", {"rating": 6}, format="json"
        )
        self.assertEqual(resp.status_code, 400)

    def test_ordering_and_min_rating_filter(self):
        self.authenticate()
        low = self._create_route("Lowrated")
        high = self._create_route("Highrated")
        self.client.post(f"/api/routes/{low}/reviews/", {"rating": 2}, format="json")
        self.client.post(f"/api/routes/{high}/reviews/", {"rating": 5}, format="json")
        # Sort by rating: highest first.
        ordered = self.client.get("/api/routes/?ordering=rating").data["results"]
        self.assertEqual(ordered[0]["id"], high)
        # min_rating filter excludes the low-rated route.
        filtered = self.client.get("/api/routes/?min_rating=4").data["results"]
        ids = [r["id"] for r in filtered]
        self.assertIn(high, ids)
        self.assertNotIn(low, ids)

    def test_media_is_served_in_production_mode(self):
        # The Django test runner forces DEBUG=False, so this exercises the
        # production path: with local storage, uploaded media must still be
        # served (otherwise every thumbnail/photo 404s in production).
        self.authenticate()
        rid = self._create_route("Imaged")
        route = Route.objects.get(pk=rid)
        self.assertTrue(route.thumbnail)
        resp = self.client.get(f"/media/{route.thumbnail.name}")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "image/png")

    def test_gpx_download_from_stored_file(self):
        self.authenticate()
        rid = self._create_route("Downloadable")
        resp = self.client.get(f"/api/routes/{rid}/gpx/")
        self.assertEqual(resp.status_code, 200)
        body = b"".join(resp.streaming_content)
        self.assertIn(b"<gpx", body)

    def test_kml_download(self):
        self.authenticate()
        rid = self._create_route("Exportable")
        resp = self.client.get(f"/api/routes/{rid}/kml/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            resp["Content-Type"], "application/vnd.google-earth.kml+xml"
        )
        self.assertIn(".kml", resp["Content-Disposition"])
        body = resp.content
        self.assertIn(b"<kml", body)
        self.assertIn(b"<LineString", body)
        self.assertIn(b"<coordinates>", body)

    def test_gpx_download_regenerates_when_file_missing(self):
        # Ephemeral storage can lose the upload; the download must fall back to
        # regenerating GPX from the stored geometry.
        self.authenticate()
        rid = self._create_route("Lostfile")
        route = Route.objects.get(pk=rid)
        route.gpx_file.delete(save=True)  # simulate the file vanishing
        resp = self.client.get(f"/api/routes/{rid}/gpx/")
        self.assertEqual(resp.status_code, 200)
        body = resp.content
        self.assertIn(b"<gpx", body)
        self.assertIn(b"<trkpt", body)

    def test_gpx_download_for_drawn_route(self):
        # Drawn routes never had a gpx_file; it should still be exportable.
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Drawn",
                "activity_type": "cycling",
                "path": [[-5.89, 37.31], [-5.87, 37.33], [-5.85, 37.35]],
            },
            format="json",
        )
        rid = resp.data["id"]
        dl = self.client.get(f"/api/routes/{rid}/gpx/")
        self.assertEqual(dl.status_code, 200)
        self.assertIn(b"<trkpt", dl.content)

    def test_is_public_defaults_true_on_multipart(self):
        # Regression: DRF BooleanField defaults to False on multipart when the
        # field is omitted; DefaultTrueBooleanField must keep it True.
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {"title": "Defaults", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        self.assertTrue(resp.data["is_public"])

    def test_private_route_hidden_from_others(self):
        # Owner creates a private route.
        self.authenticate()
        resp = self.client.post(
            "/api/routes/",
            {
                "title": "Secret trail",
                "activity_type": "hiking",
                "gpx_file": gpx_upload(),
                "is_public": "false",
            },
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        rid = resp.data["id"]
        self.assertFalse(resp.data["is_public"])

        # Owner still sees it in the list and detail.
        self.assertEqual(self.client.get("/api/routes/").data["count"], 1)
        self.assertEqual(self.client.get(f"/api/routes/{rid}/").status_code, 200)

        # An anonymous client sees neither the listing nor the detail.
        self.client.credentials()  # drop auth
        self.assertEqual(self.client.get("/api/routes/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/routes/{rid}/").status_code, 404)

        # A different authenticated user also can't see it.
        User.objects.create_user(
            username="snooper", email="s@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "snooper", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        self.assertEqual(self.client.get("/api/routes/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/routes/{rid}/").status_code, 404)

    def test_distance_range_filter(self):
        self.authenticate()
        rid = self._create_route("Rangey")  # ~ a few km from SAMPLE_GPX
        # A max_distance below the route's distance excludes it; a high one includes it.
        low = self.client.get("/api/routes/?max_distance=0.001")
        self.assertEqual(low.data["count"], 0)
        high = self.client.get("/api/routes/?max_distance=1000&min_distance=0")
        self.assertEqual(high.data["count"], 1)
        self.assertEqual(high.data["results"][0]["id"], rid)

    def test_activity_filter_accepts_several_types(self):
        self.authenticate()
        for title, kind in (("Hike", "hiking"), ("Walk", "walking"), ("Ride", "cycling")):
            resp = self.client.post(
                "/api/routes/",
                {"title": title, "activity_type": kind, "gpx_file": gpx_upload()},
                format="multipart",
            )
            self.assertEqual(resp.status_code, 201, resp.data)
        self.assertEqual(self.client.get("/api/routes/?activity_type=hiking").data["count"], 1)
        both = self.client.get("/api/routes/?activity_type=hiking,walking")
        self.assertEqual({r["title"] for r in both.data["results"]}, {"Hike", "Walk"})

    def test_save_and_list_saved(self):
        self.authenticate()
        rid = self._create_route("Saveme")
        save = self.client.post(f"/api/routes/{rid}/save/")
        self.assertEqual(save.status_code, 201)
        detail = self.client.get(f"/api/routes/{rid}/")
        self.assertTrue(detail.data["is_saved"])
        saved = self.client.get("/api/routes/saved/")
        self.assertEqual(saved.data["count"], 1)
        # Unsave
        self.client.delete(f"/api/routes/{rid}/save/")
        self.assertEqual(self.client.get("/api/routes/saved/").data["count"], 0)

    def test_saved_excludes_now_private_routes(self):
        # owner (david) creates a public route
        self.authenticate()
        rid = self._create_route("Public then private")
        # bob saves it
        User.objects.create_user(username="bob", email="b@x.com", password="testpass123")
        login = self.client.post(
            "/api/auth/login/", {"username": "bob", "password": "testpass123"}, format="json"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        self.client.post(f"/api/routes/{rid}/save/")
        self.assertEqual(self.client.get("/api/routes/saved/").data["count"], 1)
        # owner makes it private
        Route.objects.filter(id=rid).update(is_public=False)
        # bob no longer sees it in saved
        self.assertEqual(self.client.get("/api/routes/saved/").data["count"], 0)

    def test_heatmap_returns_points(self):
        from django.core.cache import cache

        cache.clear()
        self.authenticate()
        self._create_route("H")
        self.client.credentials()  # anonymous — heatmap is public
        resp = self.client.get("/api/routes/heatmap/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data), 1)
        # [lat, lng, weight] — grid-snapped to 3 decimals
        self.assertAlmostEqual(resp.data[0][0], 37.31, places=2)
        self.assertEqual(resp.data[0][2], 1)

    def test_feed_shows_followed_users_routes(self):
        # creator (david) has a route
        self.authenticate()
        self._create_route("Davids route")
        # bob follows david → feed shows david's route
        User.objects.create_user(username="bob", email="b@x.com", password="testpass123")
        login = self.client.post(
            "/api/auth/login/", {"username": "bob", "password": "testpass123"}, format="json"
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        empty = self.client.get("/api/routes/feed/")
        self.assertEqual(empty.data["count"], 0)
        self.client.post("/api/users/david/follow/")
        feed = self.client.get("/api/routes/feed/")
        self.assertEqual(feed.data["count"], 1)

    def test_non_owner_cannot_delete(self):
        self.authenticate()
        create = self.client.post(
            "/api/routes/",
            {"title": "Mine", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        route_id = create.data["id"]

        User.objects.create_user(
            username="intruder", email="i@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "intruder", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        resp = self.client.delete(f"/api/routes/{route_id}/")
        self.assertEqual(resp.status_code, 403)


class SeedDemoCommandTests(TestCase):
    def test_seed_is_idempotent_and_populates(self):
        call_command("seed_demo")
        User = get_user_model()
        demo = User.objects.get(username="rumio_demo")
        first_count = Route.objects.filter(user=demo).count()
        self.assertEqual(first_count, 6)
        # Every seeded route has computed metrics and a thumbnail.
        for r in Route.objects.filter(user=demo):
            self.assertGreater(r.distance_km, 0)
            self.assertTrue(r.is_public)
            self.assertTrue(r.thumbnail)
        # A spread of difficulties (not all the same).
        self.assertGreater(
            len({r.difficulty for r in Route.objects.filter(user=demo)}), 1
        )
        # Re-running does not duplicate.
        call_command("seed_demo")
        self.assertEqual(Route.objects.filter(user=demo).count(), first_count)


def _relation(name="Test Trail", route="hiking", osm_id=42, extra_tags=None):
    """A two-way Overpass ``out geom`` relation whose ways connect end-to-end."""
    tags = {"type": "route", "route": route, "name": name}
    if extra_tags:
        tags.update(extra_tags)
    return {
        "type": "relation",
        "id": osm_id,
        "tags": tags,
        "members": [
            {
                "type": "way",
                "geometry": [
                    {"lat": 37.000, "lon": -3.000},
                    {"lat": 37.010, "lon": -3.000},
                ],
            },
            # Out of order and reversed — exercises the stitcher.
            {
                "type": "way",
                "geometry": [
                    {"lat": 37.020, "lon": -3.000},
                    {"lat": 37.010, "lon": -3.000},
                ],
            },
        ],
    }


def _overpass_relation(name="Test Trail", route="hiking", extra_tags=None):
    return {"elements": [_relation(name=name, route=route, extra_tags=extra_tags)]}


class OSMParsingTests(SimpleTestCase):
    def test_build_overpass_query_converts_bbox_order(self):
        from core import osm

        # Rumio bbox is (west, south, east, north); Overpass wants (s, w, n, e).
        query = osm.build_overpass_query((-3.0, 37.0, -2.0, 38.0))
        self.assertIn("(37.0,-3.0,38.0,-2.0)", query)
        self.assertIn('"route"~"^(', query)
        # Phase 1 must be metadata-only (no geometry) to stay memory-cheap.
        self.assertIn("out tags;", query)
        self.assertNotIn("out geom;", query)

    def test_geom_query_targets_selected_ids(self):
        from core import osm

        query = osm.build_overpass_geom_query([42, 7])
        self.assertIn("relation(id:42,7);", query)
        self.assertIn("out geom;", query)

    def test_relations_meta_parses_without_geometry(self):
        from core import osm

        # An `out tags` response carries tags but no members/geometry.
        data = {
            "elements": [
                {  # OSM route=bicycle maps to Rumio activity "cycling"
                    "type": "relation",
                    "id": 99,
                    "tags": {"type": "route", "route": "bicycle", "name": "Ride"},
                },
                {  # skipped: unknown route value
                    "type": "relation",
                    "id": 100,
                    "tags": {"type": "route", "route": "ferry", "name": "Boat"},
                },
            ]
        }
        metas = osm.relations_meta_from_overpass(data)
        self.assertEqual(len(metas), 1)
        self.assertEqual(metas[0].osm_id, 99)
        self.assertEqual(metas[0].activity_type, "cycling")

    def test_relations_stitches_ways_in_order(self):
        from core import osm

        routes = osm.relations_from_overpass(_overpass_relation())
        self.assertEqual(len(routes), 1)
        route = routes[0]
        self.assertEqual(route.activity_type, "hiking")
        # Three unique points after stitching the reversed second way.
        self.assertEqual(
            route.coords,
            [(-3.0, 37.0), (-3.0, 37.01), (-3.0, 37.02)],
        )

    def test_unnamed_or_unknown_routes_are_skipped(self):
        from core import osm

        self.assertEqual(osm.relations_from_overpass(_overpass_relation(name="")), [])
        self.assertEqual(
            osm.relations_from_overpass(_overpass_relation(route="ferry")), []
        )

    def test_mtb_route_gets_mountain_tag(self):
        from core import osm

        routes = osm.relations_from_overpass(_overpass_relation(route="mtb"))
        self.assertEqual(routes[0].activity_type, "mountain_biking")
        self.assertIn("mountain", routes[0].tags)

    def test_rich_tags_and_description_extracted(self):
        from core import osm

        routes = osm.relations_from_overpass(
            _overpass_relation(
                extra_tags={
                    "surface": "asphalt",
                    "wheelchair": "yes",
                    "dog": "leashed",
                    "description": "A lovely riverside loop.",
                }
            )
        )
        route = routes[0]
        self.assertEqual(route.description, "A lovely riverside loop.")
        self.assertIn("paved", route.tags)
        self.assertIn("wheelchair", route.tags)
        self.assertIn("dog_friendly", route.tags)

    def test_interleave_balances_activities(self):
        from core import osm

        routes = [
            osm.OSMRoute(osm_id=i, name=f"H{i}", activity_type="hiking")
            for i in range(5)
        ] + [
            osm.OSMRoute(osm_id=i, name=f"C{i}", activity_type="cycling")
            for i in range(5)
        ]
        picked = osm.interleave_by_activity(routes, limit=4)
        kinds = [r.activity_type for r in picked]
        # A 4-route launch set should not be all one activity.
        self.assertEqual(kinds.count("hiking"), 2)
        self.assertEqual(kinds.count("cycling"), 2)


class _FakeResp:
    def __init__(self, data):
        self._data = data

    def read(self):
        return self._data

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _http_429(url):
    import email.message
    import urllib.error

    return urllib.error.HTTPError(url, 429, "Too Many", email.message.Message(), None)


class OverpassFetchTests(SimpleTestCase):
    def test_retries_on_429_then_succeeds(self):
        from core import osm

        calls = []

        def fake_urlopen(req, timeout=None):
            calls.append(req.full_url)
            if len(calls) == 1:
                raise _http_429(req.full_url)
            return _FakeResp(b'{"elements": []}')

        with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
            data = osm.fetch_overpass(
                "q", endpoint="https://x/api", sleep=lambda s: None
            )
        self.assertEqual(data, {"elements": []})
        self.assertEqual(len(calls), 2)

    def test_falls_through_to_next_mirror(self):
        from core import osm

        def fake_urlopen(req, timeout=None):
            if req.full_url == osm.OVERPASS_ENDPOINTS[0]:
                raise _http_429(req.full_url)
            return _FakeResp(b'{"elements": [1]}')

        with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
            data = osm.fetch_overpass("q", max_attempts=2, sleep=lambda s: None)
        self.assertEqual(data, {"elements": [1]})

    def test_raises_after_all_endpoints_exhausted(self):
        from core import osm

        def fake_urlopen(req, timeout=None):
            raise _http_429(req.full_url)

        with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
            with self.assertRaises(osm.OSMError):
                osm.fetch_overpass("q", max_attempts=1, sleep=lambda s: None)


def _climb(gain=360.0):
    from core.terrain import Climb

    return Climb(gain, 0.0, [[0.0, 820.0], [1.0, 820.0 + gain]], [820.0, 1010.0, 820.0 + gain])


class ImportOSMCommandTests(TestCase):
    def _run(self, **kwargs):
        from core import osm, terrain

        with mock.patch.object(
            osm, "fetch_overpass", return_value=_overpass_relation()
        ), mock.patch.object(terrain, "climb", return_value=_climb()):
            call_command("import_osm_routes", region="andalucia", **kwargs)

    def test_imports_real_route_with_computed_metrics(self):
        self._run()
        owner = get_user_model().objects.get(username="openstreetmap")
        routes = Route.objects.filter(user=owner)
        self.assertEqual(routes.count(), 1)
        route = routes.first()
        self.assertEqual(route.title, "Test Trail")
        self.assertEqual(route.activity_type, "hiking")
        self.assertGreater(route.distance_km, 0)
        self.assertGreater(route.elevation_gain_m, 0)  # elevation enrichment ran
        self.assertTrue(route.is_public)
        self.assertTrue(route.thumbnail)
        self.assertIn("OpenStreetMap", route.description)  # ODbL attribution

    def test_import_is_idempotent(self):
        self._run()
        self._run()
        owner = get_user_model().objects.get(username="openstreetmap")
        self.assertEqual(Route.objects.filter(user=owner).count(), 1)

    def test_dry_run_writes_nothing(self):
        self._run(dry_run=True)
        self.assertFalse(
            get_user_model().objects.filter(username="openstreetmap").exists()
        )
        self.assertEqual(Route.objects.count(), 0)

    def test_no_elevation_flag_skips_lookup(self):
        from core import osm, terrain

        with mock.patch.object(
            osm, "fetch_overpass", return_value=_overpass_relation()
        ), mock.patch.object(terrain, "climb") as elev:
            call_command("import_osm_routes", region="andalucia", no_elevation=True)
        elev.assert_not_called()
        route = Route.objects.get(title="Test Trail")
        self.assertEqual(route.elevation_gain_m, 0)

    def test_imports_without_climb_when_the_terrain_fails(self):
        from core import osm, terrain

        with mock.patch.object(
            osm, "fetch_overpass", return_value=_overpass_relation()
        ), mock.patch.object(terrain, "climb", side_effect=terrain.TerrainError("down")):
            call_command("import_osm_routes", region="andalucia")
        self.assertEqual(Route.objects.get(title="Test Trail").elevation_profile, [])

    def test_skip_if_populated_avoids_network(self):
        from core import osm

        self._run()  # first import creates one route
        with mock.patch.object(osm, "fetch_overpass") as overpass:
            call_command(
                "import_osm_routes", region="andalucia", skip_if_populated=1
            )
        # Already populated → never touches the network on a cold start.
        overpass.assert_not_called()


    def test_failed_geometry_batch_does_not_abort_the_import(self):
        from core import osm

        with mock.patch.object(
            osm,
            "fetch_overpass",
            side_effect=[_overpass_relation(), osm.OSMError("timeout")],
        ):
            call_command("import_osm_routes", region="andalucia", no_elevation=True)
        self.assertEqual(Route.objects.count(), 0)

    def test_resumes_and_only_tops_up_to_the_limit(self):
        from core import osm

        self._run()  # one route imported
        with mock.patch.object(osm, "fetch_overpass", return_value=_overpass_relation()) as op:
            call_command("import_osm_routes", region="andalucia", limit=5, no_elevation=True)
        # The only relation is already imported: metadata is read, no geometry fetch.
        self.assertEqual(op.call_count, 1)
        self.assertEqual(Route.objects.count(), 1)


    def test_add_imports_new_routes_regardless_of_the_total(self):
        from core import osm

        self._run()  # one route already
        with mock.patch.object(osm, "fetch_overpass", return_value=_overpass_relation()) as op:
            call_command("import_osm_routes", region="cadiz", add=5, limit=1, no_elevation=True)
        # The only relation is already imported, so nothing new — but the run
        # wasn't skipped just because the total (1) reached --limit.
        self.assertEqual(op.call_count, 1)


class FeaturedRoutesTests(APITestCase):
    def test_import_marks_featured_and_api_lists_them_in_order(self):
        import json
        import tempfile

        from core import osm

        entries = [{"name": "Test", "match": "Test Trail", "bbox": [-6, 36, -5, 37], "blurb": "Imprescindible.", "min_km": 0}]
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump(entries, f)
        with mock.patch.object(osm, "fetch_overpass", return_value=_overpass_relation()):
            call_command("import_featured_routes", file=f.name, no_elevation=True)
        route = Route.objects.get(title="Test Trail")
        self.assertEqual(route.featured_rank, 1)
        self.assertEqual(route.featured_blurb, "Imprescindible.")

        resp = self.client.get("/api/routes/?featured=1")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual([r["id"] for r in resp.data["results"]], [route.id])
        self.assertEqual(resp.data["results"][0]["featured_blurb"], "Imprescindible.")


class BackfillElevationCommandTests(TestCase):
    def _seed_flat_route(self):
        from core import osm

        with mock.patch.object(
            osm, "fetch_overpass", return_value=_overpass_relation()
        ):
            call_command("import_osm_routes", region="andalucia", no_elevation=True)
        return Route.objects.get(title="Test Trail")

    def _backfill(self, climb, **kwargs):
        from core import terrain

        with mock.patch.object(terrain, "climb", **climb) as read:
            call_command("backfill_elevation", stdout=StringIO(), **kwargs)
        return read

    def test_fills_climb_time_and_difficulty(self):
        route = self._seed_flat_route()
        before = route.duration_min
        self._backfill({"return_value": _climb(700)})
        route.refresh_from_db()
        self.assertEqual(route.elevation_gain_m, 700)
        self.assertTrue(route.elevation_profile)
        self.assertGreater(route.duration_min, before)
        self.assertNotEqual(route.difficulty, "easy")
        # Nothing left to do.
        self._backfill({"return_value": _climb()}).assert_not_called()

    def test_imported_redoes_old_figures_but_not_peoples(self):
        route = self._seed_flat_route()
        Route.objects.filter(pk=route.pk).update(elevation_gain_m=1630, elevation_profile=[[0, 1]])
        mine = Route.objects.get(pk=route.pk)
        mine.pk, mine.user = None, User.objects.create_user(username="me", email="me@example.com", password="x-Long-pass-1")
        mine.save()
        self._backfill({"return_value": _climb(713)}, imported=True)
        route.refresh_from_db()
        mine.refresh_from_db()
        self.assertEqual((route.elevation_gain_m, mine.elevation_gain_m), (713, 1630))

    def test_turns_round_a_track_that_ends_where_its_guide_starts(self):
        from core import terrain

        route = self._seed_flat_route()
        before = list(route.path.coords)
        lng, lat = before[-1][:2]
        route.guide = {"start": {"text": "Arriba", "lat": lat, "lng": lng}, "one_way": True}
        route.save()
        # Climbs 300 m the usual way and 900 the other.
        found = terrain.Climb(300.0, 900.0, [[0, 900], [1, 300]], [])
        self._backfill({"return_value": found})
        route.refresh_from_db()
        self.assertEqual(list(route.path.coords), before[::-1])
        self.assertEqual(route.start_point.coords, (lng, lat))
        self.assertEqual(route.elevation_gain_m, 300)
        # Done: a second run leaves it that way round.
        self._backfill({"return_value": found}, imported=True)
        route.refresh_from_db()
        self.assertEqual(list(route.path.coords), before[::-1])

    def test_import_drawn_downhill_counts_the_climb(self):
        from core import terrain

        route = self._seed_flat_route()
        self._backfill({"return_value": terrain.Climb(1.0, 1317.0, [[0, 2900], [8, 1580]], [])})
        route.refresh_from_db()
        self.assertEqual(route.elevation_gain_m, 1317)

    def test_keeps_a_time_that_is_not_our_guess(self):
        route = self._seed_flat_route()
        Route.objects.filter(pk=route.pk).update(duration_min=999)
        self._backfill({"return_value": _climb()})
        route.refresh_from_db()
        self.assertEqual(route.duration_min, 999)

    def test_failures_leave_the_route_as_it_was(self):
        from core import terrain

        route = self._seed_flat_route()
        self._backfill({"side_effect": terrain.TerrainError("down")})
        route.refresh_from_db()
        self.assertEqual(route.elevation_profile, [])


class LinkDuplicatesTests(APITestCase):
    ZIG = [(-5.50 + i * 0.002, 36.70 + (i % 2) * 0.001) for i in range(20)]

    def setUp(self):
        self.osm = User.objects.create_user(username="openstreetmap", email="o@example.com", password="x-Long-pass-1")
        self.me = User.objects.create_user(username="me", email="m@example.com", password="x-Long-pass-1")

    def _route(self, user, title, coords=None, **kw):
        path = LineString(coords or self.ZIG, srid=4326)
        box = Polygon.from_bbox(path.extent)
        box.srid = 4326
        kw = {"activity_type": "hiking", "distance_km": 4.0, **kw}
        return Route.objects.create(user=user, title=title, path=path, start_point=Point(path.coords[0], srid=4326), bbox=box, **kw)

    def _run(self, **kw):
        call_command("link_duplicates", stdout=StringIO(), **{"apply": True, **kw})

    def _listed(self, query=""):
        return {r["id"] for r in self.client.get(f"/api/routes/{query}").data["results"]}

    def test_import_gives_way_to_a_persons_route(self):
        mine = self._route(self.me, "Molinos")
        copy = self._route(self.osm, "Ruta de los Molinos", [(x + 0.0001, y) for x, y in self.ZIG], distance_km=4.1)
        self._run(apply=False)
        self.assertEqual(self._listed(), {mine.id, copy.id})
        self._run()
        self.assertEqual(self._listed(), {mine.id})
        # Still opens, and isn't suggested next to the other one.
        self.assertEqual(self.client.get(f"/api/routes/{copy.id}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/routes/{mine.id}/nearby/").data, [])
        self.assertEqual(self.client.get(f"/api/routes/{copy.id}/nearby/").data, [])

    def test_persons_route_only_gives_way_to_a_guide(self):
        official = self._route(self.osm, "Majaceite")
        mine = self._route(self.me, "Mi Majaceite", list(reversed(self.ZIG)))
        other = self._route(self.me, "Otra vez")
        official.guide = {"summary": "Junto al río"}
        official.save()
        self._run()
        self.assertEqual(self._listed(), {official.id})
        self.assertEqual(self.client.get(f"/api/routes/{mine.id}/").data["guide"]["summary"], "Junto al río")
        # Their own page still has them.
        own = {r["id"] for r in self.client.get("/api/users/me/routes/").data["results"]}
        self.assertEqual(own, {mine.id, other.id})
        # The kept one disappears: the copies come back.
        Route.objects.filter(pk=official.pk).update(is_public=False)
        self.assertEqual(self._listed(), {mine.id, other.id})

    def test_different_walks_stay(self):
        self._route(self.osm, "Ida")
        self._route(self.osm, "Ida y vuelta", distance_km=8.0)
        self._route(self.osm, "En bici", activity_type="cycling")
        self._route(self.osm, "Mitad por otro lado", self.ZIG[:10] + [(x, y + 0.004) for x, y in self.ZIG[10:]])
        self._run()
        self.assertEqual(len(self._listed()), 4)


class RegenerateThumbnailsTests(TestCase):
    def _route(self, png):
        user = User.objects.create_user(username="thumbs", email="t@example.com", password="x-Long-pass-1")
        track = LineString(*_TRACK, srid=4326)
        route = Route.objects.create(
            user=user,
            title="Plain",
            path=track,
            start_point=Point(_TRACK[0], srid=4326),
            bbox=track.envelope,
            gpx_file=SimpleUploadedFile("plain.gpx", b"<gpx/>"),
        )
        route.thumbnail.save("route-plain.png", SimpleUploadedFile("p.png", png), save=True)
        return route

    @override_settings(THUMBNAIL_TILES=True)
    def test_redraws_plain_thumbnails_over_map_tiles(self):
        with override_settings(THUMBNAIL_TILES=False):
            plain = thumbnail.render_track_thumbnail(_TRACK)
        route = self._route(plain)
        tile = Image.new("RGB", (thumbnail.TILE_SIZE, thumbnail.TILE_SIZE), (200, 180, 150))
        with mock.patch.object(thumbnail, "_fetch_tile", return_value=tile):
            call_command("regenerate_thumbnails", limit=0, pause=0)
        route.refresh_from_db()
        with route.thumbnail.open("rb") as fh:
            self.assertFalse(thumbnail.is_plain_thumbnail(fh.read()))
        # Already has a map now → a second pass leaves it alone.
        with mock.patch.object(thumbnail, "_fetch_tile") as fetch:
            call_command("regenerate_thumbnails", limit=0, pause=0)
        fetch.assert_not_called()


class SendToPhoneTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="david", email="d@x.com", password="testpass123"
        )
        login = self.client.post(
            "/api/auth/login/",
            {"username": "david", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        created = self.client.post(
            "/api/routes/",
            {"title": "Sierra route", "activity_type": "hiking", "gpx_file": gpx_upload()},
            format="multipart",
        )
        self.route_id = created.data["id"]

    def test_409_when_no_device_linked(self):
        resp = self.client.post(f"/api/routes/{self.route_id}/send_to_phone/")
        self.assertEqual(resp.status_code, 409)

    def test_sends_to_linked_device(self):
        self.user.device_tokens.create(token="ExponentPushToken[abc]", platform="ios")
        with mock.patch(
            "apps.routes.views.send_push",
            return_value={"accepted": 1, "invalid": []},
        ) as send:
            resp = self.client.post(f"/api/routes/{self.route_id}/send_to_phone/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["sent"], 1)
        # The route id is delivered in the push payload for deep-linking.
        _, kwargs = send.call_args
        self.assertEqual(kwargs["data"]["route_id"], self.route_id)

    def test_prunes_dead_tokens_and_502s_when_none_delivered(self):
        self.user.device_tokens.create(token="ExponentPushToken[dead]", platform="ios")
        with mock.patch(
            "apps.routes.views.send_push",
            return_value={"accepted": 0, "invalid": ["ExponentPushToken[dead]"]},
        ):
            resp = self.client.post(f"/api/routes/{self.route_id}/send_to_phone/")
        self.assertEqual(resp.status_code, 502)
        self.assertEqual(self.user.device_tokens.count(), 0)

    def test_requires_auth(self):
        self.client.credentials()
        resp = self.client.post(f"/api/routes/{self.route_id}/send_to_phone/")
        self.assertEqual(resp.status_code, 401)


class PruneTestRoutesTests(TestCase):
    """`prune_test_routes` keeps only routes owned by the openstreetmap account."""

    def _make_route(self, user, title):
        track = LineString(*_TRACK, srid=4326)
        return Route.objects.create(
            user=user,
            title=title,
            path=track,
            start_point=Point(_TRACK[0], srid=4326),
            bbox=track.envelope,
            gpx_file=SimpleUploadedFile(f"{title}.gpx", b"<gpx/>"),
        )

    def setUp(self):
        self.osm = User.objects.create_user(username="openstreetmap", email="osm@x.com", password="x")
        self.tester = User.objects.create_user(username="tester", email="t@x.com", password="x")
        self._make_route(self.osm, "Real OSM trail")
        self._make_route(self.tester, "Junk test route 1")
        self._make_route(self.tester, "Junk test route 2")

    def test_dry_run_deletes_nothing(self):
        call_command("prune_test_routes")  # no --yes
        self.assertEqual(Route.objects.count(), 3)

    def test_prune_keeps_only_osm(self):
        call_command("prune_test_routes", yes=True)
        remaining = list(Route.objects.values_list("title", flat=True))
        self.assertEqual(remaining, ["Real OSM trail"])

    def test_keep_user_spares_extra_owner(self):
        call_command("prune_test_routes", yes=True, keep_users=["tester"])
        self.assertEqual(Route.objects.count(), 3)


class GuidesAndVariantsTests(APITestCase):
    """Hand-written guides, out-and-back/loop variants and "lo que tarda la gente"."""

    def _route(self, title, **kw):
        track = LineString(*_TRACK, srid=4326)
        return Route.objects.create(
            user=self.user,
            title=title,
            path=track,
            start_point=Point(_TRACK[0], srid=4326),
            bbox=track.envelope,
            gpx_file=SimpleUploadedFile(f"{title}.gpx", b"<gpx/>"),
            **kw,
        )

    def setUp(self):
        self.user = User.objects.create_user(username="walker", email="w@x.com", password="x")
        self.main = self._route("Salto – ida y vuelta", route_type="out_and_back", guide={"summary": "Cascada"})
        self.loop = self._route("Salto – circular", route_type="loop", variant_of=self.main, variant_label="Circular")

    def test_list_shows_only_the_main_route(self):
        ids = [r["id"] for r in self.client.get("/api/routes/").data["results"]]
        self.assertIn(self.main.id, ids)
        self.assertNotIn(self.loop.id, ids)

    def test_profile_popular_and_nearby_show_only_the_main_route(self):
        ids = [r["id"] for r in self.client.get("/api/users/walker/routes/").data["results"]]
        self.assertEqual(ids, [self.main.id])
        popular = [r["id"] for r in self.client.get("/api/routes/popular/").data]
        self.assertNotIn(self.loop.id, popular)
        near = [r["id"] for r in self.client.get(f"/api/routes/{self.loop.id}/nearby/").data]
        self.assertNotIn(self.main.id, near)
        self.assertNotIn(self.loop.id, near)

    def test_detail_lists_variants_main_first_and_shares_the_guide(self):
        data = self.client.get(f"/api/routes/{self.loop.id}/").data
        self.assertEqual([v["id"] for v in data["variants"]], [self.main.id, self.loop.id])
        self.assertTrue(data["variants"][0]["popular"])
        self.assertFalse(data["variants"][1]["popular"])
        self.assertEqual(data["variants"][1]["label"], "Circular")
        self.assertEqual(data["guide"]["summary"], "Cascada")

    def test_hidden_variant_and_lone_route_have_no_toggle(self):
        Route.objects.filter(pk=self.loop.pk).update(is_hidden=True)
        self.assertEqual(self.client.get(f"/api/routes/{self.main.id}/").data["variants"], [])

    def test_crowd_median_and_months(self):
        from datetime import date

        from apps.social.models import Completion

        for minutes, day in [(180, date(2026, 3, 1)), (200, date(2026, 3, 8)), (None, date(2026, 11, 2)), (240, date(2026, 4, 4))]:
            Completion.objects.create(user=self.user, route=self.main, duration_min=minutes, completed_on=day)
        crowd = self.client.get(f"/api/routes/{self.main.id}/").data["crowd"]
        self.assertEqual(crowd["count"], 4)
        self.assertEqual(crowd["timed"], 3)
        self.assertEqual(crowd["median_min"], 200)
        self.assertEqual(crowd["months"][2], 2)
        self.assertEqual(crowd["months"][10], 1)

    def test_completion_takes_a_plausible_duration(self):
        self.client.force_authenticate(self.user)
        ok = self.client.post(f"/api/routes/{self.main.id}/complete/", {"duration_min": 195}, format="json")
        self.assertEqual(ok.status_code, 201)
        self.assertEqual(ok.data["duration_min"], 195)
        bad = self.client.post(f"/api/routes/{self.main.id}/complete/", {"duration_min": 2}, format="json")
        self.assertEqual(bad.status_code, 400)

    def test_load_route_guides_checks_titles_and_links_variants(self):
        import json
        import tempfile

        other = self._route("Otra ruta")
        data = {
            "shared": {"g": {"summary": "Compartida"}},
            "routes": [
                {"id": self.main.id, "expect": "salto", "guide": "g", "variant_label": "Ida y vuelta", "duration_min": 150},
                {"id": other.id, "expect": "Caminito", "guide": {"summary": "No"}},
                {"id": 999999, "expect": "x", "guide": {}},
            ],
        }
        Route.objects.filter(pk=self.loop.pk).update(variant_of=None)
        data["routes"].append({"id": self.loop.id, "expect": "Salto", "variant_of": self.main.id, "variant_label": "Circular"})
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json.dump(data, f)

        call_command("load_route_guides", file=f.name)  # dry run
        self.main.refresh_from_db()
        self.assertEqual(self.main.duration_min, 0)

        call_command("load_route_guides", file=f.name, apply=True)
        self.main.refresh_from_db()
        self.loop.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.main.guide, {"summary": "Compartida"})
        self.assertEqual(self.main.duration_min, 150)
        self.assertEqual(self.main.variant_label, "Ida y vuelta")
        self.assertEqual(self.loop.variant_of_id, self.main.id)
        self.assertEqual(other.guide, {})  # title didn't match: skipped

    def test_shipped_guides_file_is_valid(self):
        import json

        from apps.routes.management.commands.load_route_guides import DEFAULT_FILE

        data = json.loads(DEFAULT_FILE.read_text(encoding="utf-8"))
        for e in data["routes"]:
            guide = e.get("guide")
            if isinstance(guide, str):
                self.assertIn(guide, data["shared"])
                guide = data["shared"][guide]
            if e.get("variant_of"):
                self.assertEqual(guide, {})
                continue
            for key in ("summary", "start", "stages", "warnings", "facts", "photos", "sources"):
                self.assertIn(key, guide, f"{e['id']} misses {key}")
            self.assertTrue(all(1 <= m <= 12 for m in guide["facts"]["best_months"]))
