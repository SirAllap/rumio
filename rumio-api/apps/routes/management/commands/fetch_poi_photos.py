"""Find photos on the internet for routes' points of interest.

For each waypoint: free photos geotagged right there on Wikimedia Commons
(stored with author and licence) and, when the point is a real named place, its
Google Maps place id (the app shows that place's photos live). See
core/poi_photos.py.

Points never checked go first, then those checked longest ago. Commons and
Google rate-limit, so it pauses between points and stops after repeated
failures; a later run carries on.

    python manage.py fetch_poi_photos --limit 500
    python manage.py fetch_poi_photos --title "Salto del Lobo" --force
"""
from __future__ import annotations

import os
import time
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import F
from django.utils import timezone

from apps.routes.models import Waypoint
from core import poi_photos


class Command(BaseCommand):
    help = "Find free photos (Wikimedia Commons) and Google places for points of interest."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=300, help="Max points this run (0 = all).")
        parser.add_argument("--pause", type=float, default=1.5, help="Seconds between points.")
        parser.add_argument("--stale-days", type=int, default=90, help="Re-check points older than this.")
        parser.add_argument("--max-failures", type=int, default=8, help="Stop after this many failures in a row.")
        parser.add_argument("--route", type=int, action="append", help="Only these route ids (repeatable).")
        parser.add_argument("--title", help="Only routes whose title contains this text.")
        parser.add_argument("--force", action="store_true", help="Re-check even if recently checked.")

    def handle(self, *args, **options):
        key = os.environ.get("GOOGLE_PLACES_API_KEY", "")
        qs = Waypoint.objects.select_related("route")
        if options["route"]:
            qs = qs.filter(route_id__in=options["route"])
        if options["title"]:
            qs = qs.filter(route__title__icontains=options["title"])
        if not options["force"]:
            stale = timezone.now() - timedelta(days=options["stale_days"])
            qs = qs.filter(photos_checked_at__isnull=True) | qs.filter(photos_checked_at__lt=stale)
        qs = qs.order_by(F("photos_checked_at").asc(nulls_first=True), "route_id", "id")
        if options["limit"]:
            qs = qs[: options["limit"]]

        done = failed = streak = commons = google = 0
        for wp in qs:
            lat, lon = wp.point.y, wp.point.x
            try:
                photos = poi_photos.commons_photos(lat, lon, wp.name)
            except poi_photos.PhotoSourceError as exc:
                failed += 1
                streak += 1
                self.stderr.write(f"  ✗ {wp.name} (route {wp.route_id}): {exc}")
                if streak >= options["max_failures"]:
                    self.stderr.write("Too many failures in a row — stopping; the next run carries on.")
                    break
                time.sleep(options["pause"] * 4)
                continue
            streak = 0
            place = None
            google_ok = False
            if key:
                # A Google hiccup (quota, key) must not lose the Commons photos.
                try:
                    place = poi_photos.google_place_id(lat, lon, wp.name, key)
                    google_ok = True
                except poi_photos.PhotoSourceError as exc:
                    self.stderr.write(f"  ! Google, {wp.name}: {exc}")
            wp.web_photos = photos or ([] if options["force"] else wp.web_photos)
            if google_ok:
                # One brought by the file stays, unless it's asked to look again.
                wp.google_place_id = place or ("" if options["force"] else wp.google_place_id)
            wp.photos_checked_at = timezone.now()
            wp.save(update_fields=["web_photos", "google_place_id", "photos_checked_at"])
            done += 1
            commons += bool(photos)
            google += bool(place)
            if photos or place:
                self.stdout.write(
                    f"  ✓ {wp.name} (route {wp.route_id}): {len(photos)} Commons"
                    + (" + Google place" if place else "")
                )
            time.sleep(options["pause"])

        self.stdout.write(
            f"POI photos: {done} points checked ({commons} with free photos, "
            f"{google} with a Google place), {failed} failed."
            + ("" if key else " (no GOOGLE_PLACES_API_KEY: Google places skipped)")
        )
