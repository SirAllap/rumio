"""Where to leave the car: public car parks near a route's start, from OpenStreetMap."""
from __future__ import annotations

from core.poi_photos import distance_m

#: Further than this it isn't "the route's car park" any more.
MAX_M = 1000
#: Access values that keep walkers out.
_CLOSED = {"private", "no", "permit", "residents", "employees", "customers"}


def query(points: list[tuple[float, float]], timeout: int = 90) -> str:
    """Overpass QL for the car parks around several (lat, lng) starts at once."""
    around = "".join(
        f'nwr["amenity"="parking"](around:{MAX_M},{lat:.5f},{lng:.5f});' for lat, lng in points
    )
    return f"[out:json][timeout:{timeout}];({around});out tags center;"


def _usable(tags: dict) -> bool:
    if tags.get("access", "yes") in _CLOSED or tags.get("parking") in {"garage_boxes", "carports"}:
        return False
    return tags.get("disused") != "yes"


def nearest(data: dict, lat: float, lng: float) -> dict:
    """The best car park for a start: the closest public one, or {}."""
    found = []
    for el in data.get("elements", []):
        at = el.get("center") or el
        tags = el.get("tags") or {}
        if "lat" not in at or not _usable(tags):
            continue
        d = distance_m(lat, lng, at["lat"], at["lon"])
        if d <= MAX_M:
            found.append((d, at, tags))
    if not found:
        return {}
    d, at, tags = min(found, key=lambda x: x[0])
    out = {"lat": round(at["lat"], 6), "lng": round(at["lon"], 6), "dist_m": round(d)}
    if name := (tags.get("name") or "").strip()[:80]:
        out["name"] = name
    if tags.get("fee") in {"yes", "no"}:
        out["fee"] = tags["fee"] == "yes"
    if (tags.get("capacity") or "").isdigit():
        out["capacity"] = int(tags["capacity"])
    return out
