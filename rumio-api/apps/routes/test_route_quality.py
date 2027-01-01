"""Stitching OSM relations into whole routes, and hiding the fragments."""
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase

from core import osm, terrain
from core.gpx import build_gpx_track, parse_gpx

from .models import Route


def way(*lat_lons):
    return [(lon, lat) for lat, lon in lat_lons]


class StitchTests(SimpleTestCase):
    def test_joins_ways_that_stop_a_few_metres_short(self):
        # Second way starts ~11 m after the first ends (no shared node).
        ways = [way((37.0, -3.0), (37.01, -3.0)), way((37.0101, -3.0), (37.02, -3.0))]
        tracks = osm.stitch_components(ways)
        self.assertEqual(len(tracks), 1)
        self.assertAlmostEqual(osm.track_length_km(tracks[0]), 2.2, delta=0.05)

    def test_takes_the_longest_piece_not_the_first_way(self):
        # The first member is a lone 100 m link; the real route is elsewhere.
        ways = [
            way((37.5, -3.0), (37.5009, -3.0)),
            way((37.0, -3.0), (37.02, -3.0)),
            way((37.02, -3.0), (37.04, -3.0)),
        ]
        track = osm._stitch_ways(ways)
        self.assertAlmostEqual(osm.track_length_km(track), 4.4, delta=0.05)

    def test_coverage_is_low_when_the_middle_is_missing(self):
        # Two pieces 5 km apart: we can only show one of them.
        ways = [way((37.0, -3.0), (37.01, -3.0)), way((37.06, -3.0), (37.07, -3.0))]
        track = osm._stitch_ways(ways)
        self.assertLess(osm.stitch_coverage(ways, track), osm.MIN_COVERAGE)

    def test_parallel_carriageways_still_cover_the_route(self):
        ways = [
            way((37.0, -3.0), (37.03, -3.0)),
            way((37.0, -3.0001), (37.03, -3.0001)),  # the other direction, 9 m away
        ]
        track = osm._stitch_ways(ways)
        self.assertGreater(osm.stitch_coverage(ways, track), 0.95)

    def test_quality_rules(self):
        self.assertIn("too short", osm.quality_problem("hiking", 0.075))
        self.assertIn("too short", osm.quality_problem("cycling", 1.8))
        self.assertIsNone(osm.quality_problem("cycling", 12))
        self.assertIsNone(osm.quality_problem("hiking", 3.9))
        self.assertIn("incomplete", osm.quality_problem("hiking", 6, coverage=0.4))
        self.assertIn("multi-day", osm.quality_problem("hiking", 324))
        self.assertIsNone(osm.quality_problem("cycling", 120))


def relation(osm_id, name, *ways_, route="hiking"):
    return {
        "type": "relation",
        "id": osm_id,
        "tags": {"type": "route", "route": route, "name": name},
        "members": [
            {"type": "way", "geometry": [{"lon": lon, "lat": lat} for lon, lat in w]} for w in ways_
        ],
    }


LONG = way((37.0, -3.0), (37.02, -3.0), (37.04, -3.0))  # ~4.4 km
SHORT = way((37.0, -3.0), (37.0007, -3.0))  # ~78 m


class ImportSkipsFragmentsTests(TestCase):
    def test_short_relation_is_not_imported(self):
        data = {"elements": [relation(1, "La Barqueta", SHORT), relation(2, "Real", LONG)]}
        with mock.patch.object(osm, "fetch_overpass", return_value=data), mock.patch.object(
            terrain, "climb", side_effect=terrain.TerrainError("off")
        ):
            call_command("import_osm_routes", region="andalucia", no_elevation=True, stdout=StringIO())
        self.assertEqual(list(Route.objects.values_list("title", flat=True)), ["Real"])


class CleanOSMRoutesTests(TestCase):
    def setUp(self):
        self.osm_user = get_user_model().objects.create_user(username="openstreetmap", email="o@x.es")
        self.demo = get_user_model().objects.create_user(username="rumio_demo", email="d@x.es")
        self.me = get_user_model().objects.create_user(username="walker", email="w@x.es")

    def make(self, user, title, coords, osm_id=None, featured=None, activity="hiking"):
        gpx = build_gpx_track(title, coords)
        parsed = parse_gpx(gpx)
        return Route.objects.create(
            user=user,
            title=title,
            activity_type=activity,
            distance_km=parsed.distance_km,
            path=parsed.path,
            start_point=parsed.start_point,
            bbox=parsed.bbox,
            featured_rank=featured,
            is_public=True,
            gpx_file=SimpleUploadedFile(f"osm-{osm_id}.gpx" if osm_id else "mine.gpx", gpx.encode()),
        )

    def run_cmd(self, data, **kw):
        out = StringIO()
        with mock.patch.object(osm, "fetch_overpass", return_value=data), mock.patch.object(
            terrain, "climb", side_effect=terrain.TerrainError("off")
        ):
            call_command("clean_osm_routes", no_elevation=True, pause=0, stdout=out, **kw)
        return out.getvalue()

    def test_hides_fragments_and_rebuilds_badly_stitched_routes(self):
        frag = self.make(self.osm_user, "La Barqueta", SHORT, osm_id=1)
        # Stored as just its first piece; OSM has the whole 4.4 km.
        piece = self.make(self.osm_user, "Vía verde", way((37.0, -3.0), (37.02, -3.0)), osm_id=2)
        broken = self.make(self.osm_user, "Rota", LONG, osm_id=3)
        star = self.make(self.osm_user, "Destacada", SHORT, osm_id=4, featured=1)
        mine = self.make(self.me, "Mía", SHORT)
        demo = self.make(self.demo, "Demo ride", LONG)
        data = {
            "elements": [
                relation(1, "La Barqueta", SHORT),
                relation(2, "Vía verde", way((37.0, -3.0), (37.02, -3.0)), way((37.02, -3.0), (37.04, -3.0))),
                relation(3, "Rota", way((37.0, -3.0), (37.01, -3.0)), way((37.06, -3.0), (37.07, -3.0))),
                relation(4, "Destacada", SHORT),
            ]
        }
        out = self.run_cmd(data, apply=True, hide_demo=True)
        for r in (frag, piece, broken, star, mine, demo):
            r.refresh_from_db()
        self.assertFalse(frag.is_public)
        self.assertFalse(broken.is_public)
        self.assertTrue(star.is_public)  # featured: reported, never hidden
        self.assertTrue(mine.is_public)  # people's routes are not touched
        self.assertFalse(demo.is_public)
        self.assertTrue(piece.is_public)
        self.assertAlmostEqual(piece.distance_km, 4.4, delta=0.1)
        self.assertEqual(piece.title, "Vía verde")
        self.assertIsNone(piece.dog_checked_at)
        self.assertIn("Route clean-up", out)

    def test_dry_run_changes_nothing(self):
        frag = self.make(self.osm_user, "La Barqueta", SHORT, osm_id=1)
        out = self.run_cmd({"elements": [relation(1, "La Barqueta", SHORT)]})
        frag.refresh_from_db()
        self.assertTrue(frag.is_public)
        self.assertIn("DRY RUN", out)
