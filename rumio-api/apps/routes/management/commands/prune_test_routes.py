"""Delete test/junk routes, keeping only the real ones imported from OpenStreetMap.

Pre-launch cleanup: routes created while testing (by you, by seed_demo, by anyone)
clutter the catalogue. Genuine imported routes are owned by the dedicated
``openstreetmap`` account (see import_osm_routes.IMPORT_USERNAME), so "keep only
OSM routes" = "delete every route NOT owned by that account".

    python manage.py prune_test_routes                 # DRY RUN — just report
    python manage.py prune_test_routes --yes           # actually delete
    python manage.py prune_test_routes --keep-user me  # also spare routes by 'me'
    python manage.py prune_test_routes --keep-user a --keep-user b --yes

Deleting a Route cascades to its waypoints, photos, comments, likes, reviews and
completions (all on_delete=CASCADE), so this fully removes the test content.

SAFETY: dry-run is the default; nothing is deleted without --yes. This is a
one-time pre-launch tool — do NOT wire it into boot/CI, or it would delete real
users' routes once the app is live.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from apps.routes.management.commands.import_osm_routes import IMPORT_USERNAME
from apps.routes.models import Route

User = get_user_model()


class Command(BaseCommand):
    help = "Delete all routes except those imported from OpenStreetMap."

    def add_arguments(self, parser):
        parser.add_argument(
            "--yes",
            action="store_true",
            help="Actually delete. Without this the command only reports (dry run).",
        )
        parser.add_argument(
            "--keep-user",
            action="append",
            default=[],
            metavar="USERNAME",
            dest="keep_users",
            help="Also keep routes owned by this username (repeatable).",
        )

    def handle(self, *args, **options):
        keep_usernames = {IMPORT_USERNAME, *options["keep_users"]}

        # Everything NOT owned by a kept account. exclude() handles the case
        # where the openstreetmap account doesn't exist yet (nothing to keep).
        doomed = Route.objects.exclude(user__username__in=keep_usernames)
        total = Route.objects.count()
        kept = total - doomed.count()
        count = doomed.count()

        self.stdout.write(
            f"{total} route(s) total — keeping {kept} (owners: "
            f"{', '.join(sorted(keep_usernames))}), removing {count}."
        )

        if count == 0:
            self.stdout.write(self.style.SUCCESS("Nothing to prune."))
            return

        if not options["yes"]:
            self.stdout.write(
                self.style.WARNING(
                    f"[dry run] Would delete {count} route(s) and their photos, "
                    "comments, likes, reviews and completions. Re-run with --yes "
                    "to apply."
                )
            )
            return

        deleted, _ = doomed.delete()
        self.stdout.write(
            self.style.SUCCESS(
                f"Deleted {count} route(s) (+{deleted - count} related objects). "
                f"{kept} OSM route(s) kept."
            )
        )
