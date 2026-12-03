from django.test import SimpleTestCase

from core.regions import match_region, region_for_point


class RegionForPointTests(SimpleTestCase):
    def test_known_places(self):
        self.assertEqual(region_for_point(-5.99, 37.39), "andalucia")  # Sevilla
        self.assertEqual(region_for_point(-3.70, 40.42), "madrid")  # Madrid
        self.assertEqual(region_for_point(-8.54, 42.88), "galicia")  # Santiago
        self.assertEqual(region_for_point(2.17, 41.39), "catalonia")  # Barcelona

    def test_smallest_box_wins_on_overlap(self):
        # Inside both Castilla-La Mancha and Madrid boxes: Madrid is smaller.
        self.assertEqual(region_for_point(-3.6, 40.3), "madrid")

    def test_outside_every_region(self):
        self.assertEqual(region_for_point(2.35, 48.85), "")  # Paris


class MatchRegionTests(SimpleTestCase):
    def test_accents_case_and_aliases(self):
        self.assertEqual(match_region("Andalucía"), "andalucia")
        self.assertEqual(match_region("  andalucia "), "andalucia")
        self.assertEqual(match_region("MADRID"), "madrid")
        self.assertEqual(match_region("Cataluña"), "catalonia")
        self.assertEqual(match_region("Castilla-La Mancha"), "castilla_la_mancha")
        self.assertEqual(match_region("pais vasco"), "pais_vasco")

    def test_non_regions_do_not_match(self):
        self.assertIsNone(match_region("molino"))
        self.assertIsNone(match_region(""))
        self.assertIsNone(match_region("sierra norte"))
