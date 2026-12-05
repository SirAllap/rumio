"""Load the hand-written route guides and variant groups into the database.

The data lives in ``core/data/route_guides.json``::

    {"shared": {"name": {...guide...}},
     "routes": [{"id": 1366, "expect": "Salto del Lobo", "guide": {...} | "name",
                 "variant_of": 1365, "variant_label": "Circular", "duration_min": 150}]}

``expect`` must appear in the route's title (case-insensitive): a safety net
so an id that points somewhere else in another database is skipped, not
overwritten. Dry run by default; ``--apply`` writes.

    python manage.py load_route_guides            # what would change
    python manage.py load_route_guides --apply
"""
import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.routes.models import Route

DEFAULT_FILE = Path(__file__).resolve().parents[4] / "core" / "data" / "route_guides.json"


class Command(BaseCommand):
    help = "Load hand-written route guides and out-and-back/loop variant groups."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(DEFAULT_FILE))
        parser.add_argument("--apply", action="store_true", help="Write the changes.")

    def handle(self, *args, **options):
        data = json.loads(Path(options["file"]).read_text(encoding="utf-8"))
        shared = data.get("shared", {})
        entries = data.get("routes", [])
        ids = {e["id"] for e in entries} | {e["variant_of"] for e in entries if e.get("variant_of")}
        routes = Route.objects.in_bulk(ids)

        def ok(route_id, expect):
            r = routes.get(route_id)
            if r is None:
                self.stdout.write(self.style.WARNING(f"  ✗ {route_id}: not in this database"))
                return None
            if expect and expect.lower() not in r.title.lower():
                self.stdout.write(self.style.WARNING(f"  ✗ {route_id}: '{r.title}' doesn't look like '{expect}'"))
                return None
            return r

        changed = skipped = 0
        with transaction.atomic():
            for e in entries:
                route = ok(e["id"], e.get("expect", ""))
                if route is None:
                    skipped += 1
                    continue
                guide = e.get("guide", {})
                if isinstance(guide, str):
                    guide = shared[guide]
                main = None
                if e.get("variant_of"):
                    main = routes.get(e["variant_of"])
                    if main is None or main.id == route.id:
                        self.stdout.write(self.style.WARNING(f"  ✗ {route.id}: main route {e['variant_of']} missing"))
                        skipped += 1
                        continue
                updates = {
                    "guide": guide,
                    "variant_of": main,
                    "variant_label": e.get("variant_label", ""),
                }
                if e.get("duration_min"):
                    updates["duration_min"] = int(e["duration_min"])
                diff = [k for k, v in updates.items() if getattr(route, k) != v]
                if not diff:
                    continue
                changed += 1
                self.stdout.write(f"  ✓ {route.id} {route.title}: {', '.join(diff)}")
                for k, v in updates.items():
                    setattr(route, k, v)
                if options["apply"]:
                    route.save(update_fields=list(updates))
        verb = "Updated" if options["apply"] else "Would update"
        self.stdout.write(f"{verb} {changed} routes ({skipped} skipped).")
