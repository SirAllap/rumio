"""Hide the junk among the routes imported from OpenStreetMap, and repair the rest.

Many imported "routes" were pieces: a relation whose ways don't all connect was
cut down to the piece around its first way (75 m "La Barqueta", a 0.4 km
"Perico Ruiz – Puente Roque" that went there and back), and urban bike-lane
stretches of 1–2 km. This re-reads every imported relation from Overpass and,
with the stitching the importer now uses (longest continuous track, small gaps
bridged):

* hides the route (``is_public = False``, nothing deleted) when it's shorter
  than the minimum for its activity or OSM only has broken pieces of it;
* rebuilds track, metrics and thumbnail when the better stitching gives a
  noticeably different track (and clears its dog data so it's recomputed).

Featured routes are reported, never hidden. Routes by people are not touched;
``--hide-demo`` also hides the seed_demo account's made-up routes.

    python manage.py clean_osm_routes                 # DRY RUN: report only
    python manage.py clean_osm_routes --apply
    python manage.py clean_osm_routes --apply --hide-demo --limit 200
"""
from __future__ import annotations

import re
import time
from collections import Counter

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.routes.management.commands.import_osm_routes import (
    GEOM_BATCH,
    IMPORT_USERNAME,
    fresh_db_connection,
)
from apps.routes.management.commands.import_osm_routes import (
    Command as ImportCommand,
)
from apps.routes.models import Route
from apps.routes.serializers import attach_track_thumbnail
from core import osm

DEMO_USERNAME = "rumio_demo"
OSM_FILE_RE = re.compile(r"osm-(\d+)")
# Rebuild the track when the new one differs in length by more than this.
REBUILD_DIFF = 0.05


def relation_id(route: Route) -> int | None:
    match = OSM_FILE_RE.search(route.gpx_file.name or "") if route.gpx_file else None
    return int(match.group(1)) if match else None


class Command(BaseCommand):
    help = "Hide fragment/broken OSM routes and repair badly stitched ones."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write changes (default: dry run).")
        parser.add_argument("--limit", type=int, default=0, help="Max routes to check (0 = all).")
        parser.add_argument("--hide-demo", action="store_true", help="Also hide the demo account's routes.")
        parser.add_argument("--no-elevation", action="store_true")
        parser.add_argument("--pause", type=float, default=2.0, help="Seconds between Overpass batches.")

    def handle(self, *args, **options):
        apply = options["apply"]
        stats: Counter = Counter()
        importer = ImportCommand(stdout=self.stdout, stderr=self.stderr)

        if options["hide_demo"]:
            demo = Route.objects.filter(user__username=DEMO_USERNAME, is_public=True)
            n = demo.count()
            if apply:
                demo.update(is_public=False)
            stats["demo hidden"] = n
            self.stdout.write(f"Demo routes hidden: {n}")

        routes = list(
            Route.objects.filter(user__username=IMPORT_USERNAME, is_public=True).order_by("id")
        )
        if options["limit"]:
            routes = routes[: options["limit"]]
        by_relation: dict[int, list[Route]] = {}
        for route in routes:
            rid = relation_id(route)
            if rid is None:
                # Can't re-read it: judge it by its stored length alone.
                self._judge(route, osm.quality_problem(route.activity_type, route.distance_km), apply, stats)
            else:
                by_relation.setdefault(rid, []).append(route)

        ids = list(by_relation)
        self.stdout.write(f"Checking {len(ids)} relation(s) against OpenStreetMap…")
        for start in range(0, len(ids), GEOM_BATCH):
            batch = ids[start : start + GEOM_BATCH]
            try:
                fresh = osm.relations_from_overpass(
                    osm.fetch_overpass(osm.build_overpass_geom_query(batch))
                )
            except osm.OSMError as exc:
                stats["batches failed"] += 1
                self.stdout.write(self.style.WARNING(f"  batch failed: {exc}"))
                continue
            fresh_db_connection()
            found = {r.osm_id: r for r in fresh}
            for rid in batch:
                for route in by_relation[rid]:
                    self._check(route, found.get(rid), importer, options, apply, stats)
            if options["pause"]:
                time.sleep(options["pause"])

        summary = ", ".join(f"{k}: {v}" for k, v in sorted(stats.items())) or "nothing to do"
        prefix = "" if apply else "DRY RUN — "
        self.stdout.write(self.style.SUCCESS(f"{prefix}Route clean-up: {summary}"))

    def _judge(self, route, problem, apply, stats) -> bool:
        """Hide ``route`` if it has a problem. True when it was (or would be) hidden."""
        if not problem:
            return False
        if route.featured_rank is not None:
            stats["featured kept"] += 1
            self.stdout.write(f"  ! featured #{route.id} {route.title}: {problem} (kept)")
            return False
        stats["hidden"] += 1
        self.stdout.write(f"  – #{route.id} {route.title}: {problem}")
        if apply:
            Route.objects.filter(pk=route.pk).update(is_public=False)
        return True

    def _check(self, route, fresh, importer, options, apply, stats):
        if fresh is None:
            # Deleted or renamed in OSM: keep what we have if it's decent.
            stats["not in OSM any more"] += 1
            self._judge(route, osm.quality_problem(route.activity_type, route.distance_km), apply, stats)
            return
        fresh.activity_type = route.activity_type
        problem = osm.quality_problem(route.activity_type, fresh.length_km, fresh.coverage)
        if self._judge(route, problem, apply, stats):
            return
        old = route.distance_km or 0
        new = fresh.length_km
        if old and abs(new - old) / old <= REBUILD_DIFF:
            stats["fine"] += 1
            return
        stats["rebuilt"] += 1
        self.stdout.write(f"  ↻ #{route.id} {route.title}: {old:.2f} → {new:.2f} km")
        if not apply:
            return
        try:
            with transaction.atomic():
                fields, gpx, coords = importer.route_fields(fresh, options["no_elevation"])
                # Keep the title and description people already know.
                fields.pop("title")
                fields.pop("description")
                for key, value in fields.items():
                    setattr(route, key, value)
                route.province = ""  # recomputed from the new start on save
                route.dog_checked_at = None
                route.gpx_file = SimpleUploadedFile(
                    f"osm-{fresh.osm_id}.gpx", gpx.encode(), content_type="application/gpx+xml"
                )
                route.save()
                attach_track_thumbnail(route, coords)
        except Exception as exc:  # noqa: BLE001
            stats["rebuild failed"] += 1
            self.stdout.write(self.style.WARNING(f"    rebuild failed: {exc}"))
