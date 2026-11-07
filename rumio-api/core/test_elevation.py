from django.test import SimpleTestCase

from core.elevation import lookup_elevations

COORDS = [(-5.0, 37.0), (-5.0, 37.001), (-5.0, 37.002)]


class LookupElevationsTests(SimpleTestCase):
    def test_returns_values_from_the_fetcher(self):
        def fake(coords, **kwargs):
            return [100.0, 110.0, 120.0]

        self.assertEqual(lookup_elevations(COORDS, fetch=fake), [100.0, 110.0, 120.0])

    def test_uses_short_bounded_settings(self):
        seen = {}

        def fake(coords, **kwargs):
            seen.update(kwargs)
            return [1.0, 2.0, 3.0]

        lookup_elevations(COORDS, fetch=fake)
        self.assertLessEqual(seen["timeout"], 10)
        self.assertLessEqual(seen["max_attempts"], 2)
        self.assertLessEqual(seen["max_points"], 100)

    def test_swallows_errors(self):
        def boom(coords, **kwargs):
            raise RuntimeError("rate limited")

        self.assertIsNone(lookup_elevations(COORDS, fetch=boom))

    def test_none_when_no_value_is_available(self):
        def empty(coords, **kwargs):
            return [None, None, None]

        self.assertIsNone(lookup_elevations(COORDS, fetch=empty))

    def test_none_for_a_degenerate_track(self):
        self.assertIsNone(lookup_elevations([(0.0, 0.0)], fetch=lambda c, **k: [1.0]))
