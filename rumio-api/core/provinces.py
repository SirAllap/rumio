"""Map a coordinate to a Spanish province (Andalucía for now), fully offline,
and a search text to a province.

Same approach as core.regions: approximate rectangles (core.osm.REGION_BBOXES).
Province boxes overlap a lot, so among the boxes containing a point the one
whose centre is nearest wins. Good enough to list "routes in Sevilla".
"""

from __future__ import annotations

import math

from core.osm import REGION_BBOXES
from core.regions import _normalize

PROVINCE_LABELS: dict[str, str] = {
    "almeria": "Almería",
    "cadiz": "Cádiz",
    "cordoba": "Córdoba",
    "granada": "Granada",
    "huelva": "Huelva",
    "jaen": "Jaén",
    "malaga": "Málaga",
    "sevilla": "Sevilla",
}

_BOXES = {slug: REGION_BBOXES[slug] for slug in PROVINCE_LABELS}
_LOOKUP = {_normalize(label): slug for slug, label in PROVINCE_LABELS.items()}
_LOOKUP.update({_normalize(slug): slug for slug in PROVINCE_LABELS})
_LOOKUP["seville"] = "sevilla"
_LOOKUP["cadiz province"] = "cadiz"


def province_for_point(lng: float, lat: float) -> str:
    """Slug of the province containing the point, or "" when none does."""
    best, best_d = "", math.inf
    for slug, (west, south, east, north) in _BOXES.items():
        if west <= lng <= east and south <= lat <= north:
            cx, cy = (west + east) / 2, (south + north) / 2
            d = ((lng - cx) * math.cos(math.radians(lat))) ** 2 + (lat - cy) ** 2
            if d < best_d:
                best, best_d = slug, d
    return best


def match_province(text: str) -> str | None:
    """Slug when ``text`` is exactly a province name (accents ignored)."""
    if not text:
        return None
    return _LOOKUP.get(_normalize(text))
