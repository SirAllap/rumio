from django.test import SimpleTestCase

from core.provinces import match_province, province_for_point


class ProvinceTests(SimpleTestCase):
    def test_capitals_and_trailheads(self):
        self.assertEqual(province_for_point(-5.98, 37.39), "sevilla")  # Sevilla
        self.assertEqual(province_for_point(-4.42, 36.72), "malaga")  # Málaga
        self.assertEqual(province_for_point(-5.5065, 36.7617), "cadiz")  # El Bosque
        self.assertEqual(province_for_point(-3.60, 37.18), "granada")  # Granada
        self.assertEqual(province_for_point(-2.46, 36.84), "almeria")  # Almería
        self.assertEqual(province_for_point(-3.70, 40.42), "")  # Madrid

    def test_match(self):
        self.assertEqual(match_province("Málaga"), "malaga")
        self.assertEqual(match_province(" sevilla "), "sevilla")
        self.assertEqual(match_province("Cadiz"), "cadiz")
        self.assertIsNone(match_province("Sierra Nevada"))
