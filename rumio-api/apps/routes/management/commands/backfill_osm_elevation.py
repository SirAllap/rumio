"""Backfill elevation onto already-imported OpenStreetMap routes.

The OSM import is best-effort about elevation: if the Open-Meteo elevation API
is rate-limiting, routes are still imported but with a flat profile (so every
route looks "easy" and the elevation chart is empty). Re-running the import
won't fix those — it skips routes that already exist — so this command enriches
them in place: it looks up elevation along each stored track, recomputes the
elevation gain, profile and difficulty, and saves.

Targets only routes whose ``elevation_profile`` is still empty, so it never
re-processes a route that already has elevation (including legitimately flat
ones, whose profile is non-empty once filled). Bounded by ``--limit`` so it can
run on each boot and spread the API load across cold starts until done.

    python manage.py backfill_osm_elevation --limit 20
"""
from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.routes.models import Route
from core import osm
from core.difficulty import calculate_difficulty
from core.gpx import build_gpx_track, parse_gpx

from .import_osm_routes import IMPORT_USERNAME

User = get_user_model()


class Command(BaseCommand):
    help = "Backfill elevation for OpenStreetMap routes imported without it."

    def add_arguments(self, parser):
        parser.add_argument(
            "--limit",
            type=int,
            default=20,
            help="Max routes to process this run (default: 20).",
        )

    def handle(self, *args, **options):
        owner = User.objects.filter(username=IMPORT_USERNAME).first()
        if owner is None:
            self.stdout.write("No OpenStreetMap account — nothing to backfill.")
            return

        pending = Route.objects.filter(user=owner, elevation_profile=[]).order_by(
            "id"
        )[: options["limit"]]
        if not pending:
            self.stdout.write("No routes need elevation backfill.")
            return

        done, skipped = 0, 0
        for route in pending:
            coords = list(route.path.coords)
            try:
                elevations = osm.fetch_elevations(coords)
            except osm.OSMError as exc:
                self.stdout.write(self.style.WARNING(f"  ✗ {route.title}: {exc}"))
                break  # rate-limited again — stop and let a later run retry
            if not any(e is not None for e in elevations):
                skipped += 1
                continue

            parsed = parse_gpx(build_gpx_track(route.title, coords, elevations))
            route.elevation_gain_m = parsed.elevation_gain_m
            route.elevation_profile = parsed.elevation_profile
            route.difficulty = calculate_difficulty(
                parsed.elevation_gain_m, parsed.distance_km
            )
            route.save(
                update_fields=["elevation_gain_m", "elevation_profile", "difficulty"]
            )
            done += 1
            self.stdout.write(f"  ✓ {route.title} (+{parsed.elevation_gain_m:.0f} m)")

        self.stdout.write(
            self.style.SUCCESS(f"Elevation backfill: {done} updated, {skipped} skipped.")
        )
