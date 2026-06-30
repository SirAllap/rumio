from datetime import timedelta

from django.conf import settings
from django.db import migrations, models
from django.utils import timezone


def grant_existing_users(apps, schema_editor):
    """Backfill the launch promo for everyone who predates it: give each existing
    user premium until N months from now (only when they have no end date set)."""
    User = apps.get_model("users", "User")
    months = getattr(settings, "PREMIUM_PROMO_MONTHS", 6)
    until = timezone.now() + timedelta(days=30 * months)
    User.objects.filter(premium_until__isnull=True).update(premium_until=until)


class Migration(migrations.Migration):
    dependencies = [
        ("users", "0004_user_is_premium"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="premium_until",
            field=models.DateTimeField(blank=True, default=None, null=True),
        ),
        migrations.RunPython(grant_existing_users, migrations.RunPython.noop),
    ]
