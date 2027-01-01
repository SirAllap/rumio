"""Climb and altitude profile of a track, from public terrain data.

Uses the Terrain Tiles on AWS Open Data (elevation baked into PNG tiles; in
Europe from EU-DEM and SRTM, ~30 m): no key and no rate limit, so every route
can have its climb. https://registry.opendata.aws/terrain-tiles/

Reading a terrain model along a path overstates the climb, most of all in
narrow valleys: the line falls a few metres off the real path and lands on the
slope. So the track is read at even steps, outliers are dropped with a median,
the rest is averaged, and rises under 3 m don't count. Checked against routes
with a known climb (Molinos de Santa Lucía 141 m → 138 m).
"""
from __future__ import annotations

import io
import math
import time
import urllib.request
from collections import OrderedDict
from dataclasses import dataclass
from statistics import fmean, median

from PIL import Image

from core.gpx import elevation_gain

TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ZOOM = 13
TILE_PX = 256
STEP_M = 25.0
#: Samples either side for the median and the average.
WINDOW = 2
#: Points kept in the stored profile (a chart, not a survey).
PROFILE_POINTS = 200
#: A tile is ~4 km wide: no sane track needs more.
MAX_TILES = 400
_CACHE_TILES = 64


class TerrainError(Exception):
    """The terrain couldn't be read."""


@dataclass
class Climb:
    gain_m: float
    #: [[km, m], …] for the chart.
    profile: list[list[float]]
    #: One altitude per point of the track given.
    elevations: list[float]


_tiles: OrderedDict[tuple[int, int], bytes] = OrderedDict()


def _download(x: int, y: int, timeout: float, attempts: int) -> bytes:
    url = TILE_URL.format(z=ZOOM, x=x, y=y)
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as response:
                return Image.open(io.BytesIO(response.read())).convert("RGB").tobytes()
        except Exception as exc:  # noqa: BLE001 - network or a damaged tile
            if attempt == attempts - 1:
                raise TerrainError(f"terrain tile {x}/{y} failed: {exc}") from exc
            time.sleep(1 + attempt)
    raise TerrainError("no attempts")


def _tile(x: int, y: int, timeout: float, attempts: int) -> bytes:
    key = (x, y)
    if key in _tiles:
        _tiles.move_to_end(key)
        return _tiles[key]
    data = _download(x, y, timeout, attempts)
    _tiles[key] = data
    while len(_tiles) > _CACHE_TILES:
        _tiles.popitem(last=False)
    return data


def _world_px(lng: float, lat: float) -> tuple[float, float]:
    size = 2**ZOOM * TILE_PX
    x = (lng + 180) / 360 * size - 0.5
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * size - 0.5
    return x, y


def _altitude(lng: float, lat: float, timeout: float, attempts: int) -> float:
    """Altitude between the four closest pixels."""
    x, y = _world_px(lng, lat)
    i, j = math.floor(x), math.floor(y)
    fx, fy = x - i, y - j

    def at(px: int, py: int) -> float:
        data = _tile(px // TILE_PX, py // TILE_PX, timeout, attempts)
        k = ((py % TILE_PX) * TILE_PX + px % TILE_PX) * 3
        # Terrarium encoding. The sea floor is there too: that's 0 for a walker.
        return max(0.0, data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768)

    top = at(i, j) * (1 - fx) + at(i + 1, j) * fx
    low = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx
    return top * (1 - fy) + low * fy


def _metres(a, b) -> float:
    la, lb = math.radians(a[1]), math.radians(b[1])
    h = (
        math.sin((lb - la) / 2) ** 2
        + math.cos(la) * math.cos(lb) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    )
    return 2 * 6371000 * math.asin(math.sqrt(h))


def _smooth(values: list[float], of) -> list[float]:
    return [of(values[max(0, i - WINDOW) : i + WINDOW + 1]) for i in range(len(values))]


def climb(coords, *, timeout: float = 30, attempts: int = 4, max_tiles: int = MAX_TILES) -> Climb:
    """Climb of a track of (lng, lat). Raises :class:`TerrainError`."""
    points = [(c[0], c[1]) for c in coords]
    along = [0.0]
    for a, b in zip(points, points[1:], strict=False):
        along.append(along[-1] + _metres(a, b))
    total = along[-1]
    if len(points) < 2 or total <= 0:
        raise TerrainError("track too short")

    # Before reading anything: how much ground is this?
    n = max(2, round(total / STEP_M) + 1)
    if n > 20000:
        raise TerrainError("track too long")
    even, i = [], 0
    for k in range(n):
        d = total * k / (n - 1)
        while i < len(points) - 2 and along[i + 1] < d:
            i += 1
        span = along[i + 1] - along[i]
        f = min(1.0, (d - along[i]) / span) if span else 0.0
        (x0, y0), (x1, y1) = points[i], points[i + 1]
        even.append((x0 + (x1 - x0) * f, y0 + (y1 - y0) * f))
    tiles = {tuple(int(v // TILE_PX) for v in _world_px(*p)) for p in even}
    if len(tiles) > max_tiles:
        raise TerrainError(f"track covers {len(tiles)} tiles")

    raw = [_altitude(x, y, timeout, attempts) for x, y in even]
    smooth = _smooth(_smooth(raw, median), fmean)

    step = total / (n - 1)

    def at(d: float) -> float:
        q = min(d / step, n - 1)
        k = min(int(q), n - 2)
        return smooth[k] + (smooth[k + 1] - smooth[k]) * (q - k)

    m = min(n, PROFILE_POINTS)
    profile = [
        [round(total * k / (m - 1) / 1000, 3), round(at(total * k / (m - 1)), 1)] for k in range(m)
    ]
    # To the apps a climb of 0 means "unknown": a flat walk has at least 1.
    return Climb(max(1.0, elevation_gain(smooth)), profile, [round(at(d), 1) for d in along])
