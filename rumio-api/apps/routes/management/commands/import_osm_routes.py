"""Import real outdoor routes from OpenStreetMap so the app launches with data.

OSM route relations are free to reuse under the ODbL (with attribution), unlike
the consumer route apps whose terms forbid it. This command fetches relations
for a region, stitches their geometry into tracks, optionally enriches elevation
from Open-Meteo, then runs each track through Rumio's existing GPX/metrics
pipeline so distance, elevation gain, difficulty, route type and the thumbnail
are computed exactly as they are for a user upload.

Imported routes are owned by a dedicated "OpenStreetMap" account and carry an
attribution line, so the credit ODbL requires is visible on every route card.

    # By a named region preset
    python manage.py import_osm_routes --region andalucia --limit 40

    # By an explicit bounding box (west,south,east,north — Rumio's ordering)
    python manage.py import_osm_routes --bbox -5.9,37.3,-5.8,37.4

    # Preview without writing, or skip the elevation lookup
    python manage.py import_osm_routes --region madrid --dry-run
    python manage.py import_osm_routes --region spain --no-elevation

Idempotent: a route with the same owner and title is skipped, so re-running
tops up new routes without duplicating existing ones.
"""
from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from apps.routes.models import Route
from apps.routes.serializers import attach_track_thumbnail
from core import osm
from core.difficulty import calculate_difficulty
from core.geo import classify_route_type
from core.gpx import build_gpx_track, parse_gpx
from core.regions import region_for_point
from core.times import estimate_minutes

User = get_user_model()

IMPORT_USERNAME = "openstreetmap"
IMPORT_DISPLAY_NAME = "OpenStreetMap"
IMPORT_EMAIL = "osm-import@rumio.app"


# Relations whose geometry is fetched (and imported) per Overpass request.
GEOM_BATCH = 20


def fresh_db_connection():
    """Drop the DB connection so the next query reconnects.

    Overpass queries can take minutes and hosted Postgres (Neon) closes idle
    connections meanwhile ("SSL connection has been closed unexpectedly"),
    which used to abort a whole province. Reconnecting costs a few ms. Never
    inside a transaction (e.g. tests): closing there would break it.
    """
    if not connection.in_atomic_block:
        connection.close()


# Consecutive elevation failures after which an import stops asking for altitude.
ELEVATION_GIVE_UP_AFTER = 3


class Command(BaseCommand):
    help = "Import real public routes from OpenStreetMap (ODbL) for a region."

    def add_arguments(self, parser):
        target = parser.add_mutually_exclusive_group(required=True)
        target.add_argument(
            "--region",
            choices=sorted(osm.REGION_BBOXES),
            help="A named bounding-box preset.",
        )
        target.add_argument(
            "--bbox",
            help="Explicit bounding box 'west,south,east,north' (lng,lat order).",
        )
        parser.add_argument(
            "--limit",
            type=int,
            default=25,
            help="Maximum number of routes to import (default: 25).",
        )
        parser.add_argument(
            "--add",
            type=int,
            default=0,
            metavar="N",
            help="Import up to N NEW routes in this area, however many the "
            "OpenStreetMap account already has (instead of topping the total "
            "up to --limit). Used to fill region after region.",
        )
        parser.add_argument(
            "--activities",
            help="Comma-separated OSM route values to include "
            f"(default: all of {', '.join(osm.ACTIVITY_BY_OSM_ROUTE)}).",
        )
        parser.add_argument(
            "--no-elevation",
            action="store_true",
            help="Skip the Open-Meteo elevation lookup (faster; flatter metrics).",
        )
        parser.add_argument(
            "--skip-if-populated",
            type=int,
            default=0,
            metavar="N",
            help="Exit before any network call when the OpenStreetMap account "
            "already owns at least N routes. Used on boot so cold starts don't "
            "re-query Overpass once the app is seeded (0 disables the guard).",
        )
        parser.add_argument(
            "--overpass-endpoint",
            default=None,
            help="Use a single Overpass endpoint instead of the built-in "
            "mirror list (which is tried in order, with retries on 429).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Fetch and report what would be imported without writing.",
        )

    def handle(self, *args, **options):
        bbox = self._resolve_bbox(options)
        route_values = self._resolve_activities(options.get("activities"))

        dry_run = options["dry_run"]
        # Don't create the import account on a dry run (it writes nothing).
        owner = None if dry_run else self._get_import_user()
        threshold = options["skip_if_populated"]
        if owner is not None and threshold and owner.routes.count() >= threshold:
            self.stdout.write(
                f"OpenStreetMap account already has ≥{threshold} routes — "
                "skipping import."
            )
            return

        endpoint = options["overpass_endpoint"]
        try:
            # Phase 1: cheap metadata (no geometry) for every relation in the
            # region, so we can balance/select without loading a region-sized
            # blob into memory (that OOMs small instances).
            self.stdout.write("Querying Overpass for route relations…")
            meta_query = osm.build_overpass_query(bbox, route_values=route_values)
            metas = osm.relations_meta_from_overpass(
                osm.fetch_overpass(meta_query, endpoint=endpoint)
            )
        except osm.OSMError as exc:
            raise CommandError(str(exc)) from exc
        if not metas:
            self.stdout.write(self.style.WARNING("No route relations found."))
            return

        # Resume where a previous (interrupted) run stopped: leave out routes
        # already imported and only top up to --limit.
        want = options["add"] or options["limit"]
        if owner is not None:
            existing = set(owner.routes.values_list("title", flat=True))
            metas = [m for m in metas if m.name[:200] not in existing]
            if not options["add"]:
                want = max(0, options["limit"] - len(existing))
        if want == 0 or not metas:
            self.stdout.write("Nothing new to import.")
            return

        # Balanced spread across activity types so every filter has content.
        selected = osm.interleave_by_activity(metas, want)
        self.stdout.write(f"Importing {len(selected)} route(s) in batches of {GEOM_BATCH}…")

        created, skipped, failed = 0, 0, 0
        # Phase 2: geometry in small batches, each imported (and committed)
        # before the next is fetched. One giant query for hundreds of routes
        # times out or runs out of memory, and a free instance can be stopped
        # at any time — this way every finished batch is kept.
        for start in range(0, len(selected), GEOM_BATCH):
            batch = selected[start : start + GEOM_BATCH]
            try:
                geom_query = osm.build_overpass_geom_query([m.osm_id for m in batch])
                candidates = osm.relations_from_overpass(
                    osm.fetch_overpass(geom_query, endpoint=endpoint)
                )
            except osm.OSMError as exc:
                failed += len(batch)
                self.stdout.write(self.style.WARNING(f"  batch skipped: {exc}"))
                continue

            fresh_db_connection()
            if dry_run:
                for route in candidates:
                    problem = osm.quality_problem(route.activity_type, route.length_km, route.coverage)
                    self.stdout.write(
                        f"  • [{route.activity_type}] {route.name} "
                        f"({len(route.coords)} pts){f' — skip: {problem}' if problem else ''}"
                    )
                continue

            for route in candidates:
                if Route.objects.filter(user=owner, title=route.name[:200]).exists():
                    skipped += 1
                    continue
                problem = osm.quality_problem(route.activity_type, route.length_km, route.coverage)
                if problem:
                    # Fragments and broken relations make "routes" of 75 m.
                    skipped += 1
                    self.stdout.write(f"  – {route.name}: {problem}")
                    continue
                try:
                    with transaction.atomic():
                        self._import_one(owner, route, options["no_elevation"])
                    created += 1
                    self.stdout.write(f"  ✓ {route.name}")
                except Exception as exc:  # noqa: BLE001
                    # An unattended import over messy real-world OSM data must
                    # not let one bad record abort the whole batch — atomic()
                    # rolls back just this route, and we move on.
                    failed += 1
                    self.stdout.write(self.style.WARNING(f"  ✗ {route.name}: {exc}"))
            self.stdout.write(f"  … {created} imported so far")

        if dry_run:
            self.stdout.write(self.style.SUCCESS("Dry run — nothing written."))
            return
        self.stdout.write(
            self.style.SUCCESS(
                f"Done: {created} imported, {skipped} skipped (already present), "
                f"{failed} failed."
            )
        )

    # -- helpers -----------------------------------------------------------

    def _resolve_bbox(self, options):
        if options.get("region"):
            return osm.REGION_BBOXES[options["region"]]
        try:
            west, south, east, north = (float(v) for v in options["bbox"].split(","))
        except ValueError as exc:
            raise CommandError(
                "--bbox must be four numbers 'west,south,east,north'."
            ) from exc
        if west >= east or south >= north:
            raise CommandError("--bbox must have west<east and south<north.")
        return (west, south, east, north)

    def _resolve_activities(self, raw):
        if not raw:
            return None
        values = [v.strip() for v in raw.split(",") if v.strip()]
        unknown = [v for v in values if v not in osm.ACTIVITY_BY_OSM_ROUTE]
        if unknown:
            raise CommandError(
                f"Unknown activities: {', '.join(unknown)}. "
                f"Choose from {', '.join(osm.ACTIVITY_BY_OSM_ROUTE)}."
            )
        return values

    def _get_import_user(self):
        user, created = User.objects.get_or_create(
            username=IMPORT_USERNAME,
            defaults={"name": IMPORT_DISPLAY_NAME, "email": IMPORT_EMAIL},
        )
        if created:
            user.set_unusable_password()
            user.save()
        return user

    def _import_one(self, owner, osm_route, no_elevation):
        fields, gpx, coords = self.route_fields(osm_route, no_elevation)
        route = Route.objects.create(
            user=owner,
            **fields,
            gpx_file=SimpleUploadedFile(
                # Keep the upload name filesystem-safe (names contain "/", etc.).
                f"osm-{osm_route.osm_id}.gpx",
                gpx.encode(),
                content_type="application/gpx+xml",
            ),
            is_public=True,
        )
        attach_track_thumbnail(route, coords)
        return route

    def route_fields(self, osm_route, no_elevation):
        """Everything a Route needs from an OSM relation: (fields, gpx, track)."""
        coords = osm_route.coords
        elevations = None
        failures = getattr(self, "_elevation_failures", 0)
        if not no_elevation and failures < ELEVATION_GIVE_UP_AFTER:
            try:
                elevations = osm.fetch_elevations(coords)
                self._elevation_failures = 0
            except osm.OSMError as exc:
                # Elevation is best-effort; metrics still work without it.
                self._elevation_failures = failures + 1
                self.stdout.write(
                    self.style.WARNING(
                        f"    (no elevation for {osm_route.name}: {exc})"
                    )
                )
                if self._elevation_failures >= ELEVATION_GIVE_UP_AFTER:
                    # The elevation API is rate-limiting us: each further try
                    # waits ~90 s for nothing. Import the rest without
                    # altitude (backfill_osm_elevation fills it in later).
                    self.stdout.write(
                        self.style.WARNING(
                            "    elevation service keeps failing — importing the "
                            "rest without altitude (backfill later)"
                        )
                    )

        # Title is a CharField(max_length=200); real OSM names can exceed it.
        title = osm_route.name[:200]
        gpx = build_gpx_track(title, coords, elevations=elevations)
        parsed = parse_gpx(gpx)
        # Prefer the route's own OSM description; fall back to a generated line.
        intro = osm_route.description or (
            f"A {osm_route.activity_type.replace('_', ' ')} route — {title}."
        )
        description = f"{intro[:1500]}\n\n{osm.ATTRIBUTION}"
        fields = {
            "title": title,
            "description": description,
            "activity_type": osm_route.activity_type,
            "difficulty": calculate_difficulty(
                parsed.elevation_gain_m, parsed.distance_km
            ),
            "route_type": classify_route_type(list(parsed.path.coords)),
            "region": region_for_point(*parsed.path.coords[0]),
            "tags": osm_route.tags,
            "distance_km": parsed.distance_km,
            "elevation_gain_m": parsed.elevation_gain_m,
            "duration_min": estimate_minutes(
                parsed.distance_km, parsed.elevation_gain_m, osm_route.activity_type
            ),
            "elevation_profile": parsed.elevation_profile,
            "path": parsed.path,
            "start_point": parsed.start_point,
            "bbox": parsed.bbox,
        }
        return fields, gpx, list(parsed.path.coords)
