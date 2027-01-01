"""GPX parsing for Rumio.

Turns an uploaded ``.gpx`` file into the metrics and geometries that the
``Route`` model needs. Geometries are returned as GEOS objects (SRID 4326)
ready to be stored in PostGIS.
"""
from __future__ import annotations

import html
import re
from dataclasses import dataclass, field

import gpxpy
from django.contrib.gis.geos import LineString, Point, Polygon

from core.times import estimate_minutes


def _xml_escape(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_gpx_track(name, coords, elevations=None) -> str:
    """Build a GPX 1.1 document from a track.

    coords: iterable of (lng, lat). elevations: optional list of metres aligned
    to coords. Used to regenerate a downloadable GPX from a route's persisted
    geometry when the original upload is unavailable (e.g. ephemeral storage)
    or never existed (drawn routes).
    """
    rows = []
    for i, (lng, lat) in enumerate(coords):
        ele = ""
        if elevations and i < len(elevations) and elevations[i] is not None:
            ele = f"<ele>{float(elevations[i]):.1f}</ele>"
        rows.append(f'<trkpt lat="{lat:.6f}" lon="{lng:.6f}">{ele}</trkpt>')
    body = "\n".join(rows)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<gpx version="1.1" creator="rumio" '
        'xmlns="http://www.topografix.com/GPX/1/1">\n'
        f"<trk><name>{_xml_escape(str(name or 'route'))}</name><trkseg>\n"
        f"{body}\n</trkseg></trk>\n</gpx>\n"
    )


@dataclass
class ParsedGPX:
    coordinates: list[tuple[float, float, float | None]] = field(default_factory=list)
    distance_km: float = 0.0
    elevation_gain_m: float = 0.0
    duration_min: int = 0
    #: The file has times: ``duration_min`` is what somebody took.
    timed: bool = False
    start_point: Point | None = None
    path: LineString | None = None
    bbox: Polygon | None = None
    # [[cumulative_distance_km, elevation_m], ...] for the elevation chart.
    elevation_profile: list[list[float]] = field(default_factory=list)
    # Named points of interest from <wpt> (springs, viewpoints, bridges…):
    # [{"name", "description", "lat", "lng"}], capped at MAX_GPX_WAYPOINTS.
    waypoints: list[dict] = field(default_factory=list)
    # The file's own text about the route (<metadata><desc> or the track's).
    description: str = ""

    def as_dict(self) -> dict:
        return {
            "coordinates": self.coordinates,
            "distance_km": self.distance_km,
            "elevation_gain_m": self.elevation_gain_m,
            "duration_min": self.duration_min,
            "start_point": self.start_point,
            "path": self.path,
            "bbox": self.bbox,
            "elevation_profile": self.elevation_profile,
            "waypoints": self.waypoints,
            "description": self.description,
        }


class GPXParseError(ValueError):
    """Raised when a GPX file cannot be parsed or contains no track points."""


def parse_gpx(gpx_file) -> ParsedGPX:
    """Parse a GPX file-like object (or string) into a :class:`ParsedGPX`.

    Handles tracks without elevation and/or timestamps gracefully. Rejects XML
    DOCTYPE/entity declarations to avoid XXE / entity-expansion ("billion
    laughs") attacks, since a tiny file can otherwise expand to gigabytes.
    """
    if hasattr(gpx_file, "read"):
        raw = gpx_file.read()
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8", errors="replace")
    else:
        raw = gpx_file

    lowered = raw.lower()
    if "<!doctype" in lowered or "<!entity" in lowered:
        raise GPXParseError("GPX must not contain DOCTYPE or entity declarations.")

    try:
        gpx = gpxpy.parse(raw)
    except Exception as exc:  # gpxpy raises a variety of XML/parse errors
        raise GPXParseError(f"Invalid GPX file: {exc}") from exc

    points = [
        point
        for track in gpx.tracks
        for segment in track.segments
        for point in segment.points
    ]
    # Fall back to standalone routes if there are no tracks.
    if not points:
        points = [point for route in gpx.routes for point in route.points]

    if len(points) < 2:
        raise GPXParseError("GPX file has fewer than two track points.")

    coordinates = [(p.latitude, p.longitude, p.elevation) for p in points]

    # Distance: gpxpy sums Haversine distances between consecutive points.
    distance_m = gpx.length_2d() or 0.0
    distance_km = round(distance_m / 1000.0, 3)

    # Elevation gain (D+): sum of positive elevation deltas.
    elevation_gain_m = _elevation_gain([p.elevation for p in points])

    recorded = _recorded_min(gpx)

    # Geometries (GEOS, SRID 4326). GeoJSON/PostGIS use (lng, lat) ordering.
    lng_lat = [(p.longitude, p.latitude) for p in points]
    path = LineString(lng_lat, srid=4326)
    start_point = Point(lng_lat[0][0], lng_lat[0][1], srid=4326)

    lons = [c[0] for c in lng_lat]
    lats = [c[1] for c in lng_lat]
    bbox = Polygon.from_bbox((min(lons), min(lats), max(lons), max(lats)))
    bbox.srid = 4326

    elevation_profile = _elevation_profile(points)
    waypoints = _waypoints(gpx)

    return ParsedGPX(
        coordinates=coordinates,
        distance_km=distance_km,
        elevation_gain_m=elevation_gain_m,
        duration_min=recorded or estimate_minutes(distance_km, elevation_gain_m),
        timed=recorded > 0,
        start_point=start_point,
        path=path,
        bbox=bbox,
        elevation_profile=elevation_profile,
        waypoints=waypoints,
        description=_description(gpx),
    )


# Minimum rise (metres) counted toward elevation gain. Filters GPS altitude
# jitter, which otherwise massively inflates D+ on real recordings.
ELEVATION_NOISE_THRESHOLD_M = 3.0


def _elevation_gain(
    elevations: list[float | None], threshold: float = ELEVATION_NOISE_THRESHOLD_M
) -> float:
    """Sum positive elevation gain with hysteresis.

    Gain is only counted once the track has risen at least ``threshold`` metres
    above the last reference; on descent the reference follows the track down so
    the next climb is measured from the low point.
    """
    gain = 0.0
    reference = None
    for ele in elevations:
        if ele is None:
            continue
        if reference is None:
            reference = ele
            continue
        diff = ele - reference
        if diff >= threshold:
            gain += diff
            reference = ele
        elif ele < reference:
            reference = ele
    return round(gain, 1)


MAX_GPX_WAYPOINTS = 200


MAX_GPX_DESCRIPTION = 5000


def _description(gpx) -> str:
    """The route's text: the file's description, else its track's or route's."""
    texts = [gpx.description, *(t.description or t.comment for t in gpx.tracks), *(r.description for r in gpx.routes)]
    text = next((t for t in texts if t and t.strip()), "")
    # Some apps export HTML: keep the paragraphs, drop the tags.
    text = re.sub(r"<br\s*/?>|</(?:p|div|li|h\d)>", "\n", text, flags=re.IGNORECASE)
    text = html.unescape(re.sub(r"</?[a-zA-Z][^<>]*>", "", text)).strip()
    return text[:MAX_GPX_DESCRIPTION]


_PLACE_LINK = re.compile(r"^https://www\.google\.com/maps/.*place_id[:=]([A-Za-z0-9_-]{10,200})$")
_COMMONS_LINK = re.compile(r"^https://upload\.wikimedia\.org/wikipedia/commons/[^\s?#]{5,500}\.(?:jpe?g|png|webp)$", re.I)


def _photo_link(w) -> dict:
    """Photos a point's ``<link>`` brings: a Google Maps place or a Commons image.

    Only those two: the app loads whatever is stored here, so a shared file must
    not be able to point it anywhere else.
    """
    link = (w.link or "").strip()
    if m := _PLACE_LINK.match(link):
        return {"google_place_id": m[1]}
    if _COMMONS_LINK.match(link):
        # ".../thumb/a/ab/Name.jpg/1280px-Name.jpg" or ".../a/ab/Name.jpg"
        name = link.split("/")[-2] if "/thumb/" in link else link.split("/")[-1]
        credit = (w.link_text or "").strip()[:200]
        return {
            "web_photos": [
                {
                    "source": "commons",
                    "url": link,
                    "thumb": link.replace("/1280px-", "/330px-"),
                    "author": credit,
                    "license": "",
                    "page": f"https://commons.wikimedia.org/wiki/File:{name}",
                    "dist_m": 0,
                }
            ]
        }
    return {}


def _waypoints(gpx) -> list[dict]:
    """Named <wpt> points of interest, trimmed to fit the Waypoint model."""
    out = []
    for w in gpx.waypoints[:MAX_GPX_WAYPOINTS]:
        if w.latitude is None or w.longitude is None:
            continue
        name = (w.name or w.description or w.symbol or "").strip() or "Punto de interés"
        description = (w.description or w.comment or "").strip()
        if description == name:
            description = ""
        out.append(
            {
                "name": name[:200],
                "description": description[:2000],
                "lat": float(w.latitude),
                "lng": float(w.longitude),
                **_photo_link(w),
            }
        )
    return out


def _elevation_profile(points) -> list[list[float]]:
    """Build a [cumulative_km, elevation_m] series for charting.

    Distance always advances along the track; entries are emitted only for
    points that carry an elevation value.
    """
    profile: list[list[float]] = []
    cumulative_m = 0.0
    previous = None
    for point in points:
        if previous is not None:
            cumulative_m += point.distance_2d(previous) or 0.0
        previous = point
        if point.elevation is not None:
            profile.append([round(cumulative_m / 1000.0, 3), round(point.elevation, 1)])
    return profile


def _recorded_min(gpx) -> int:
    """Minutes from the first to the last timestamp, 0 without them."""
    return int(round((gpx.get_duration() or 0) / 60.0))

