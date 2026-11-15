"""Promote an existing account to admin — for shell-less hosts (Render free tier).

You can't run ``createsuperuser`` without a shell, so this is driven from boot
via env vars (see start.sh): set BOOTSTRAP_ADMIN_USERNAME (or _EMAIL) on your
existing account and redeploy, and it becomes staff + superuser + moderator.

    python manage.py bootstrap_admin --username david
    python manage.py bootstrap_admin --email me@x.com
    # create it if missing (only when a password is supplied):
    python manage.py bootstrap_admin --username david --email me@x.com --password ...

Idempotent and safe to leave wired in: it only ever promotes the one named
account, on every boot.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Promote an existing user to staff + superuser + moderator (env-driven)."

    def add_arguments(self, parser):
        parser.add_argument("--username", default=None)
        parser.add_argument("--email", default=None)
        parser.add_argument(
            "--password",
            default=None,
            help="Only used to CREATE the account if it doesn't exist yet "
            "(or with --reset-password).",
        )
        parser.add_argument(
            "--reset-password",
            action="store_true",
            help="Also set --password on an EXISTING account (forgotten password, "
            "no email configured). Remove the env var once you've logged in.",
        )

    def handle(self, *args, **options):
        username = options["username"] or None
        email = options["email"] or None
        password = options["password"] or None
        if not username and not email:
            raise CommandError("Provide --username or --email.")

        lookup = {"username": username} if username else {"email": email}
        user = User.objects.filter(**lookup).first()

        if user is None:
            if not password:
                # Don't fail the boot — just report so a redeploy logs it.
                self.stdout.write(
                    self.style.WARNING(
                        f"No user matching {lookup} and no --password to create one; "
                        "register in the app first, then redeploy."
                    )
                )
                return
            user = User.objects.create_user(
                username=username or email,
                email=email or "",
                password=password,
            )
            self.stdout.write(f"Created account {user.username!r}.")

        elif options["reset_password"] and password:
            # Explicit, opt-in reset (BOOTSTRAP_ADMIN_RESET_PASSWORD=true). Without
            # the flag the password is ONLY used to create a missing account:
            # resetting on every boot would undo the owner's own password changes.
            user.set_password(password)
            self.stdout.write(self.style.WARNING(
                f"Password reset for {user.username!r}. Remove "
                "BOOTSTRAP_ADMIN_RESET_PASSWORD and BOOTSTRAP_ADMIN_PASSWORD now."
            ))

        user.is_staff = True
        user.is_superuser = True
        user.is_moderator = True
        user.save()
        self.stdout.write(
            self.style.SUCCESS(
                f"{user.username!r} is now staff + superuser + moderator."
            )
        )
