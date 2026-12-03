"""Re-render route card thumbnails that have no map behind the track.

Routes imported where ``THUMBNAIL_TILES`` was off (e.g. the GitHub Actions
import) got the plain fallback image: a green line on a flat background, with
no idea of where the route is. This re-renders them over real map tiles
(``MAP_TILE_URL``; the Thunderforest *outdoors* style also shows relief and
contour lines). Routes whose thumbnail already has a map are left alone, so
it's safe to re-run until everything is done.

    THUMBNAIL_TILES=true python manage.py regenerate_thumbnails --limit 200
"""
from __future__ import annotations

import time

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError

from apps.routes.management.commands.import_osm_routes import fresh_db_connection
from apps.routes.models import Route
from core.thumbnail import is_plain_thumbnail, render_track_thumbnail


class Command(BaseCommand):
    help = "Re-render plain (map-less) route thumbnails over real map tiles."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=200, help="Max thumbnails to re-render (0 = no limit).")
        parser.add_argument("--pause", type=float, default=0.3, help="Seconds to wait between routes (be kind to the tile server).")

    def handle(self, *args, **options):
        if not settings.THUMBNAIL_TILES:
            raise CommandError("Set THUMBNAIL_TILES=true, otherwise the new images would be plain again.")
        limit = options["limit"]
        done = checked = failed = 0
        for route_id in Route.objects.order_by("id").values_list("id", flat=True):
            if limit and done >= limit:
                break
            route = Route.objects.filter(id=route_id).first()
            if route is None or not route.path:
                continue
            checked += 1
            if route.thumbnail:
                try:
                    with route.thumbnail.open("rb") as fh:
                        if not is_plain_thumbnail(fh.read()):
                            continue
                except Exception:
                    pass  # missing file: render a new one
            png = render_track_thumbnail(list(route.path.coords))
            if png is None or is_plain_thumbnail(png):
                failed += 1  # tiles unreachable: keep the old one, retry next run
                self.stdout.write(self.style.WARNING(f"  ✗ {route.title}: tiles unavailable"))
                if failed >= 10 and done == 0:
                    raise CommandError("Map tiles keep failing — check MAP_TILE_URL.")
                continue
            old = route.thumbnail.name if route.thumbnail else None
            route.thumbnail.save(f"route-{route.pk}.png", ContentFile(png), save=True)
            if old and old != route.thumbnail.name:
                route.thumbnail.storage.delete(old)
            done += 1
            self.stdout.write(f"  ✓ {route.title}")
            fresh_db_connection()
            time.sleep(options["pause"])
        self.stdout.write(
            self.style.SUCCESS(f"Thumbnails: {done} re-rendered, {failed} failed, {checked} checked.")
        )
