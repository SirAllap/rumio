"""Best-effort climb for tracks that carry no altitude, inside a web request.

Short attempts and few tiles: never the patience the background commands have.
"""
from __future__ import annotations

import logging

from core import terrain

logger = logging.getLogger(__name__)


def lookup_climb(coords) -> terrain.Climb | None:
    """The track's climb, or None if unavailable. Never raises."""
    try:
        return terrain.climb(coords, timeout=6, attempts=1, max_tiles=40)
    except Exception as exc:  # noqa: BLE001 - best-effort by design
        logger.info("Elevation lookup skipped: %s", exc)
        return None
