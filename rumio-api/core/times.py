"""How long a route takes when nobody recorded it.

A flat speed is dangerous in the mountains: 10 km with 370 m of climb came out
as 2 h 17 when its official sheet says 4 h. On foot we use 4.2 km/h on the flat
plus an hour for every 500 m up, and 40 % on top for stops, photos and rough
ground, which lands on what people really take door to door.
"""
from __future__ import annotations

#: What was stored before: distance at this speed, climb ignored.
OLD_FLAT_KMH = 4.5

_FOOT = (4.2, 500.0, 1.4)
#: km/h on the flat, metres up per hour, factor for stops.
_PACE = {
    "cycling": (16.0, 600.0, 1.2),
    "mountain_biking": (11.0, 500.0, 1.25),
    "trail_running": (8.0, 900.0, 1.1),
    "running": (9.0, 900.0, 1.1),
}


def estimate_minutes(distance_km: float, climb_m: float = 0, activity: str = "hiking") -> int:
    """Total minutes, stops included."""
    kmh, up, stops = _PACE.get(activity, _FOOT)
    return int(round((distance_km / kmh + (climb_m or 0) / up) * 60 * stops))


def is_estimate(duration_min: int, distance_km: float, climb_m: float, activity: str) -> bool:
    """Is this stored time our own estimate, rather than somebody's?"""
    return abs(duration_min - estimate_minutes(distance_km, climb_m, activity)) <= 1
