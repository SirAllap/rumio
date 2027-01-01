"""Find routes that are the same walk twice and keep only one in the lists.

Two routes are the same when nearly all of each runs along the other and they
measure about the same (so a one-way and its there-and-back are not), for the
same way of moving (a cycle track that is also a footpath stays as both).
Nothing is deleted or made private: the copy points to the other one with
``duplicate_of`` and still opens from links, saved and done lists.

Kept: the one with a written guide, then featured, then the one a person made,
then the one more people used. A person's own route only gives way to one with a
guide. Links that no longer hold are undone, so it can run any time.

    python manage.py link_duplicates            # DRY RUN: report only
    python manage.py link_duplicates --apply
"""
from __future__ import annotations

import math

from django.core.management.base import BaseCommand
from django.db.models import Count

from apps.routes.management.commands.import_osm_routes import IMPORT_USERNAME
from apps.routes.models import Route

ON_FOOT = {"hiking", "walking", "trail_running"}
#: Metres apart that still count as the same path.
NEAR_M = 40.0
#: Share of each track that must run along the other.
OVERLAP = 0.92
LENGTH_RATIO = 0.88
STEP_M = 50.0


def to_metres(coords, lat0: float) -> list[tuple[float, float]]:
    """(lng, lat) to flat metres around ``lat0``, a point every ``STEP_M``."""
    kx, ky = 111_320 * math.cos(math.radians(lat0)), 110_574
    pts = [(c[0] * kx, c[1] * ky) for c in coords]
    out = [pts[0]]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:], strict=False):
        n = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) / STEP_M))
        out += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(1, n + 1)]
    return out


def share_along(a, b) -> float:
    """Share of the points of ``a`` within ``NEAR_M`` of the line ``b``."""
    grid: dict[tuple[int, int], list[int]] = {}
    size = STEP_M + NEAR_M
    for i, (x, y) in enumerate(b):
        grid.setdefault((int(x // size), int(y // size)), []).append(i)

    def close(x, y) -> bool:
        cx, cy = int(x // size), int(y // size)
        for gx in (cx - 1, cx, cx + 1):
            for gy in (cy - 1, cy, cy + 1):
                for i in grid.get((gx, gy), ()):
                    for j in (i - 1, i):
                        if 0 <= j < len(b) - 1 and _to_segment(x, y, b[j], b[j + 1]) <= NEAR_M:
                            return True
        return False

    return sum(close(x, y) for x, y in a) / len(a)


def _to_segment(x, y, p, q) -> float:
    dx, dy = q[0] - p[0], q[1] - p[1]
    length = dx * dx + dy * dy
    t = max(0.0, min(1.0, ((x - p[0]) * dx + (y - p[1]) * dy) / length)) if length else 0.0
    return math.hypot(x - p[0] - t * dx, y - p[1] - t * dy)


def same_walk(a: Route, b: Route) -> bool:
    if (a.activity_type in ON_FOOT) != (b.activity_type in ON_FOOT):
        return False
    if a.activity_type not in ON_FOOT and a.activity_type != b.activity_type:
        return False
    short, long = sorted((a.distance_km, b.distance_km))
    if not long or short / long < LENGTH_RATIO:
        return False
    (ax0, ay0, ax1, ay1), (bx0, by0, bx1, by1) = a.path.extent, b.path.extent
    if max(abs(ax0 - bx0), abs(ay0 - by0), abs(ax1 - bx1), abs(ay1 - by1)) > 0.01:
        return False
    lat0 = ay0
    pa, pb = to_metres(a.path.coords, lat0), to_metres(b.path.coords, lat0)
    return share_along(pa, pb) >= OVERLAP and share_along(pb, pa) >= OVERLAP


class Command(BaseCommand):
    help = "Keep only one of the routes that are the same walk in the lists."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write changes (default: dry run).")

    def handle(self, *args, **options):
        def rank(r: Route):
            return (
                not r.guide,
                r.featured_rank is None,
                r.user.username == IMPORT_USERNAME,
                -(r.n_done + r.n_saved + r.n_points),
                r.id,
            )

        routes = sorted(
            Route.objects.filter(is_public=True, is_hidden=False, variant_of__isnull=True)
            .select_related("user")
            .annotate(
                n_done=Count("completions", distinct=True),
                n_saved=Count("saves", distinct=True),
                n_points=Count("waypoints", distinct=True),
            ),
            key=rank,
        )
        kept: list[Route] = []
        links: dict[int, Route] = {}
        for r in routes:
            own = r.user.username != IMPORT_USERNAME
            twin = next((k for k in kept if (k.guide or not own) and same_walk(k, r)), None)
            if twin is None:
                kept.append(r)
                continue
            links[r.id] = twin
            self.stdout.write(f"  = #{r.id} {r.title} ({r.distance_km:.1f} km) → #{twin.id} {twin.title} ({twin.distance_km:.1f} km)")

        undone = [r for r in routes if r.duplicate_of_id and r.id not in links]
        if options["apply"]:
            for pk, twin in links.items():
                Route.objects.filter(pk=pk).update(duplicate_of=twin)
            Route.objects.filter(pk__in=[r.id for r in undone]).update(duplicate_of=None)
        prefix = "" if options["apply"] else "DRY RUN — "
        self.stdout.write(self.style.SUCCESS(f"{prefix}Duplicates: {len(links)} linked, {len(undone)} undone."))
