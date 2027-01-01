from unittest import mock

from django.test import SimpleTestCase

from core import terrain
from core.elevation import lookup_climb

# ~2.2 km due north.
LINE = [(-5.5, 36.70), (-5.5, 36.72)]


def altitudes(of):
    """Patch the terrain with ``of(km from the start)``."""

    class Patches:
        def __enter__(self):
            self.all = [
                mock.patch.object(terrain, "_download", return_value=b""),
                mock.patch.object(
                    terrain, "_altitude", side_effect=lambda lng, lat, *a: of((lat - 36.70) * 111.195)
                ),
            ]
            for p in self.all:
                p.start()

        def __exit__(self, *_):
            for p in self.all:
                p.stop()
            terrain._tiles.clear()

    return Patches()


class ClimbTests(SimpleTestCase):
    def test_steady_climb(self):
        with altitudes(lambda km: 100 + 100 * km):
            got = terrain.climb(LINE)
        self.assertAlmostEqual(got.gain_m, 222, delta=10)
        self.assertAlmostEqual(got.profile[-1][0], 2.22, delta=0.02)
        self.assertEqual(len(got.elevations), 2)
        self.assertLessEqual(len(got.profile), terrain.PROFILE_POINTS)

    def test_noise_of_the_terrain_model_is_not_climb(self):
        # Flat path, with a slope's pixel every so often.
        with altitudes(lambda km: 130 if round(km * 1000) % 400 < 25 else 100):
            self.assertLess(terrain.climb(LINE).gain_m, 3)

    def test_hill_between_two_far_points_counts(self):
        with altitudes(lambda km: 100 + 80 * (1 - abs(km - 1.1) / 1.1)):
            self.assertAlmostEqual(terrain.climb(LINE).gain_m, 80, delta=10)

    def test_downhill_track_knows_its_harder_way(self):
        # Trevélez – Siete Lagunas is drawn from the top: +1 m, "easy".
        with altitudes(lambda km: 400 - 150 * km):
            got = terrain.climb(LINE)
        self.assertLess(got.gain_m, 3)
        self.assertAlmostEqual(got.hardest_m, 333, delta=15)

    def test_rail_trails_ignore_the_valley_under_the_viaduct(self):
        self.assertTrue(terrain.is_rail_trail("Camino Natural Vía Verde del Aceite"))
        self.assertFalse(terrain.is_rail_trail("Vereda de la Estrella"))
        with altitudes(lambda km: 70 if 1.0 < km < 1.15 else 100):
            self.assertGreater(terrain.climb(LINE).gain_m, 10)
            self.assertLess(terrain.climb(LINE, window=terrain.RAIL_WINDOW).gain_m, 3)

    def test_reads_a_terrarium_tile_and_keeps_it(self):
        import io

        from PIL import Image

        buf = io.BytesIO()
        Image.new("RGB", (256, 256), (130, 10, 128)).save(buf, "PNG")  # 522.5 m
        terrain._tiles.clear()
        with mock.patch.object(terrain.urllib.request, "urlopen") as net:
            net.return_value.__enter__.return_value.read.return_value = buf.getvalue()
            got = terrain.climb([(-5.5, 36.70), (-5.5, 36.701)])
            self.assertEqual(got.elevations, [522.5, 522.5])
            self.assertLessEqual(net.call_count, 4)
        terrain._tiles.clear()

    def test_refuses_absurd_tracks(self):
        for track in ([(-5.5, 36.7)], [(-5.5, 36.7)] * 2, [(-5.5, 36.7), (40.0, 50.0)]):
            with self.assertRaises(terrain.TerrainError):
                terrain.climb(track)

    def test_lookup_never_raises(self):
        with mock.patch.object(terrain, "_download", side_effect=terrain.TerrainError("down")):
            self.assertIsNone(lookup_climb(LINE))
        self.assertIsNone(lookup_climb([(0.0, 0.0)]))
