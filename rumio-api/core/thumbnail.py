"""Generate a lightweight thumbnail image of a route's track.

Renders the track polyline onto a plain background with Pillow — no map tiles,
so it works without network access and is fully deterministic. A tiled map
background can be layered in later for production if desired.
"""
from __future__ import annotations

import io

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
START = (22, 163, 74)


def render_track_thumbnail(coords: list[tuple[float, float]]) -> bytes | None:
    """Return PNG bytes for a track given [(lng, lat), ...], or None if empty.

    Coordinates are projected with a simple equirectangular scaling (good enough
    for a small preview) and fit into the image with padding.
    """
    if not coords or len(coords) < 2:
        return None

    lngs = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    min_lng, max_lng = min(lngs), max(lngs)
    min_lat, max_lat = min(lats), max(lats)

    span_lng = max_lng - min_lng or 1e-6
    span_lat = max_lat - min_lat or 1e-6

    draw_w = WIDTH - 2 * PADDING
    draw_h = HEIGHT - 2 * PADDING
    # Keep aspect ratio so the track isn't distorted.
    scale = min(draw_w / span_lng, draw_h / span_lat)
    offset_x = (WIDTH - span_lng * scale) / 2
    offset_y = (HEIGHT - span_lat * scale) / 2

    def project(lng: float, lat: float) -> tuple[float, float]:
        x = offset_x + (lng - min_lng) * scale
        # Invert latitude so north is up.
        y = offset_y + (max_lat - lat) * scale
        return (x, y)

    img = Image.new("RGB", (WIDTH, HEIGHT), BG)
    draw = ImageDraw.Draw(img)
    for gx in range(0, WIDTH, 60):
        draw.line([(gx, 0), (gx, HEIGHT)], fill=GRID, width=1)
    for gy in range(0, HEIGHT, 60):
        draw.line([(0, gy), (WIDTH, gy)], fill=GRID, width=1)

    points = [project(lng, lat) for lng, lat in coords]
    draw.line(points, fill=TRACK, width=5, joint="curve")

    sx, sy = points[0]
    r = 7
    draw.ellipse([sx - r, sy - r, sx + r, sy + r], fill=START, outline=(255, 255, 255), width=2)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
