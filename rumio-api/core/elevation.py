"""Best-effort elevation lookup for tracks that carry none (e.g. GPX exported
without altitude). Bounded so it can run inside a web request: a couple of
short attempts and a hard cap on points, never the long retry/backoff the
background importer uses.
"""
from __future__ import annotations

import logging
import time

from core import osm

logger = logging.getLogger(__name__)


def _short_sleep(seconds: float) -> None:
    # Cap backoff so the worst case stays well under the request timeout.
    time.sleep(min(seconds, 1.0))


def lookup_elevations(
    coords: list[tuple[float, float]],
    *,
    fetch=osm.fetch_elevations,
) -> list[float | None] | None:
    """Return elevations aligned to ``coords`` (lng, lat), or None if unavailable.

    Never raises: any failure (rate limit, network, bad payload) just means "no
    elevation" and the caller carries on with the track as it was.
    """
    if len(coords) < 2:
        return None
    try:
        elevations = fetch(
            coords,
            timeout=8,
            max_points=100,
            max_attempts=2,
            sleep=_short_sleep,
        )
    except Exception as exc:  # noqa: BLE001 - best-effort by design
        logger.info("Elevation lookup skipped: %s", exc)
        return None
    if not any(e is not None for e in elevations):
        return None
    return elevations
