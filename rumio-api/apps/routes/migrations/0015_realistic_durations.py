"""Replace the times guessed at a flat 4.5 km/h with ones that count the climb."""

from django.db import migrations
from django.db.models import F

from core.times import OLD_FLAT_KMH, estimate_minutes

BATCH = 500


def forwards(apps, schema_editor):
    Route = apps.get_model("routes", "Route")
    flat = F("distance_km") / OLD_FLAT_KMH * 60
    guessed = Route.objects.filter(
        distance_km__gt=0, duration_min__gte=flat - 1, duration_min__lte=flat + 1
    ).only("id", "distance_km", "elevation_gain_m", "activity_type", "duration_min")
    batch = []
    for route in guessed.iterator(chunk_size=BATCH):
        route.duration_min = estimate_minutes(route.distance_km, route.elevation_gain_m, route.activity_type)
        batch.append(route)
        if len(batch) == BATCH:
            Route.objects.bulk_update(batch, ["duration_min"])
            batch = []
    Route.objects.bulk_update(batch, ["duration_min"])


class Migration(migrations.Migration):
    dependencies = [("routes", "0014_official_dog_bans")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
