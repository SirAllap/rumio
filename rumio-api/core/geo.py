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


def classify_route_type(coords: list[tuple[float, float]]) -> str:
    """Classify a track as loop / out_and_back / point_to_point from geometry.

    coords: list of (lng, lat).
    - ends far apart relative to total length → point_to_point
    - ends near the start: distinguish by self-overlap. An out-and-back
      retraces itself, so most points have a "twin" elsewhere on the track;
      a loop visits distinct points and has overlap only at the closure.
    """
    if len(coords) < 3:
        return ""
    total = sum(haversine_km(coords[i - 1], coords[i]) for i in range(1, len(coords)))
    if total <= 0:
        return ""
    if haversine_km(coords[0], coords[-1]) > 0.25 * total and (
        haversine_km(coords[0], coords[-1]) > 0.5
    ):
        return "point_to_point"

    # Downsample large tracks to keep the O(n^2) overlap check cheap.
    pts = coords if len(coords) <= 120 else coords[:: max(1, len(coords) // 120)]
    n = len(pts)
    scale = max(haversine_km(pts[0], p) for p in pts) or 1e-9
    threshold = 0.10 * scale
    twins = 0
    for i in range(n):
        for jj in range(n):
            if abs(jj - i) > 1 and haversine_km(pts[i], pts[jj]) < threshold:
                twins += 1
                break
    return "out_and_back" if twins / n > 0.5 else "loop"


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
