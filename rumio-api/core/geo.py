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


# A point "retraces" the track when another part of it (not its own stretch)
# passes within RETRACE_M: GPS noise on the same path is ~5-20 m, while a
# return along the other bank of a river or a parallel track is 40 m+ away.
RETRACE_M = 30.0
# Parts of the track closer than this along it are the same stretch.
SAME_STRETCH_M = 250.0


def classify_route_type(coords: list[tuple[float, float]]) -> str:
    """Classify a track as loop / out_and_back / point_to_point from geometry.

    coords: list of (lng, lat).
    - ends far apart relative to total length → point_to_point
    - ends near the start: distinguish by self-overlap. An out-and-back
      retraces itself, so most points have another part of the track within a
      few metres; a loop visits distinct ground. Distances are measured to the
      track's *segments* (not to other sample points), with a fixed tolerance,
      so long routes and sparse sampling don't blur the test.
    Mirrors ``classifyKind`` in rumio-mobile/src/lib/activityStats.ts.
    """
    if len(coords) < 3:
        return ""
    cum = [0.0]
    for i in range(1, len(coords)):
        cum.append(cum[-1] + haversine_km(coords[i - 1], coords[i]) * 1000)
    total = cum[-1]
    if total <= 0:
        return ""
    end_gap = haversine_km(coords[0], coords[-1]) * 1000
    if end_gap > 0.25 * total and end_gap > 500:
        return "point_to_point"

    cos0 = math.cos(math.radians(coords[0][1]))
    xy = [(lng * 111320 * cos0, lat * 110540) for lng, lat in coords]

    def nearest_on(px: float, py: float, k: int) -> tuple[float, float]:
        """(distance to segment k, along-track position of the nearest point)."""
        ax, ay = xy[k]
        bx, by = xy[k + 1]
        dx, dy = bx - ax, by - ay
        len2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / len2)) if len2 else 0.0
        dist = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
        return dist, cum[k] + t * (cum[k + 1] - cum[k])

    stride = max(1, len(coords) // 120)
    n = twins = 0
    for i in range(0, len(coords), stride):
        n += 1
        px, py = xy[i]
        for k in range(len(coords) - 1):
            dist, along = nearest_on(px, py, k)
            # The nearby ground must be a *different* stretch of the track.
            if dist < RETRACE_M and abs(along - cum[i]) >= SAME_STRETCH_M:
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
