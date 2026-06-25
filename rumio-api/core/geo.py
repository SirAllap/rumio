"""Geometry helpers for routes created from a drawn path (no GPX)."""
from __future__ import annotations

import math

from django.contrib.gis.geos import LineString, Point, Polygon

# Assumed average moving speed (km/h) for estimating duration of drawn routes.
DEFAULT_SPEED_KMH = 4.5


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distance in km between two (lng, lat) points."""
    lng1, lat1 = a
    lng2, lat2 = b
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    h = math.sin(dlat / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def metrics_from_coords(coords: list[tuple[float, float]]) -> dict:
    """Build route geometry + metrics from a list of (lng, lat) points.

    Drawn routes have no elevation, so elevation_gain is 0 and the elevation
    profile is empty; duration is estimated from distance.
    """
    if len(coords) < 2:
        raise ValueError("A route needs at least two points.")

    distance_km = round(
        sum(haversine_km(coords[i - 1], coords[i]) for i in range(1, len(coords))), 3
    )
    duration_min = int(round(distance_km / DEFAULT_SPEED_KMH * 60)) if distance_km else 0

    path = LineString(coords, srid=4326)
    start_point = Point(coords[0][0], coords[0][1], srid=4326)
    lngs = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    bbox = Polygon.from_bbox((min(lngs), min(lats), max(lngs), max(lats)))
    bbox.srid = 4326

    return {
        "distance_km": distance_km,
        "elevation_gain_m": 0.0,
        "duration_min": duration_min,
        "elevation_profile": [],
        "path": path,
        "start_point": start_point,
        "bbox": bbox,
    }
