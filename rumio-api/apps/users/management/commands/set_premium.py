"""Toggle a user's premium entitlement from the CLI.

    python manage.py set_premium <username>            # grant premium
    python manage.py set_premium <username> --remove   # revoke premium

Handy for setting up a test/dev premium account without the admin UI.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Grant or revoke a user's premium entitlement."

    def add_arguments(self, parser):
        parser.add_argument("username", help="Username to update.")
        parser.add_argument(
            "--remove",
            action="store_true",
            help="Revoke premium instead of granting it.",
        )

    def handle(self, *args, **options):
        username = options["username"]
        grant = not options["remove"]
        try:
            user = User.objects.get(username=username)
        except User.DoesNotExist as exc:
            raise CommandError(f"No user named {username!r}.") from exc

        user.is_premium = grant
        user.save(update_fields=["is_premium"])
        state = "granted" if grant else "revoked"
        self.stdout.write(
            self.style.SUCCESS(f"Premium {state} for {username!r}.")
        )
