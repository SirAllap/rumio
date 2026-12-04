"""Photos for points of interest: matching rules, the command and the API."""
from __future__ import annotations

from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.gis.geos import LineString, Point
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from core import poi_photos as P

from .models import Route, RoutePhoto, Waypoint

LAT, LON = 37.6249, -6.2090


class NameTests(SimpleTestCase):
    def test_generic_trail_notes_are_not_places(self):
        for name in (
            "Mitad de la ida",
            "Aparcamiento (antiguo tramo N-433, km 43)",
            "Enlace con camino ancho (~650 m)",
            "Vadeo del río y rocas",
            "Cascada",
            "Puente sobre el río (5)",
            "Pasarela de madera",
            "Inicio · Panel del sendero (El Bosque)",
        ):
            self.assertFalse(P.is_named_place(name), name)

    def test_named_places(self):
        self.assertEqual(P.place_words("Cascada Salto del Lobo"), {"lobo"})
        self.assertTrue(P.is_named_place("Inicio del sendero – río Guadiamar"))
        self.assertEqual(P.place_words("Mirador de la Peña"), {"pena"})
        self.assertEqual(P.place_words("Nacimiento de Benamahoma"), {"benamahoma"})
        self.assertEqual(P.place_words("Final · Ecomuseo del Agua"), {"ecomuseo"})

    def test_distance(self):
        self.assertAlmostEqual(P.distance_m(LAT, LON, LAT + 0.001, LON), 111, delta=1)


def _cand(title, dist=50, mime="image/jpeg", w=2000, h=1500):
    return {
        "title": title,
        "dist": dist,
        "mime": mime,
        "width": w,
        "height": h,
        "url": f"https://x/{title}",
        "thumb": f"https://x/t/{title}",
        "artist": "Ana",
        "license": "CC BY-SA 4.0",
        "page": "https://commons/x",
    }


class PickCommonsTests(SimpleTestCase):
    def test_drops_junk_and_prefers_named(self):
        out = P.pick_commons(
            [
                _cand("File:ISS043-E-61451 - View of Earth.jpg", dist=0),
                _cand("File:Mapa topográfico.jpg", dist=5),
                _cand("File:Escudo.svg", mime="image/svg+xml"),
                _cand("File:Tiny.jpg", w=200, h=150),
                _cand("File:DSC_0001.jpg", dist=20),
                _cand("File:Salto del Lobo 2.jpg", dist=90),
            ],
            "Cascada Salto del Lobo",
        )
        self.assertEqual([o["url"] for o in out], ["https://x/File:Salto del Lobo 2.jpg", "https://x/File:DSC_0001.jpg"])
        self.assertEqual(out[0]["author"], "Ana")
        self.assertEqual(out[0]["license"], "CC BY-SA 4.0")
        self.assertEqual(out[0]["dist_m"], 90)
        self.assertEqual(out[0]["source"], "commons")

    def test_caps_count(self):
        out = P.pick_commons([_cand(f"File:{i}.jpg", dist=i) for i in range(10)], "x")
        self.assertEqual(len(out), P.COMMONS_MAX)


class MatchPlaceTests(SimpleTestCase):
    def _p(self, name, lat=LAT, lon=LON, photos=True, pid="p1"):
        return {
            "id": pid,
            "displayName": {"text": name},
            "location": {"latitude": lat, "longitude": lon},
            "photos": [{"name": "x"}] if photos else [],
        }

    def test_matches_close_place_sharing_a_word(self):
        self.assertEqual(P.match_place([self._p("Salto del lobo")], LAT + 0.001, LON, "Cascada Salto del Lobo"), "p1")

    def test_rejects_far_unrelated_or_photoless(self):
        name = "Cascada Salto del Lobo"
        self.assertIsNone(P.match_place([self._p("Salto del lobo", lat=LAT + 0.01)], LAT, LON, name))
        self.assertIsNone(P.match_place([self._p("Bar Manolo")], LAT, LON, name))
        self.assertIsNone(P.match_place([self._p("Salto del lobo", photos=False)], LAT, LON, name))

    def test_generic_names_never_match(self):
        self.assertIsNone(P.match_place([self._p("Mitad")], LAT, LON, "Mitad de la ida"))

    def test_google_skips_generic_names_without_calling(self):
        with mock.patch.object(P, "_fetch_json") as fetch:
            self.assertIsNone(P.google_place_id(LAT, LON, "Mitad de la ida", "key"))
            self.assertIsNone(P.google_place_id(LAT, LON, "Cascada Salto del Lobo", ""))
        fetch.assert_not_called()


def _route(user):
    track = [(LON, LAT), (LON + 0.01, LAT + 0.01)]
    line = LineString(*track, srid=4326)
    return Route.objects.create(
        user=user,
        title="Salto del Lobo",
        path=line,
        start_point=Point(track[0], srid=4326),
        bbox=line.envelope,
        gpx_file=SimpleUploadedFile("r.gpx", b"<gpx/>"),
    )


COMMONS = [
    {
        "source": "commons",
        "url": "https://x/a.jpg",
        "thumb": "https://x/a_t.jpg",
        "author": "Ana",
        "license": "CC BY-SA 4.0",
        "page": "https://commons/a",
        "dist_m": 40,
    }
]


class CommandTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("u", password="x")
        self.route = _route(self.user)
        self.fall = Waypoint.objects.create(route=self.route, name="Cascada Salto del Lobo", point=Point(LON, LAT))
        self.half = Waypoint.objects.create(route=self.route, name="Mitad de la ida", point=Point(LON + 0.005, LAT))

    @mock.patch.dict("os.environ", {"GOOGLE_PLACES_API_KEY": "k"})
    def test_fills_photos_and_place(self):
        with (
            mock.patch.object(P, "commons_photos", side_effect=[COMMONS, []]),
            mock.patch.object(P, "google_place_id", side_effect=["ChIJ1", None]),
        ):
            call_command("fetch_poi_photos", "--pause", "0", stdout=mock.MagicMock())
        self.fall.refresh_from_db()
        self.half.refresh_from_db()
        self.assertEqual(self.fall.web_photos, COMMONS)
        self.assertEqual(self.fall.google_place_id, "ChIJ1")
        self.assertIsNotNone(self.fall.photos_checked_at)
        self.assertEqual(self.half.web_photos, [])
        self.assertIsNotNone(self.half.photos_checked_at)

        # Checked recently: a second run does nothing.
        with mock.patch.object(P, "commons_photos") as again:
            call_command("fetch_poi_photos", "--pause", "0", stdout=mock.MagicMock())
        again.assert_not_called()

    def test_failure_leaves_point_pending(self):
        with mock.patch.object(P, "commons_photos", side_effect=P.PhotoSourceError("429")):
            call_command("fetch_poi_photos", "--pause", "0", stdout=mock.MagicMock(), stderr=mock.MagicMock())
        self.fall.refresh_from_db()
        self.assertIsNone(self.fall.photos_checked_at)


class WaypointApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user("walker", password="x")
        self.route = _route(self.user)
        self.fall = Waypoint.objects.create(
            route=self.route,
            name="Cascada Salto del Lobo",
            point=Point(LON, LAT),
            web_photos=COMMONS,
            google_place_id="ChIJ1",
        )
        self.far = Waypoint.objects.create(route=self.route, name="Aparcamiento", point=Point(LON + 0.01, LAT))

    def _photo(self, lon, lat, hidden=False):
        return RoutePhoto.objects.create(
            route=self.route,
            user=self.user,
            photo=SimpleUploadedFile("p.jpg", b"\xff\xd8\xff", content_type="image/jpeg"),
            point=Point(lon, lat),
            is_hidden=hidden,
        )

    def test_lists_web_and_nearby_community_photos(self):
        self._photo(LON + 0.0002, LAT)  # ~18 m from the waterfall
        self._photo(LON + 0.003, LAT)  # ~260 m: not at any point
        self._photo(LON, LAT + 0.0001, hidden=True)
        res = self.client.get(f"/api/routes/{self.route.id}/waypoints/")
        self.assertEqual(res.status_code, 200)
        fall = next(w for w in res.data if w["id"] == self.fall.id)
        far = next(w for w in res.data if w["id"] == self.far.id)
        self.assertEqual([p["source"] for p in fall["photos"]], ["rumio", "commons"])
        self.assertEqual(fall["photos"][0]["author"], "walker")
        self.assertTrue(fall["photos"][0]["url"].startswith("http"))
        self.assertEqual(fall["google_place_id"], "ChIJ1")
        self.assertEqual(far["photos"], [])
        self.assertEqual(far["google_place_id"], "")

    def test_owner_cannot_set_place_id(self):
        self.client.force_authenticate(self.user)
        res = self.client.post(
            f"/api/routes/{self.route.id}/waypoints/",
            {"name": "X", "point": {"type": "Point", "coordinates": [LON, LAT]}, "google_place_id": "evil"},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(Waypoint.objects.get(id=res.data["id"]).google_place_id, "")


class GoogleFailureTests(APITestCase):
    @mock.patch.dict("os.environ", {"GOOGLE_PLACES_API_KEY": "k"})
    def test_google_error_keeps_commons_and_old_place(self):
        user = get_user_model().objects.create_user("g", password="x")
        wp = Waypoint.objects.create(
            route=_route(user), name="Cascada Salto del Lobo", point=Point(LON, LAT), google_place_id="old"
        )
        with (
            mock.patch.object(P, "commons_photos", return_value=COMMONS),
            mock.patch.object(P, "google_place_id", side_effect=P.PhotoSourceError("403")),
        ):
            call_command("fetch_poi_photos", "--pause", "0", stdout=mock.MagicMock(), stderr=mock.MagicMock())
        wp.refresh_from_db()
        self.assertEqual(wp.web_photos, COMMONS)
        self.assertEqual(wp.google_place_id, "old")
        self.assertIsNotNone(wp.photos_checked_at)


class ThumbTests(SimpleTestCase):
    def test_standard_thumb_width(self):
        url = "https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/A.jpg/1280px-A.jpg"
        self.assertTrue(P.commons_thumb(url).endswith("/330px-A.jpg"))
        self.assertEqual(P.commons_thumb("https://x/A.jpg"), "https://x/A.jpg")
