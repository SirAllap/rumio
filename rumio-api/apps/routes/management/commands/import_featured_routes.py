"""Import (or mark) a curated list of emblematic routes as featured.

Each entry in the JSON list has a display ``name``, a ``match`` regex for the
OpenStreetMap route relation's name, a ``bbox`` (west, south, east, north)
to search in and a Spanish ``blurb``. For each one the best matching
hiking/foot relation is fetched from Overpass and imported like
``import_osm_routes`` does (track, metrics, altitude, thumbnail), or — if it
was already imported — just marked. ``featured_rank`` follows list order.

    python manage.py import_featured_routes                       # Andalucía list
    python manage.py import_featured_routes --file path.json --dry-run
"""
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.routes.management.commands.import_osm_routes import (
    Command as ImportCommand,
)
from apps.routes.management.commands.import_osm_routes import fresh_db_connection
from apps.routes.models import Route
from core import osm

DEFAULT_FILE = Path(__file__).resolve().parents[4] / "core" / "data" / "featured_andalucia.json"


def _search_query(match: str, bbox) -> str:
    west, south, east, north = bbox
    pattern = match.replace('"', "")
    return (
        "[out:json][timeout:60];\n"
        f'relation["type"="route"]["route"~"^(hiking|foot|walking)$"]["name"~"{pattern}",i]'
        f"({south},{west},{north},{east});\n"
        "out tags;"
    )


# A featured match shorter than this is a link path or a fragment, not the trail.
DEFAULT_MIN_KM = 2.0
MAX_CANDIDATES = 5


class Command(BaseCommand):
    help = "Import / mark the curated emblematic routes (featured_rank)."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(DEFAULT_FILE))
        parser.add_argument("--no-elevation", action="store_true")
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        entries = json.loads(Path(options["file"]).read_text(encoding="utf-8"))
        importer = ImportCommand(stdout=self.stdout, stderr=self.stderr)
        owner = None if options["dry_run"] else importer._get_import_user()
        found = missing = 0
        if not options["dry_run"]:
            # The list is the source of truth: routes dropped from it stop
            # being featured (they're marked again below if still listed).
            Route.objects.filter(featured_rank__isnull=False).update(
                featured_rank=None, featured_blurb=""
            )
        for rank, entry in enumerate(entries, start=1):
            name = entry["name"]
            try:
                metas = osm.relations_meta_from_overpass(
                    osm.fetch_overpass(_search_query(entry["match"], entry["bbox"]))
                )
            except osm.OSMError as exc:
                self.stdout.write(self.style.WARNING(f"  ✗ {name}: {exc}"))
                missing += 1
                continue
            if not metas:
                self.stdout.write(self.style.WARNING(f"  ✗ {name}: no route relation found"))
                missing += 1
                continue
            # The Overpass call can take minutes; a hosted Postgres (Neon) drops
            # idle connections meanwhile, so reconnect before touching the DB.
            fresh_db_connection()
            if options["dry_run"]:
                for meta in metas[:MAX_CANDIDATES]:
                    self.stdout.write(f"  • {name} → OSM {meta.osm_id} «{meta.name}»")
                found += 1
                continue
            # Several relations can match (a short link path, a stage…): take the
            # first one that is long enough to be the actual trail.
            min_km = float(entry.get("min_km", DEFAULT_MIN_KM))
            route = None
            for meta in metas[:MAX_CANDIDATES]:
                candidate = self._route_for(owner, importer, meta, name, options)
                if candidate is not None and candidate.distance_km >= min_km:
                    route = candidate
                    break
                if candidate is not None:
                    self.stdout.write(
                        f"    skipped «{candidate.title}» ({candidate.distance_km:.1f} km < {min_km} km)"
                    )
            if route is None:
                self.stdout.write(self.style.WARNING(f"  ✗ {name}: no long-enough route found"))
                missing += 1
                continue
            route.featured_rank = rank
            route.featured_blurb = entry.get("blurb", "")
            route.save(update_fields=["featured_rank", "featured_blurb"])
            found += 1
            self.stdout.write(f"  ★ {name} → «{route.title}» ({route.distance_km:.1f} km)")
        self.stdout.write(self.style.SUCCESS(f"Featured: {found}, not found: {missing}."))

    def _route_for(self, owner, importer, meta, name, options):
        """The imported Route for an OSM relation, importing it if needed."""
        route = Route.objects.filter(user=owner, title=meta.name[:200]).first()
        if route is not None:
            return route
        try:
            geo = osm.relations_from_overpass(
                osm.fetch_overpass(osm.build_overpass_geom_query([meta.osm_id]))
            )
        except osm.OSMError as exc:
            self.stdout.write(self.style.WARNING(f"    {name}: {exc}"))
            return None
        fresh_db_connection()
        if not geo:
            return None
        with transaction.atomic():
            importer._import_one(owner, geo[0], options["no_elevation"])
        return Route.objects.filter(user=owner, title=geo[0].name[:200]).first()
