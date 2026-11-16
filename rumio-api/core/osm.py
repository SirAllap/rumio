"""Import real outdoor routes from OpenStreetMap.

OSM publishes hiking/cycling/MTB routes as *relations* (``route=hiking``,
``route=bicycle``, ``route=mtb``, ``route=foot``…) whose member ways carry the
actual geometry. That data is free to reuse under the Open Database License
(ODbL) — unlike AllTrails/Wikiloc/Komoot/Strava, whose terms forbid scraping —
provided we attribute "© OpenStreetMap contributors". Seeding Rumio from it
means a fresh deploy isn't an empty shell when the first real users arrive.

This module is split into pure (testable, no network) helpers and two thin
network functions (:func:`fetch_overpass`, :func:`fetch_elevations`) so the
import command and its tests can swap the I/O out.

Pipeline: Overpass relations → stitch member ways into a continuous track →
optional elevation enrichment (Open-Meteo, the same provider Rumio already uses
for weather) → hand the coordinates to the existing GPX/metrics pipeline.
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field

# Public Overpass mirrors, tried in order. The public servers rate-limit per IP
# (HTTP 429), so on throttling/transient errors we back off and fall through to
# the next mirror. Overrideable via fetch_overpass(endpoint=...).
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
OVERPASS_DEFAULT_ENDPOINT = OVERPASS_ENDPOINTS[0]

# HTTP statuses worth retrying (rate-limit + transient gateway errors).
_OVERPASS_RETRY_STATUS = {429, 502, 503, 504}

# Open-Meteo's elevation API (Copernicus DEM, CC-BY 4.0). No key required; up
# to 100 coordinates per request.
ELEVATION_DEFAULT_ENDPOINT = "https://api.open-meteo.com/v1/elevation"
ELEVATION_BATCH = 100
# Cap elevation lookups per route: a long track sampled to this many points is
# still plenty for gain + a profile, and keeps the import well under the API's
# rate limit (≤2 batches/route instead of dozens).
ELEVATION_MAX_POINTS = 200

# Overpass and Open-Meteo both ask for a descriptive User-Agent.
USER_AGENT = "Rumio/1.0 (+https://rumio.app; route import)"

# OSM ``route=<value>`` → Rumio activity_type. Values not listed are skipped.
ACTIVITY_BY_OSM_ROUTE = {
    "hiking": "hiking",
    "foot": "walking",
    "walking": "walking",
    "running": "trail_running",
    "bicycle": "cycling",
    "mtb": "mountain_biking",
}

# Attribution appended to every imported route's description (ODbL requirement).
ATTRIBUTION = "Imported from OpenStreetMap — © OpenStreetMap contributors (ODbL)."

# A few ready-made bounding boxes (west, south, east, north) so deployers can
# seed by name. Matches Rumio's own bbox ordering (lng,lat / lng,lat).
REGION_BBOXES = {
    # Autonomous communities (approximate, west,south,east,north). Importing
    # per-region gives geographic spread/density control; "spain" covers the
    # whole country in one box for a broad seed.
    "andalucia": (-7.55, 36.00, -1.62, 38.73),
    # Andalusian provinces (approximate), to spread imports across the region.
    "almeria": (-3.15, 36.68, -1.62, 37.92),
    "cadiz": (-6.45, 36.00, -5.10, 37.05),
    "cordoba": (-5.60, 37.17, -4.00, 38.73),
    "granada": (-4.33, 36.70, -2.20, 38.10),
    "huelva": (-7.55, 36.95, -6.25, 38.22),
    "jaen": (-4.30, 37.35, -2.45, 38.55),
    "malaga": (-5.62, 36.30, -3.75, 37.30),
    "sevilla": (-6.55, 36.85, -4.65, 38.20),
    "aragon": (-2.17, 39.86, 0.78, 42.92),
    "asturias": (-7.19, 42.88, -4.51, 43.66),
    "baleares": (1.16, 38.60, 4.40, 40.10),
    "canarias": (-18.30, 27.50, -13.30, 29.50),
    "cantabria": (-4.84, 42.70, -3.10, 43.51),
    "castilla_la_mancha": (-5.42, 38.30, -0.93, 41.36),
    "castilla_y_leon": (-7.07, 40.08, -1.77, 43.24),
    "catalonia": (0.15, 40.52, 3.33, 42.86),
    "extremadura": (-7.55, 37.95, -4.65, 40.49),
    "galicia": (-9.30, 41.80, -6.73, 43.79),
    "la_rioja": (-3.13, 41.91, -1.68, 42.64),
    "madrid": (-4.58, 40.06, -3.05, 41.17),
    "murcia": (-2.35, 37.38, -0.65, 38.77),
    "navarra": (-2.54, 41.91, -0.73, 43.32),
    "pais_vasco": (-3.45, 42.47, -1.72, 43.46),
    "valencia": (-1.53, 37.84, 0.66, 40.79),
    "spain": (-9.30, 35.95, 3.32, 43.79),
}

# Two coordinates are "the same endpoint" when within ~1.1 m. Used to chain
# member ways and to drop duplicate consecutive points.
_COORD_EPS = 1e-5


class OSMError(RuntimeError):
    """Raised when OpenStreetMap data can't be fetched or parsed."""


@dataclass
class OSMRoute:
    """A route relation reduced to what Rumio needs to build a ``Route``."""

    osm_id: int
    name: str
    activity_type: str
    coords: list[tuple[float, float]] = field(default_factory=list)  # (lng, lat)
    tags: list[str] = field(default_factory=list)  # Rumio ROUTE_TAGS slugs
    description: str = ""  # the OSM `description` tag, when present


@dataclass
class OSMRouteMeta:
    """A route relation's id + activity, from the cheap metadata query.

    No geometry — just enough to balance and select which relations to then
    fetch geometry for.
    """

    osm_id: int
    name: str
    activity_type: str


def build_overpass_query(
    bbox: tuple[float, float, float, float],
    route_values=None,
    timeout: int = 180,
) -> str:
    """Build an Overpass QL query for route relations inside ``bbox``.

    ``bbox`` is (west, south, east, north) — Rumio's ordering. Overpass expects
    (south, west, north, east), which we convert here.

    This is the *metadata* query: ``out tags`` returns each relation's id and
    tags but NOT its geometry. Pulling full geometry for every relation in a
    whole region at once can be hundreds of MB and OOMs a small instance —
    instead we select a balanced subset from this cheap response and fetch
    geometry only for those (see :func:`build_overpass_geom_query`).
    """
    west, south, east, north = bbox
    bbox_clause = f"({south},{west},{north},{east})"
    values = route_values or list(ACTIVITY_BY_OSM_ROUTE)
    regex = "|".join(values)
    return (
        f"[out:json][timeout:{timeout}];\n"
        f'relation["type"="route"]["route"~"^({regex})$"]{bbox_clause};\n'
        "out tags;"
    )


def build_overpass_geom_query(relation_ids, timeout: int = 180) -> str:
    """Query full geometry for specific relation ids (the second phase).

    ``out geom`` inlines each member way's geometry. Only the selected handful
    of relations are fetched, so the response stays small.
    """
    ids = ",".join(str(i) for i in relation_ids)
    return (
        f"[out:json][timeout:{timeout}];\n"
        f"relation(id:{ids});\n"
        "out geom;"
    )


def _retry_after_seconds(exc: urllib.error.HTTPError) -> float | None:
    """Parse a numeric Retry-After header (seconds), capped, else None."""
    value = exc.headers.get("Retry-After") if exc.headers else None
    if value and value.isdigit():
        return min(float(value), 30.0)
    return None


def fetch_overpass(
    query: str,
    endpoint: str | None = None,
    timeout: int = 240,
    max_attempts: int = 4,
    sleep=time.sleep,
) -> dict:
    """POST an Overpass query and return the decoded JSON (network call).

    Public Overpass servers rate-limit per IP (HTTP 429). To survive that on a
    shared cloud IP, each endpoint is retried with exponential backoff (honoring
    a numeric ``Retry-After``), then we fall through to the next mirror. Pass an
    explicit ``endpoint`` to target just one server. Raises :class:`OSMError`
    only after every endpoint and attempt is exhausted.
    """
    endpoints = [endpoint] if endpoint else OVERPASS_ENDPOINTS
    body = urllib.parse.urlencode({"data": query}).encode()
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    last_exc: Exception | None = None

    for url in endpoints:
        for attempt in range(max_attempts):
            request = urllib.request.Request(url, data=body, headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    return json.loads(response.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                last_exc = exc
                retryable = exc.code in _OVERPASS_RETRY_STATUS
                if retryable and attempt < max_attempts - 1:
                    sleep(_retry_after_seconds(exc) or 2.0**attempt)
                    continue
                break  # non-retryable, or out of attempts → next mirror
            except (OSError, ValueError) as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    sleep(2.0**attempt)
                    continue
                break

    raise OSMError(f"Overpass request failed: {last_exc}")


def _http_get_json(url, timeout, max_attempts, sleep, what):
    """GET JSON with retry/backoff on rate-limit (429) and transient errors."""
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in _OVERPASS_RETRY_STATUS and attempt < max_attempts - 1:
                sleep(_retry_after_seconds(exc) or 2.0**attempt)
                continue
            break
        except (OSError, ValueError) as exc:
            last_exc = exc
            if attempt < max_attempts - 1:
                sleep(2.0**attempt)
                continue
            break
    raise OSMError(f"{what} failed: {last_exc}")


def fetch_elevations(
    coords: list[tuple[float, float]],
    endpoint: str = ELEVATION_DEFAULT_ENDPOINT,
    timeout: int = 60,
    max_points: int = ELEVATION_MAX_POINTS,
    max_attempts: int = 4,
    sleep=time.sleep,
) -> list[float | None]:
    """Look up elevation (m) for each (lng, lat) (network call).

    Returns a list aligned to ``coords``; entries are ``None`` where no value is
    available. Long tracks are *sampled* down to at most ``max_points`` before
    querying — a few hundred requests per import otherwise trips the elevation
    API's rate limit — and each batch is retried with backoff on 429. The
    non-sampled positions stay ``None``; the metrics pipeline handles gaps.
    Raises :class:`OSMError` only after a batch exhausts its retries.
    """
    n = len(coords)
    out: list[float | None] = [None] * n
    if n == 0:
        return out

    step = max(1, (n + max_points - 1) // max_points) if max_points else 1
    sample_idx = list(range(0, n, step))
    sampled = [coords[i] for i in sample_idx]

    values: list[float | None] = []
    for start in range(0, len(sampled), ELEVATION_BATCH):
        chunk = sampled[start : start + ELEVATION_BATCH]
        params = urllib.parse.urlencode(
            {
                "latitude": ",".join(f"{lat:.6f}" for _, lat in chunk),
                "longitude": ",".join(f"{lng:.6f}" for lng, _ in chunk),
            }
        )
        data = _http_get_json(
            f"{endpoint}?{params}", timeout, max_attempts, sleep, "Elevation request"
        )
        elevations = data.get("elevation") or []
        for i in range(len(chunk)):
            value = elevations[i] if i < len(elevations) else None
            values.append(float(value) if isinstance(value, int | float) else None)

    for idx, value in zip(sample_idx, values, strict=False):
        out[idx] = value
    return out


def _close(a: tuple[float, float], b: tuple[float, float]) -> bool:
    return abs(a[0] - b[0]) <= _COORD_EPS and abs(a[1] - b[1]) <= _COORD_EPS


def _stitch_ways(ways: list[list[tuple[float, float]]]) -> list[tuple[float, float]]:
    """Chain member ways into one continuous (lng, lat) track.

    Relation members come in arbitrary order and direction. Starting from the
    first way, we greedily attach any way that touches either end of the growing
    chain (reversing it when needed). Ways that don't connect — a relation can
    contain detached alternatives or access links — are left out, so we return
    the single longest contiguous line rather than teleporting across gaps.
    """
    segments = [list(w) for w in ways if len(w) >= 2]
    if not segments:
        return []
    chain = segments.pop(0)
    progressed = True
    while progressed and segments:
        progressed = False
        for i, seg in enumerate(segments):
            if _close(seg[0], chain[-1]):
                chain.extend(seg[1:])
            elif _close(seg[-1], chain[-1]):
                chain.extend(reversed(seg[:-1]))
            elif _close(seg[-1], chain[0]):
                chain[:0] = seg[:-1]
            elif _close(seg[0], chain[0]):
                chain[:0] = list(reversed(seg[1:]))
            else:
                continue
            segments.pop(i)
            progressed = True
            break
    return _dedupe(chain)


def _dedupe(coords: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Drop consecutive (near-)duplicate points."""
    cleaned: list[tuple[float, float]] = []
    for point in coords:
        if not cleaned or not _close(cleaned[-1], point):
            cleaned.append(point)
    return cleaned


def _tags_from_osm(osm_tags: dict) -> list[str]:
    """Map OSM relation tags onto Rumio's curated tag slugs (best-effort).

    Only mappings that are reliable on a *route relation* are used — adding a
    tag we can't actually confirm (e.g. "waterfall") would be noise. Returns
    de-duplicated slugs in a stable order.
    """
    tags: list[str] = []
    route = osm_tags.get("route", "")
    surface = osm_tags.get("surface", "")
    sac = osm_tags.get("sac_scale", "")

    if surface in {"paved", "asphalt", "concrete", "paving_stones"}:
        tags.append("paved")
    # Alpine hiking grades and MTB routes are mountainous by definition.
    if route == "mtb" or sac in {
        "mountain_hiking",
        "demanding_mountain_hiking",
        "alpine_hiking",
        "demanding_alpine_hiking",
        "difficult_alpine_hiking",
    }:
        tags.append("mountain")
    if osm_tags.get("wheelchair") == "yes":
        tags.append("wheelchair")
    if osm_tags.get("dog") in {"yes", "leashed"}:
        tags.append("dog_friendly")
    return list(dict.fromkeys(tags))


def relations_from_overpass(data: dict) -> list[OSMRoute]:
    """Turn an Overpass ``out geom`` response into :class:`OSMRoute` objects.

    Pure function (no network). Relations without a name or without at least two
    stitched points are skipped — an unnamed fragment isn't a usable route.
    """
    routes: list[OSMRoute] = []
    for element in data.get("elements", []):
        if element.get("type") != "relation":
            continue
        osm_tags = element.get("tags", {})
        name = (osm_tags.get("name") or "").strip()
        activity = ACTIVITY_BY_OSM_ROUTE.get(osm_tags.get("route", ""))
        if not name or not activity:
            continue
        ways = [
            [(pt["lon"], pt["lat"]) for pt in member.get("geometry", [])]
            for member in element.get("members", [])
            if member.get("type") == "way" and member.get("geometry")
        ]
        coords = _stitch_ways(ways)
        if len(coords) < 2:
            continue
        routes.append(
            OSMRoute(
                osm_id=element.get("id", 0),
                name=name,
                activity_type=activity,
                coords=coords,
                tags=_tags_from_osm(osm_tags),
                description=(osm_tags.get("description") or "").strip(),
            )
        )
    return routes


def relations_meta_from_overpass(data: dict) -> list[OSMRouteMeta]:
    """Parse the cheap ``out tags`` response into :class:`OSMRouteMeta`.

    Pure function (no network). Relations without a name or a recognised
    ``route`` value are skipped.
    """
    metas: list[OSMRouteMeta] = []
    for element in data.get("elements", []):
        if element.get("type") != "relation":
            continue
        osm_tags = element.get("tags", {})
        name = (osm_tags.get("name") or "").strip()
        activity = ACTIVITY_BY_OSM_ROUTE.get(osm_tags.get("route", ""))
        if not name or not activity:
            continue
        metas.append(
            OSMRouteMeta(
                osm_id=element.get("id", 0), name=name, activity_type=activity
            )
        )
    return metas


def interleave_by_activity(routes, limit: int):
    """Pick up to ``limit`` routes with a balanced spread across activities.

    Taking the first N relations Overpass returns tends to be all one activity,
    which leaves Rumio's discovery filters (cycling, MTB, trail running…) empty.
    Round-robin across activity buckets so a fresh deploy has content under
    every filter. Order within a bucket is preserved.
    """
    buckets: dict[str, list[OSMRoute]] = {}
    for route in routes:
        buckets.setdefault(route.activity_type, []).append(route)

    selected: list[OSMRoute] = []
    queues = list(buckets.values())
    cursor = 0
    while len(selected) < limit and any(queues):
        queue = queues[cursor % len(queues)]
        if queue:
            selected.append(queue.pop(0))
        cursor += 1
        # Drop emptied buckets so the round-robin stays tight.
        if cursor % len(queues) == 0:
            queues = [q for q in queues if q]
            cursor = 0
    return selected
