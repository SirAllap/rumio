"""Grant or revoke a user's content-moderator role from the CLI.

    python manage.py set_moderator <username>            # grant
    python manage.py set_moderator <username> --remove   # revoke

A moderator can act on reports and take content down via the moderation API but
has NO Django-admin/DB access (that's is_staff/is_superuser). Mirrors set_premium.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Grant or revoke a user's content-moderator role."

    def add_arguments(self, parser):
        parser.add_argument("username", help="Username to update.")
        parser.add_argument(
            "--remove",
            action="store_true",
            help="Revoke the moderator role instead of granting it.",
        )

    def handle(self, *args, **options):
        username = options["username"]
        grant = not options["remove"]
        try:
            user = User.objects.get(username=username)
        except User.DoesNotExist as exc:
            raise CommandError(f"No user named {username!r}.") from exc

        user.is_moderator = grant
        user.save(update_fields=["is_moderator"])
        state = "granted" if grant else "revoked"
        self.stdout.write(
            self.style.SUCCESS(f"Moderator role {state} for {username!r}.")
        )
