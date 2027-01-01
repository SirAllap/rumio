"""Give every route its climb and altitude profile.

By default, the routes saved without any (an import or a GPX with no altitude).
``--imported`` also works out again the ones imported from OpenStreetMap, whose
stored climb may come from an older, noisier method. Routes people uploaded
with their own altitude are never touched.

    python manage.py backfill_elevation                     # the missing ones
    python manage.py backfill_elevation --imported --limit 0
"""
from __future__ import annotations

from django.contrib.gis.geos import LineString, Point
from django.core.management.base import BaseCommand
from django.db.models import Q

from apps.routes.management.commands.import_osm_routes import IMPORT_USERNAME, fresh_db_connection
from apps.routes.models import Route
from core import terrain
from core.difficulty import calculate_difficulty
from core.poi_photos import distance_m
from core.provinces import province_for_point
from core.times import estimate_minutes, is_estimate

#: This many in a row means the service is down, not a bad track.
GIVE_UP_AFTER = 5
#: The guide's start is this close (km) to an end of the track: that end is it.
AT_THE_END_KM = 1.0


def runs_backwards(route: Route) -> bool:
    """Does the track end where its guide says the walk starts?"""
    start = (route.guide or {}).get("start") or {}
    if start.get("lat") is None or start.get("lng") is None:
        return False
    lng, lat = float(start["lng"]), float(start["lat"])
    first, last = (distance_m(lat, lng, p[1], p[0]) / 1000 for p in (route.path[0], route.path[-1]))
    return last <= AT_THE_END_KM < first


def turn_round(route: Route) -> dict:
    """The fields of the same track walked the other way, from its real start."""
    coords = list(reversed(route.path.coords))
    return {
        "path": LineString(coords, srid=4326),
        "start_point": Point(coords[0][:2], srid=4326),
        "province": province_for_point(*coords[0][:2]) or route.province,
        # Worked out from the start or along the way: again on the next run.
        "parking": {},
        "parking_checked_at": None,
        "dog_checked_at": None,
    }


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
            route = Route.objects.select_related("user").get(pk=pk)
            turned = turn_round(route) if route.user.username == IMPORT_USERNAME and runs_backwards(route) else {}
            try:
                found = terrain.climb(
                    (turned.get("path") or route.path).coords,
                    window=terrain.RAIL_WINDOW if terrain.is_rail_trail(route.title) else terrain.WINDOW,
                )
            except terrain.TerrainError as exc:
                failed += 1
                in_a_row += 1
                self.stdout.write(self.style.WARNING(f"  ✗ #{pk} {route.title}: {exc}"))
                if in_a_row >= GIVE_UP_AFTER:
                    break
                continue
            in_a_row = 0
            # People upload a track the way they walked it; an import runs any way.
            # Except with a guide for a walk done one way only: there the way is known.
            imported = route.user.username == IMPORT_USERNAME
            known_way = bool((route.guide or {}).get("one_way"))
            climb = found.hardest_m if imported and not known_way else found.gain_m
            old, minutes = route.elevation_gain_m, route.duration_min
            # Our own guess of the time didn't know the climb; a real one stays.
            if is_estimate(minutes, route.distance_km, old, route.activity_type):
                minutes = estimate_minutes(route.distance_km, climb, route.activity_type)
            if not options["dry_run"]:
                fresh_db_connection()
                # update(): no side effects of save(), and nothing else written back.
                Route.objects.filter(pk=pk).update(
                    elevation_gain_m=climb,
                    elevation_profile=found.profile,
                    duration_min=minutes,
                    difficulty=calculate_difficulty(climb, route.distance_km),
                    **turned,
                )
            done += 1
            self.stdout.write(f"  ✓ #{pk} {route.title}: +{old:.0f} → +{climb:.0f} m{' (turned round)' if turned else ''}")
        self.stdout.write(self.style.SUCCESS(f"Elevation: {done} updated, {failed} failed."))
