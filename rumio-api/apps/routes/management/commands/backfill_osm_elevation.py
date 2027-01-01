"""Backfill elevation onto routes that were saved without any.

The OSM import is best-effort about elevation: if the Open-Meteo elevation API
is rate-limiting, routes are still imported but with a flat profile (so every
route looks "easy" and the elevation chart is empty). Re-running the import
won't fix those — it skips routes that already exist — so this command enriches
them in place (and likewise routes uploaded from a GPX with no altitude): it
looks up elevation along each stored track, recomputes the
elevation gain, profile and difficulty, and saves.

Targets only routes whose ``elevation_profile`` is still empty, so it never
re-processes a route that already has elevation (including legitimately flat
ones, whose profile is non-empty once filled). Bounded by ``--limit`` so it can
run on each boot and spread the API load across cold starts until done.

    python manage.py backfill_osm_elevation --limit 20
"""
from __future__ import annotations

import time

from django.core.management.base import BaseCommand

from apps.routes.management.commands.import_osm_routes import fresh_db_connection
from apps.routes.models import Route
from core import osm
from core.difficulty import calculate_difficulty
from core.gpx import build_gpx_track, parse_gpx
from core.times import estimate_minutes, is_estimate


class Command(BaseCommand):
    help = "Backfill elevation for routes (OSM imports and GPX uploads) saved without it."

    def add_arguments(self, parser):
        parser.add_argument(
            "--limit",
            type=int,
            default=20,
            help="Max routes to process this run (default: 20; 0 = all).",
        )
        parser.add_argument(
            "--cooldowns",
            type=int,
            default=0,
            help="When rate-limited, wait --cooldown seconds and retry up to this many times before stopping (default: 0 = stop at once).",
        )
        parser.add_argument("--cooldown", type=float, default=90.0)

    def handle(self, *args, **options):
        pending = Route.objects.filter(elevation_profile=[]).order_by("id")
        if options["limit"]:
            pending = pending[: options["limit"]]
        pending = list(pending)
        if not pending:
            self.stdout.write("No routes need elevation backfill.")
            return

        done, skipped = 0, 0
        cooldowns_left = options["cooldowns"]
        stopped = False
        for route in pending:
            coords = list(route.path.coords)
            while True:
                try:
                    elevations = osm.fetch_elevations(coords)
                    break
                except osm.OSMError as exc:
                    self.stdout.write(self.style.WARNING(f"  ✗ {route.title}: {exc}"))
                    if cooldowns_left <= 0:
                        stopped = True  # rate-limited again — let a later run retry
                        break
                    cooldowns_left -= 1
                    time.sleep(options["cooldown"])
            if stopped:
                break
            fresh_db_connection()
            if not any(e is not None for e in elevations):
                skipped += 1
                continue

            parsed = parse_gpx(build_gpx_track(route.title, coords, elevations))
            # Our own guess didn't know about the climb yet.
            guessed = is_estimate(route.duration_min, route.distance_km, route.elevation_gain_m, route.activity_type)
            route.elevation_gain_m = parsed.elevation_gain_m
            if guessed:
                route.duration_min = estimate_minutes(route.distance_km, route.elevation_gain_m, route.activity_type)
            route.elevation_profile = parsed.elevation_profile
            route.difficulty = calculate_difficulty(
                parsed.elevation_gain_m, parsed.distance_km
            )
            route.save(
                update_fields=["duration_min", "elevation_gain_m", "elevation_profile", "difficulty"]
            )
            done += 1
            self.stdout.write(f"  ✓ {route.title} (+{parsed.elevation_gain_m:.0f} m)")

        self.stdout.write(
            self.style.SUCCESS(f"Elevation backfill: {done} updated, {skipped} skipped.")
        )
