"""Dogs: OSM facts per route (core/dogs.py), Explore filters, walkers' reports."""

import importlib
from datetime import date, timedelta
from io import StringIO
from unittest import mock

from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.gis.geos import LineString, Point
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.social.models import DogReport
from core import dogs, osm
from core.gpx import parse_gpx

from .models import Route, Waypoint

User = get_user_model()

# ~3 km west→east at 37°N (lng, lat).
TRACK = [(-5.40, 37.0), (-5.39, 37.0), (-5.38, 37.0), (-5.37, 37.0)]


def _node(lng, lat, **tags):
    return {"type": "node", "lat": lat, "lon": lng, "tags": tags}


def _way(points, **tags):
    return {"type": "way", "geometry": [{"lat": la, "lon": ln} for ln, la in points], "tags": tags}


class DogSummaryTests(SimpleTestCase):
    def test_water_shade_grid_and_flags(self):
        data = {
            "elements": [
                _node(-5.3905, 37.0003, amenity="drinking_water"),
                _node(-5.375, 37.0, barrier="cattle_grid"),
                _way([(-5.40, 37.0002), (-5.385, 37.0002)], waterway="stream"),
                {"type": "way", "tags": {"natural": "wood", "leaf_type": "needleleaved"}},
                {"type": "area", "tags": {"name": "Parque Natural Sierra de Grazalema", "boundary": "protected_area"}},
            ]
        }
        s = dogs.summarize(data, TRACK, date(2026, 7, 1))
        self.assertEqual(s["water_km"], [0.8])
        self.assertGreaterEqual(s["river_km"], 1.0)
        self.assertTrue(s["shade"] and s["pine"])
        self.assertEqual(s["carry"], 1)
        self.assertTrue(s["pasture"])  # a cattle grid means livestock
        self.assertFalse(s["banned"])
        self.assertEqual(s["area"], "Parque Natural Sierra de Grazalema")
        self.assertIsNone(s["longest_dry_km"])
        f = dogs.flags(s)
        self.assertEqual(f, {"dog_water": True, "dog_shade": True, "dog_blockers": 1, "dog_banned": False})

    def test_long_dry_stretch_is_not_water(self):
        long_track = [(-5.40 + i * 0.01, 37.0) for i in range(6)]  # ~4.4 km
        data = {"elements": [_node(-5.40, 37.0001, natural="spring")]}
        s = dogs.summarize(data, long_track, date(2026, 7, 1))
        self.assertGreaterEqual(s["longest_dry_km"], 4.0)
        self.assertFalse(dogs.flags(s)["dog_water"])

    def test_donana_ban_starts_6_nov_2026(self):
        data = {"elements": [{"type": "area", "tags": {"name": "Espacio Natural de Doñana"}}]}
        self.assertFalse(dogs.summarize(data, TRACK, date(2026, 11, 5))["banned"])
        self.assertTrue(dogs.summarize(data, TRACK, date(2026, 11, 6))["banned"])

    def test_far_things_ignored(self):
        data = {"elements": [_node(-5.38, 37.01, amenity="drinking_water"), _node(-5.38, 37.002, barrier="stile")]}
        s = dogs.summarize(data, TRACK, date(2026, 7, 1))
        self.assertEqual(s["water_km"], [])
        self.assertEqual(s["carry"], 0)

    def test_path_inside_a_big_wood_gives_shade(self):
        # Only an "area" (from is_in along the track): the wood's outline is far away.
        data = {"elements": [{"type": "area", "tags": {"landuse": "forest", "leaf_type": "needleleaved", "name": "Pinsapar"}}]}
        s = dogs.summarize(data, TRACK, date(2026, 7, 1))
        self.assertTrue(s["shade"])
        self.assertTrue(s["pine"])
        self.assertIsNone(s.get("area"))
        self.assertFalse(s["banned"])

    def test_query_asks_inside_what_along_the_track(self):
        long_track = [(-5.4 + i * 0.002, 37.0) for i in range(60)]
        q = dogs.overpass_query(long_track)
        self.assertEqual(q.count("is_in("), 1 + dogs.INSIDE_SAMPLES)
        self.assertIn("area.f[", q)
        short = dogs.overpass_query(TRACK)
        self.assertGreaterEqual(short.count("is_in("), 2)

    def test_query_has_one_around_set_per_type(self):
        q = dogs.overpass_query(TRACK)
        self.assertEqual(q.count("around:"), 3)
        self.assertIn("cattle_grid", q)
        self.assertIn("is_in(37.00000,-5.40000)", q)


def _route(user, title="Ruta", **kw):
    line = LineString(*TRACK, srid=4326)
    return Route.objects.create(
        user=user,
        title=title,
        path=line,
        start_point=Point(TRACK[0], srid=4326),
        bbox=line.envelope,
        gpx_file=SimpleUploadedFile("r.gpx", b"<gpx/>"),
        **kw,
    )


INFO = {
    "water_km": [1.2],
    "river_km": 0.0,
    "longest_dry_km": None,
    "shade": True,
    "pine": False,
    "pasture": False,
    "carry": 0,
    "cliffs": 0,
    "roads": 0,
    "banned": False,
    "dog_no": False,
    "area": None,
}


class DogAPITests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="david", email="d@x.com", password="x-Long-pass-1")
        self.other = User.objects.create_user(username="ana", email="a@x.com", password="x-Long-pass-1")

    def _ids(self, query):
        resp = self.client.get(f"/api/routes/?{query}")
        self.assertEqual(resp.status_code, 200)
        rows = resp.data["results"] if isinstance(resp.data, dict) else resp.data
        return {r["id"] for r in rows}, rows

    def test_filters_and_card_field(self):
        now = timezone.now()
        wet = _route(self.user, "Agua", dog_checked_at=now, dog_water=True, dog_shade=True, dog_blockers=0, dog_banned=False, dog_info={"pine": True})
        grid = _route(self.user, "Paso", dog_checked_at=now, dog_water=False, dog_shade=False, dog_blockers=2, dog_banned=False)
        banned = _route(self.user, "Doñana", dog_checked_at=now, dog_water=True, dog_shade=False, dog_blockers=0, dog_banned=True)
        unknown = _route(self.user, "Sin mirar")

        self.assertEqual(self._ids("dogs_water=1")[0], {wet.id, banned.id})
        self.assertEqual(self._ids("dogs_shade=1")[0], {wet.id})
        self.assertEqual(self._ids("dogs_no_blockers=1")[0], {wet.id, banned.id})
        self.assertEqual(self._ids("dogs_allowed=1")[0], {wet.id, grid.id, unknown.id})
        pinar = _route(self.user, "Pinar del Rey", dog_checked_at=now, dog_water=True, dog_shade=True, dog_blockers=0, dog_banned=False)
        self.assertEqual(self._ids("dogs_no_pine=1")[0], {grid.id, banned.id, unknown.id})
        DogReport.objects.create(user=self.other, route=grid, kind="poison")
        DogReport.objects.create(user=self.other, route=unknown, kind="water_ok")
        self.assertEqual(self._ids("dogs_no_alerts=1")[0], {wet.id, banned.id, unknown.id, pinar.id})
        ids, rows = self._ids("")
        by = {r["id"]: r for r in rows}
        self.assertIsNone(by[unknown.id]["dogs"])
        self.assertEqual(by[wet.id]["dogs"]["water"], True)
        self.assertTrue(by[wet.id]["dogs"]["pine"])

    def test_route_detail_carries_dog_details(self):
        now = timezone.now()
        info = {"water_km": [0.8, 2.1], "river_km": 3.2, "longest_dry_km": 1.4, "pasture": True, "carry": 1, "area": "Parque Natural Sierra de Grazalema"}
        checked = _route(self.user, "Río", dog_checked_at=now, dog_water=True, dog_shade=True, dog_blockers=1, dog_banned=False, dog_info=info)
        unknown = _route(self.user, "Sin mirar")

        dogs_ = self.client.get(f"/api/routes/{checked.id}/").data["dogs"]
        self.assertEqual(dogs_["water_km"], [0.8, 2.1])
        self.assertEqual(dogs_["river_km"], 3.2)
        self.assertTrue(dogs_["pasture"] and dogs_["water"] and dogs_["shade"])
        self.assertEqual(dogs_["carry"], 1)
        self.assertEqual(dogs_["cliffs"], 0)
        self.assertEqual(dogs_["area"], "Parque Natural Sierra de Grazalema")
        self.assertIsNone(self.client.get(f"/api/routes/{unknown.id}/").data["dogs"])

    def test_app_uploads_dog_info(self):
        route = _route(self.user)
        url = f"/api/routes/{route.id}/dog-info/"
        self.assertEqual(self.client.post(url, INFO, format="json").status_code, 401)
        self.client.force_authenticate(self.other)
        bad = self.client.post(url, {**INFO, "carry": -1}, format="json")
        self.assertEqual(bad.status_code, 400)
        resp = self.client.post(url, INFO, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["stored"])
        route.refresh_from_db()
        self.assertTrue(route.dog_water and route.dog_shade)
        self.assertEqual(route.dog_blockers, 0)
        self.assertEqual(route.dog_info["source"], "app")
        # A fresh result isn't overwritten.
        again = self.client.post(url, {**INFO, "carry": 3}, format="json")
        self.assertFalse(again.data["stored"])
        route.refresh_from_db()
        self.assertEqual(route.dog_blockers, 0)

    def test_reports_expire_by_kind_and_dedupe(self):
        route = _route(self.user)
        url = f"/api/routes/{route.id}/dog-reports/"
        self.assertEqual(self.client.post(url, {"kind": "livestock"}, format="json").status_code, 401)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.post(url, {"kind": "nope"}, format="json").status_code, 400)
        r1 = self.client.post(url, {"kind": "processionary", "note": "Bolsones en los pinos", "km": 2.1}, format="json")
        self.assertEqual(r1.status_code, 201, r1.data)
        r2 = self.client.post(url, {"kind": "processionary", "note": "Muchos", "km": 2.0}, format="json")
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(DogReport.objects.count(), 1)
        hunt = self.client.post(url, {"kind": "hunting"}, format="json")
        # A hunt fades after 2 days; processionary stays 30.
        DogReport.objects.filter(pk=hunt.data["id"]).update(created_at=timezone.now() - timedelta(days=3))
        old = DogReport.objects.create(user=self.other, route=route, kind="processionary")
        DogReport.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=31))
        self.client.force_authenticate(None)
        listed = self.client.get(url).data
        self.assertEqual([(x["kind"], x["note"]) for x in listed], [("processionary", "Muchos")])
        self.assertEqual(listed[0]["user"], "david")
        self.assertTrue(listed[0]["kind_label"])

    def test_delete_own_report_only(self):
        route = _route(self.user)
        rep = DogReport.objects.create(user=self.user, route=route, kind="dry_fountain")
        url = f"/api/routes/{route.id}/dog-reports/{rep.id}/"
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(DogReport.objects.exists())


class ComputeDogInfoCommandTests(APITestCase):
    def test_fills_unchecked_routes_and_stops_on_failures(self):
        user = User.objects.create_user(username="osm", email="o@x.com", password="x-Long-pass-1")
        a = _route(user, "A")
        b = _route(user, "B")
        answer = {"elements": [_node(-5.39, 37.0001, amenity="drinking_water"), _node(-5.38, 37.0001, amenity="drinking_water"), _node(-5.372, 37.0, natural="spring")]}
        with mock.patch.object(osm, "fetch_overpass", return_value=answer), mock.patch(
            "apps.routes.management.commands.compute_dog_info.time.sleep"
        ):
            call_command("compute_dog_info", limit=0, pause=0)
        for r in (a, b):
            r.refresh_from_db()
            self.assertIsNotNone(r.dog_checked_at)
            self.assertTrue(r.dog_water)
            self.assertEqual(r.dog_info["source"], "batch")
        # Nothing left to do; a forced re-check of one route with Overpass down stops cleanly.
        with mock.patch.object(osm, "fetch_overpass") as f:
            call_command("compute_dog_info", limit=0, pause=0)
        f.assert_not_called()
        with mock.patch.object(osm, "fetch_overpass", side_effect=osm.OSMError("429")), mock.patch(
            "apps.routes.management.commands.compute_dog_info.time.sleep"
        ):
            call_command("compute_dog_info", route=[a.id], pause=0, max_failures=1)


class OfficialBanTests(APITestCase):
    """Trails closed to dogs by the park's rules, which the map doesn't mark."""

    def setUp(self):
        self.user = User.objects.create_user(username="david", email="d@x.com", password="x-Long-pass-1")
        trails = {t["name"]: t for t in dogs._no_dog_trails()[1]}
        self.line = [tuple(p) for p in max(trails["El Pinsapar"]["lines"], key=len)]

    def _gpx(self, pts, desc=""):
        body = "".join(f'<trkpt lat="{lat}" lon="{lng}"><ele>900</ele></trkpt>' for lng, lat in pts)
        xml = (
            '<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">'
            f"<metadata><desc>{desc}</desc></metadata><trk><name>T</name><trkseg>{body}</trkseg></trk></gpx>"
        )
        return SimpleUploadedFile("t.gpx", xml.encode(), content_type="application/gpx+xml")

    def test_follows_or_only_crosses(self):
        self.assertEqual(dogs.official_ban(self.line)["trail"], "El Pinsapar")
        lng, lat = self.line[len(self.line) // 2]
        self.assertIsNone(dogs.official_ban([(lng, lat - 0.03), (lng, lat + 0.03)]))
        self.assertIsNone(dogs.official_ban(TRACK))
        self.assertTrue(dogs.flags({"banned": False, "official_ban": {"trail": "x"}})["dog_banned"])

    def test_html_in_the_description_is_dropped(self):
        text = "&lt;p&gt;Uno &amp;amp; dos&lt;/p&gt;&lt;b&gt;Tres&lt;/b&gt; &amp;lt; 5 km"
        parsed = parse_gpx(self._gpx(TRACK, text))
        self.assertEqual(parsed.description, "Uno & dos\nTres < 5 km")

    def test_imported_route_is_flagged_and_keeps_its_text(self):
        self.client.force_authenticate(self.user)
        resp = self.client.post(
            "/api/routes/",
            {"title": "Pinsapar", "activity_type": "hiking", "gpx_file": self._gpx(self.line, "Bosque de pinsapos.")},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        detail = self.client.get(f"/api/routes/{resp.data['id']}/").data
        self.assertEqual(detail["description"], "Bosque de pinsapos.")
        self.assertTrue(detail["dogs"]["banned"])
        self.assertEqual(detail["dogs"]["official_ban"]["trail"], "El Pinsapar")
        # A phone's map check can't lift it.
        info = {"water_km": [], "river_km": 0, "longest_dry_km": None, "shade": True, "pine": True,
                "pasture": False, "carry": 0, "cliffs": 0, "roads": 0, "banned": False}
        self.assertEqual(self.client.post(f"/api/routes/{resp.data['id']}/dog-info/", info, format="json").status_code, 200)
        self.assertTrue(self.client.get(f"/api/routes/{resp.data['id']}/").data["dogs"]["banned"])

    def test_typed_text_wins_over_the_file(self):
        self.client.force_authenticate(self.user)
        resp = self.client.post(
            "/api/routes/",
            {"title": "Mía", "description": "Mi texto", "activity_type": "hiking", "gpx_file": self._gpx(TRACK, "Del archivo")},
            format="multipart",
        )
        self.assertEqual(Route.objects.get(pk=resp.data["id"]).description, "Mi texto")


class PlannedGpxTests(APITestCase):
    """A planned route's file: photos, a believable time, and importing it again."""

    def setUp(self):
        self.user = get_user_model().objects.create_user("plan", "plan@example.com", password="x12345678")
        self.client.force_authenticate(self.user)

    def _post(self, links=("", ""), text="", ext=""):
        wpts = "".join(
            f'<wpt lat="{lat}" lon="{lng}"><name>P{i}</name><desc>{text}</desc>{link}</wpt>'
            for i, ((lng, lat), link) in enumerate(zip(TRACK, links, strict=False))
        )
        body = "".join(f'<trkpt lat="{lat}" lon="{lng}"><ele>100</ele></trkpt>' for lng, lat in TRACK)
        xml = (
            '<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">'
            f"{wpts}<trk><name>T</name><trkseg>{body}</trkseg></trk></gpx>"
        )
        resp = self.client.post(
            "/api/routes/",
            {"title": "Mi plan", "activity_type": "hiking",
             "gpx_file": SimpleUploadedFile("t.gpx", xml.encode(), content_type="application/gpx+xml")},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.data)
        return Route.objects.get(pk=resp.data["id"]), resp.data

    def test_photo_links(self):
        place = '<link href="https://www.google.com/maps/place/?q=place_id:ChIJabc_123-xyz"><text>Fotos</text></link>'
        img = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Rio.jpg/1280px-Rio.jpg"
        route, _ = self._post((place, f'<link href="{img}"><text>Ana, CC BY-SA 4.0</text></link>'))
        a, b = route.waypoints.order_by("name")
        self.assertEqual(a.google_place_id, "ChIJabc_123-xyz")
        self.assertIsNotNone(a.photos_checked_at)
        self.assertEqual(b.web_photos[0]["url"], img)
        self.assertEqual(b.web_photos[0]["page"], "https://commons.wikimedia.org/wiki/File:Rio.jpg")
        self.assertIn("/330px-", b.web_photos[0]["thumb"])

    def test_other_links_are_ignored(self):
        bad = [
            '<link href="https://evil.example/a.jpg"/>',
            '<link href="https://upload.wikimedia.org.evil.example/wikipedia/commons/a/ab/Rio.jpg"/>',
        ]
        route, _ = self._post(bad)
        for w in route.waypoints.all():
            self.assertEqual((w.google_place_id, w.web_photos, w.photos_checked_at), ("", [], None))

    def test_importing_again_updates_it(self):
        first, _ = self._post(text="Antes")
        Waypoint.objects.create(route=first, name="Mío", point=first.start_point)
        place = '<link href="https://www.google.com/maps/place/?q=place_id:ChIJabc_123-xyz"/>'
        again, data = self._post((place, ""), text="Ahora")
        self.assertEqual(again.pk, first.pk)
        self.assertEqual(Route.objects.filter(user=self.user).count(), 1)
        self.assertEqual(again.waypoints.count(), 3)
        self.assertEqual(again.waypoints.get(name="P0").google_place_id, "ChIJabc_123-xyz")
        self.assertEqual(again.waypoints.get(name="P1").description, "Ahora")
        self.assertTrue(data["duration_estimated"])
        # Somebody else's is another route.
        self.client.force_authenticate(get_user_model().objects.create_user("otra", "otra@example.com", password="x12345678"))
        self.assertNotEqual(self._post()[0].pk, first.pk)

    def test_old_flat_times_are_replaced(self):
        route, _ = self._post()
        migration = importlib.import_module("apps.routes.migrations.0015_realistic_durations")
        Route.objects.filter(pk=route.pk).update(distance_km=10.3, elevation_gain_m=367, duration_min=137)
        migration.forwards(apps, None)
        route.refresh_from_db()
        self.assertEqual(route.duration_min, 268)
        Route.objects.filter(pk=route.pk).update(duration_min=296)
        migration.forwards(apps, None)
        route.refresh_from_db()
        self.assertEqual(route.duration_min, 296)


class ParkingTests(APITestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("car", "car@example.com", password="x12345678")
        line = LineString(*TRACK, srid=4326)
        self.route = Route.objects.create(
            user=user, title="R", path=line, start_point=Point(*TRACK[0], srid=4326), bbox=line.envelope
        )

    def _run(self, *elements):
        with mock.patch("core.osm.fetch_overpass", return_value={"elements": list(elements)}) as net:
            call_command("find_parking", pause=0, stdout=StringIO())
        self.route.refresh_from_db()
        return net

    def test_closest_public_one(self):
        self._run(
            {"type": "node", "lat": 37.0005, "lon": -5.40, "tags": {"access": "private"}},
            {"type": "way", "center": {"lat": 37.001, "lon": -5.40}, "tags": {"name": "El Molino", "fee": "no", "capacity": "20"}},
            {"type": "node", "lat": 37.004, "lon": -5.40, "tags": {}},
            {"type": "node", "lat": 37.5, "lon": -5.40, "tags": {}},
        )
        spot = self.client.get(f"/api/routes/{self.route.pk}/").data["parking"]
        self.assertEqual((spot["name"], spot["fee"], spot["capacity"]), ("El Molino", False, 20))
        self.assertAlmostEqual(spot["dist_m"], 111, delta=2)

    def test_none_nearby_is_remembered(self):
        self._run()
        self.assertEqual(self.route.parking, {})
        self.assertIsNotNone(self.route.parking_checked_at)
        self._run().assert_not_called()

    def test_overpass_down_leaves_it_for_later(self):
        with mock.patch("core.osm.fetch_overpass", side_effect=osm.OSMError("429")):
            call_command("find_parking", pause=0, stdout=StringIO())
        self.route.refresh_from_db()
        self.assertIsNone(self.route.parking_checked_at)
