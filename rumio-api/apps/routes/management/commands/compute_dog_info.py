"""Work out, from OpenStreetMap, what each route means for dogs.

Fills ``Route.dog_info`` and the indexed flags Explore filters on ("con agua",
"con sombra", "sin pasos canadienses", "perros permitidos"). The same facts the
app shows on a route's "Con tus perros" card (core/dogs.py mirrors its query).

Routes never checked go first (emblematic ones before the rest), then those
checked longest ago. Overpass is slow and rate-limited, so it pauses between
routes and stops on repeated failures; a later run carries on.

    python manage.py compute_dog_info --limit 200 --pause 5
"""
from __future__ import annotations

import time
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import F, Q
from django.utils import timezone

from apps.routes.management.commands.import_osm_routes import fresh_db_connection
from apps.routes.models import Route
from core import dogs, osm


class Command(BaseCommand):
    help = "Compute dog facts (water, shade, cattle grids, bans) for routes from OpenStreetMap."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=100, help="Max routes this run (0 = all).")
        parser.add_argument("--pause", type=float, default=5.0, help="Seconds between Overpass queries.")
        parser.add_argument("--stale-days", type=int, default=120, help="Re-check routes older than this.")
        parser.add_argument("--max-failures", type=int, default=5, help="Stop after this many failures in a row.")
        parser.add_argument("--route", type=int, action="append", help="Only these route ids (repeatable).")

    def handle(self, *args, **options):
        stale = timezone.now() - timedelta(days=options["stale_days"])
        qs = Route.objects.all()
        if options["route"]:
            qs = qs.filter(pk__in=options["route"])
        else:
            qs = qs.filter(Q(dog_checked_at__isnull=True) | Q(dog_checked_at__lt=stale))
        qs = qs.order_by(
            F("dog_checked_at").asc(nulls_first=True),
            F("featured_rank").asc(nulls_last=True),
            "id",
        ).only("id", "title", "path")
        ids = list(qs.values_list("id", flat=True)[: options["limit"] or None])
        if not ids:
            self.stdout.write("No routes need dog info.")
            return

        done = failed = in_a_row = 0
        for n, pk in enumerate(ids):
            route = Route.objects.only("id", "title", "path").get(pk=pk)
            coords = list(route.path.coords)
            try:
                summary = dogs.dog_info_for(coords, timeout=120, max_attempts=2)
            except osm.OSMError as exc:
                failed += 1
                in_a_row += 1
                self.stdout.write(self.style.WARNING(f"  ✗ {route.title}: {exc}"))
                if in_a_row >= options["max_failures"]:
                    self.stdout.write(self.style.WARNING("Overpass keeps failing — stopping; a later run continues."))
                    break
                time.sleep(options["pause"] * 4)
                continue
            in_a_row = 0
            fresh_db_connection()
            Route.objects.filter(pk=pk).update(
                dog_info={**summary, "source": "batch"},
                dog_checked_at=timezone.now(),
                **dogs.flags(summary),
            )
            done += 1
            marks = "".join(
                m
                for m, on in (
                    ("💧", summary["water_km"] or summary["river_km"] >= 0.2),
                    ("🌲", summary["shade"]),
                    (f"🐄×{summary['carry']}", summary["carry"]),
                    ("🚫", summary["banned"]),
                )
                if on
            )
            self.stdout.write(f"  ✓ {route.title} {marks}")
            if n < len(ids) - 1:
                time.sleep(options["pause"])

        self.stdout.write(self.style.SUCCESS(f"Dog info: {done} routes updated, {failed} failed."))
