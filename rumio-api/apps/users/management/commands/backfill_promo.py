"""Backfill the launch promo onto existing users.

The signup promo (``grant_signup_promo``) only fires for *new* users, so anyone
who registered before the promo went live got nothing. This command grants them
the same time-limited premium so the "free for everyone at launch" offer covers
the whole user base, not just future signups.

    python manage.py backfill_promo                 # grant to everyone eligible
    python manage.py backfill_promo --dry-run       # report only, change nothing
    python manage.py backfill_promo --months 6      # override the duration
    python manage.py backfill_promo --user alice     # just one account (e.g. a tester)

Idempotent and safe to re-run: users who already have a ``premium_until`` end
date (from signup or a previous backfill) are skipped, never shortened. Users
with a permanent ``is_premium`` grant are skipped too — they already have it.
"""

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

User = get_user_model()


class Command(BaseCommand):
    help = "Grant the time-limited launch promo to existing users who missed it."

    def add_arguments(self, parser):
        parser.add_argument(
            "--months",
            type=int,
            default=settings.PREMIUM_PROMO_MONTHS,
            help="Promo length in months (default: settings.PREMIUM_PROMO_MONTHS).",
        )
        parser.add_argument(
            "--user",
            help="Only backfill this username (default: all eligible users).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would change without writing anything.",
        )

    def handle(self, *args, **options):
        months = options["months"]
        if months <= 0:
            raise CommandError("--months must be a positive integer.")
        dry_run = options["dry_run"]

        # Eligible = no permanent grant AND no existing promo end date. Skipping
        # users who already have premium_until keeps the command idempotent and
        # avoids shortening someone whose promo started earlier.
        eligible = User.objects.filter(is_premium=False, premium_until__isnull=True)
        if options["user"]:
            if not User.objects.filter(username=options["user"]).exists():
                raise CommandError(f"No user named {options['user']!r}.")
            eligible = eligible.filter(username=options["user"])

        until = timezone.now() + timedelta(days=30 * months)
        count = eligible.count()

        if dry_run:
            self.stdout.write(
                f"[dry-run] Would grant {months} months of premium "
                f"(until {until:%Y-%m-%d}) to {count} user(s)."
            )
            return

        # Single bulk UPDATE — no per-row save() — so a large user base is one
        # query, not N. premium_until is the only field touched.
        updated = eligible.update(premium_until=until)
        self.stdout.write(
            self.style.SUCCESS(
                f"Granted {months} months of premium (until {until:%Y-%m-%d}) "
                f"to {updated} user(s)."
            )
        )
