"""Find where to park for each route, from OpenStreetMap.

Fills ``Route.parking`` with the closest public car park to the start (see
core/parking.py). Many starts go in one Overpass query, so all the routes take
a few minutes. Routes never checked go first, then the ones checked long ago.

    python manage.py find_parking --limit 200
"""
from __future__ import annotations

import time
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import F, Q
from django.utils import timezone

from apps.routes.management.commands.import_osm_routes import fresh_db_connection
from apps.routes.models import Route
from core import osm, parking


def start_of(route) -> tuple[float, float]:
    """(lat, lng) of the start: the guide's, if it says another one."""
    start = (route.guide or {}).get("start") or {}
    if start.get("lat") is not None and start.get("lng") is not None:
        return float(start["lat"]), float(start["lng"])
    return route.start_point.y, route.start_point.x


class Command(BaseCommand):
    help = "Find the closest public car park to each route's start in OpenStreetMap."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=0, help="Max routes this run (0 = all).")
        parser.add_argument("--batch", type=int, default=40, help="Starts per Overpass query.")
        parser.add_argument("--pause", type=float, default=5.0, help="Seconds between queries.")
        parser.add_argument("--stale-days", type=int, default=120, help="Re-check routes older than this.")

    def handle(self, *args, **options):
        stale = timezone.now() - timedelta(days=options["stale_days"])
        routes = list(
            Route.objects.filter(Q(parking_checked_at__isnull=True) | Q(parking_checked_at__lt=stale))
            .order_by(F("parking_checked_at").asc(nulls_first=True), "id")
            .only("id", "start_point", "guide")[: options["limit"] or None]
        )
        done = found = failures = 0
        size = options["batch"]
        for i in range(0, len(routes), size):
            batch = routes[i : i + size]
            starts = [start_of(r) for r in batch]
            try:
                data = osm.fetch_overpass(parking.query(starts), timeout=120)
            except osm.OSMError as exc:
                failures += 1
                self.stdout.write(self.style.WARNING(f"  ✗ {exc}"))
                if failures >= 3:
                    self.stdout.write("Overpass keeps failing: a later run continues.")
                    break
                time.sleep(options["pause"] * 4)
                continue
            fresh_db_connection()
            now = timezone.now()
            for route, (lat, lng) in zip(batch, starts, strict=True):
                spot = parking.nearest(data, lat, lng)
                Route.objects.filter(pk=route.pk).update(parking=spot, parking_checked_at=now)
                done += 1
                found += bool(spot)
            time.sleep(options["pause"] if i + size < len(routes) else 0)
        self.stdout.write(self.style.SUCCESS(f"Parking: {done} routes checked, {found} with a car park."))
