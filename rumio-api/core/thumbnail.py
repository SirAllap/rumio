"""Generate a thumbnail image of a route's track.

By default the track polyline is drawn onto a plain background with Pillow —
no network, fully deterministic (used in tests/sandbox). In production,
``THUMBNAIL_TILES=True`` layers the track over real OpenStreetMap tiles so the
card shows *where* the route actually goes. Any tile-fetch failure falls back
to the plain renderer, so thumbnail generation can never break an upload.
"""
from __future__ import annotations

import io
import math
import urllib.request

from django.conf import settings
from PIL import Image, ImageDraw
from rest_framework import serializers


def validate_image_size(value):
    """DRF field validator: reject images larger than MAX_PHOTO_UPLOAD_BYTES."""
    if value and value.size > settings.MAX_PHOTO_UPLOAD_BYTES:
        mb = settings.MAX_PHOTO_UPLOAD_BYTES // (1024 * 1024)
        raise serializers.ValidationError(f"Image too large (max {mb} MB).")
    return value

WIDTH = 600
HEIGHT = 360
PADDING = 28
BG = (232, 240, 224)
GRID = (214, 226, 205)
TRACK = (21, 128, 61)
TRACK_CASING = (255, 255, 255)
START = (22, 163, 74)

TILE_SIZE = 256
_MAX_ZOOM = 16
_HTTP_TIMEOUT = 4  # seconds per tile; keep uploads snappy


def render_track_thumbnail(coords: list[tuple[float, float]]) -> bytes | None:
    """Return PNG bytes for a track given [(lng, lat), ...], or None if empty."""
    if not coords or len(coords) < 2:
        return None

    if settings.THUMBNAIL_TILES:
        try:
            tiled = _render_tiled(coords)
            if tiled is not None:
                return tiled
        except Exception:
            # Network/tile errors must never break uploads — fall back.
            pass
    return _render_plain(coords)


# --- Plain (no tiles) renderer -------------------------------------------------

def _render_plain(coords: list[tuple[float, float]]) -> bytes:
    lngs = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    min_lng, max_lng = min(lngs), max(lngs)
    min_lat, max_lat = min(lats), max(lats)

    span_lng = max_lng - min_lng or 1e-6
    span_lat = max_lat - min_lat or 1e-6

    draw_w = WIDTH - 2 * PADDING
    draw_h = HEIGHT - 2 * PADDING
    scale = min(draw_w / span_lng, draw_h / span_lat)
    offset_x = (WIDTH - span_lng * scale) / 2
    offset_y = (HEIGHT - span_lat * scale) / 2

    def project(lng: float, lat: float) -> tuple[float, float]:
        x = offset_x + (lng - min_lng) * scale
        y = offset_y + (max_lat - lat) * scale  # invert lat so north is up
        return (x, y)

    img = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)
    for gx in range(0, WIDTH, 60):
        draw.line([(gx, 0), (gx, HEIGHT)], fill=GRID, width=1)
    for gy in range(0, HEIGHT, 60):
        draw.line([(0, gy), (WIDTH, gy)], fill=GRID, width=1)

    points = [project(lng, lat) for lng, lat in coords]
    draw.line(points, fill=TRACK, width=5, joint="curve")
    _draw_start(draw, points[0])
    return _encode(img)


# --- Tiled (real map) renderer -------------------------------------------------

def _lnglat_to_px(lng: float, lat: float, z: int) -> tuple[float, float]:
    """Web-Mercator global pixel coordinates at zoom ``z``."""
    n = 2 ** z
    x = (lng + 180.0) / 360.0 * n * TILE_SIZE
    lat_rad = math.radians(lat)
    y = (
        (1 - math.log(math.tan(lat_rad) + 1 / math.cos(lat_rad)) / math.pi)
        / 2
        * n
        * TILE_SIZE
    )
    return x, y


def _pick_zoom(min_lat, max_lat, min_lng, max_lng) -> int:
    """Largest zoom whose track bbox fits inside the padded image."""
    avail_w = WIDTH - 2 * PADDING
    avail_h = HEIGHT - 2 * PADDING
    for z in range(_MAX_ZOOM, 0, -1):
        x0, y0 = _lnglat_to_px(min_lng, max_lat, z)
        x1, y1 = _lnglat_to_px(max_lng, min_lat, z)
        if (x1 - x0) <= avail_w and (y1 - y0) <= avail_h:
            return z
    return 1


def _fetch_tile(z: int, x: int, y: int) -> Image.Image:
    url = settings.MAP_TILE_URL.format(z=z, x=x, y=y)
    req = urllib.request.Request(url, headers={"User-Agent": "Rumio/1.0 (+https://rumio.app)"})
    with urllib.request.urlopen(req, timeout=_HTTP_TIMEOUT) as resp:
        data = resp.read()
    return Image.open(io.BytesIO(data)).convert("RGB")


def _render_tiled(coords: list[tuple[float, float]]) -> bytes | None:
    lngs = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    z = _pick_zoom(min(lats), max(lats), min(lngs), max(lngs))

    pts_px = [_lnglat_to_px(lng, lat, z) for lng, lat in coords]
    cx = (min(p[0] for p in pts_px) + max(p[0] for p in pts_px)) / 2
    cy = (min(p[1] for p in pts_px) + max(p[1] for p in pts_px)) / 2

    # Top-left of the image window in global pixel space.
    origin_x = cx - WIDTH / 2
    origin_y = cy - HEIGHT / 2

    canvas = Image.new("RGB", (WIDTH, HEIGHT), BG)
    n = 2 ** z
    tx0 = math.floor(origin_x / TILE_SIZE)
    ty0 = math.floor(origin_y / TILE_SIZE)
    tx1 = math.floor((origin_x + WIDTH) / TILE_SIZE)
    ty1 = math.floor((origin_y + HEIGHT) / TILE_SIZE)
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            if ty < 0 or ty >= n:
                continue  # out of the map vertically
            tile = _fetch_tile(z, tx % n, ty)  # wrap x around the globe
            canvas.paste(tile, (int(tx * TILE_SIZE - origin_x), int(ty * TILE_SIZE - origin_y)))

    draw = ImageDraw.Draw(canvas)
    points = [(px - origin_x, py - origin_y) for px, py in pts_px]
    # White casing under the track for contrast over busy map imagery.
    draw.line(points, fill=TRACK_CASING, width=7, joint="curve")
    draw.line(points, fill=TRACK, width=4, joint="curve")
    _draw_start(draw, points[0])
    _attribution(draw)
    return _encode(canvas)


# --- Shared bits ---------------------------------------------------------------

def _draw_start(draw: ImageDraw.ImageDraw, point: tuple[float, float]) -> None:
    sx, sy = point
    r = 7
    draw.ellipse(
        [sx - r, sy - r, sx + r, sy + r],
        fill=START,
        outline=(255, 255, 255),
        width=2,
    )


def _attribution(draw: ImageDraw.ImageDraw) -> None:
    # Thunderforest's terms ask for their credit as well as OSM's.
    if "thunderforest" in settings.MAP_TILE_URL:
        text = "© Thunderforest, © OpenStreetMap"
    else:
        text = "© OpenStreetMap"
    width = 6 * len(text) + 10
    draw.rectangle([WIDTH - width, HEIGHT - 16, WIDTH, HEIGHT], fill=(255, 255, 255))
    draw.text((WIDTH - width + 4, HEIGHT - 14), text, fill=(90, 90, 90))


def is_plain_thumbnail(data: bytes) -> bool:
    """True when ``data`` is the no-tiles fallback image (flat background).

    The plain renderer paints the corners with ``BG``; a tiled thumbnail has map
    imagery there. Used to find cards that still lack a real map behind them.
    """
    try:
        img = Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:
        return True
    w, h = img.size
    corners = [img.getpixel((2, 2)), img.getpixel((w - 3, 2)), img.getpixel((2, h // 2))]
    return all(c in (BG, GRID) for c in corners)


def _encode(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
