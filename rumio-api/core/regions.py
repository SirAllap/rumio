"""Map a coordinate to a Spanish autonomous community (and the reverse: map a
search text to one), fully offline.

The boxes are the same approximate rectangles used to seed OpenStreetMap
imports (core.osm.REGION_BBOXES). They overlap near borders, so a point is
assigned to the *smallest* box that contains it, which resolves most overlaps
sensibly. It is an approximation, not a legal boundary: good enough to let
people find "routes in Andalucía", not to settle which side of a border a trail
is on.
"""
from __future__ import annotations

import unicodedata

from core.osm import REGION_BBOXES

# Slug -> display name (what users type and what we show).
REGION_LABELS: dict[str, str] = {
    "andalucia": "Andalucía",
    "aragon": "Aragón",
    "asturias": "Asturias",
    "baleares": "Islas Baleares",
    "canarias": "Canarias",
    "cantabria": "Cantabria",
    "castilla_la_mancha": "Castilla-La Mancha",
    "castilla_y_leon": "Castilla y León",
    "catalonia": "Cataluña",
    "extremadura": "Extremadura",
    "galicia": "Galicia",
    "la_rioja": "La Rioja",
    "madrid": "Comunidad de Madrid",
    "murcia": "Región de Murcia",
    "navarra": "Navarra",
    "pais_vasco": "País Vasco",
    "valencia": "Comunidad Valenciana",
}

# Extra spellings people type, besides the label and the slug.
_ALIASES: dict[str, str] = {
    "cataluna": "catalonia",
    "catalunya": "catalonia",
    "euskadi": "pais_vasco",
    "comunidad valenciana": "valencia",
    "comunitat valenciana": "valencia",
    "islas baleares": "baleares",
    "illes balears": "baleares",
    "islas canarias": "canarias",
    "comunidad de madrid": "madrid",
    "region de murcia": "murcia",
    "castilla la mancha": "castilla_la_mancha",
    "castilla-la mancha": "castilla_la_mancha",
    "castilla y leon": "castilla_y_leon",
    "la rioja": "la_rioja",
    "rioja": "la_rioja",
    "pais vasco": "pais_vasco",
}


def _normalize(text: str) -> str:
    """Lowercase and strip accents/extra spaces: 'Andalucía ' -> 'andalucia'."""
    decomposed = unicodedata.normalize("NFKD", text.strip().casefold())
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(stripped.replace("_", " ").split())


def _area(box: tuple[float, float, float, float]) -> float:
    west, south, east, north = box
    return (east - west) * (north - south)


# Smallest boxes first, so overlaps resolve to the more specific region.
_BOXES = sorted(
    ((slug, box) for slug, box in REGION_BBOXES.items() if slug in REGION_LABELS),
    key=lambda item: _area(item[1]),
)

_LOOKUP: dict[str, str] = {}
for _slug, _label in REGION_LABELS.items():
    _LOOKUP[_normalize(_slug)] = _slug
    _LOOKUP[_normalize(_label)] = _slug
for _alias, _slug in _ALIASES.items():
    _LOOKUP[_normalize(_alias)] = _slug


def region_for_point(lng: float, lat: float) -> str:
    """Slug of the region containing the point, or "" when none does."""
    for slug, (west, south, east, north) in _BOXES:
        if west <= lng <= east and south <= lat <= north:
            return slug
    return ""


def match_region(text: str) -> str | None:
    """Slug when ``text`` is exactly a region name/alias (accents ignored)."""
    if not text:
        return None
    return _LOOKUP.get(_normalize(text))
