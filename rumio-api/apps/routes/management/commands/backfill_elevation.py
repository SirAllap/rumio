"""Give every route its climb and altitude profile.

By default, the routes saved without any (an import or a GPX with no altitude).
``--imported`` also works out again the ones imported from OpenStreetMap, whose
stored climb may come from an older, noisier method. Routes people uploaded
with their own altitude are never touched.

    python manage.py backfill_elevation                     # the missing ones
    python manage.py backfill_elevation --imported --limit 0
"""
from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db.models import Q

from apps.routes.management.commands.import_osm_routes import IMPORT_USERNAME, fresh_db_connection
from apps.routes.models import Route
from core import terrain
from core.difficulty import calculate_difficulty
from core.times import estimate_minutes, is_estimate

#: This many in a row means the service is down, not a bad track.
GIVE_UP_AFTER = 5


class Command(BaseCommand):
    help = "Fill in the climb of routes saved without it."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=20, help="Max routes this run (0 = all).")
        parser.add_argument("--imported", action="store_true", help="Also redo the OpenStreetMap imports.")
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        which = Q(elevation_profile=[])
        if options["imported"]:
            which |= Q(user__username=IMPORT_USERNAME)
        ids = list(Route.objects.filter(which).order_by("id").values_list("id", flat=True))
        if options["limit"]:
            ids = ids[: options["limit"]]

        done = failed = in_a_row = 0
        for pk in ids:
            route = Route.objects.get(pk=pk)
            try:
                found = terrain.climb(route.path.coords)
            except terrain.TerrainError as exc:
                failed += 1
                in_a_row += 1
                self.stdout.write(self.style.WARNING(f"  ✗ #{pk} {route.title}: {exc}"))
                if in_a_row >= GIVE_UP_AFTER:
                    break
                continue
            in_a_row = 0
            old, minutes = route.elevation_gain_m, route.duration_min
            # Our own guess of the time didn't know the climb; a real one stays.
            if is_estimate(minutes, route.distance_km, old, route.activity_type):
                minutes = estimate_minutes(route.distance_km, found.gain_m, route.activity_type)
            if not options["dry_run"]:
                fresh_db_connection()
                # update(): no side effects of save(), and nothing else written back.
                Route.objects.filter(pk=pk).update(
                    elevation_gain_m=found.gain_m,
                    elevation_profile=found.profile,
                    duration_min=minutes,
                    difficulty=calculate_difficulty(found.gain_m, route.distance_km),
                )
            done += 1
            self.stdout.write(f"  ✓ #{pk} {route.title}: +{old:.0f} → +{found.gain_m:.0f} m")
        self.stdout.write(self.style.SUCCESS(f"Elevation: {done} updated, {failed} failed."))
