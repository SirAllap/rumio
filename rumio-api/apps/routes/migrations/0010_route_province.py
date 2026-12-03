from django.db import migrations, models

from core.provinces import province_for_point


def fill_provinces(apps, schema_editor):
    """Set the province of every existing route from its start point."""
    Route = apps.get_model("routes", "Route")
    batch = []
    for route in Route.objects.all().only("id", "start_point").iterator(chunk_size=500):
        point = route.start_point
        if point is None:
            continue
        province = province_for_point(point.x, point.y)
        if province:
            route.province = province
            batch.append(route)
        if len(batch) >= 500:
            Route.objects.bulk_update(batch, ["province"])
            batch = []
    if batch:
        Route.objects.bulk_update(batch, ["province"])


class Migration(migrations.Migration):

    dependencies = [
        ("routes", "0009_route_featured"),
    ]

    operations = [
        migrations.AddField(
            model_name="route",
            name="province",
            field=models.CharField(blank=True, db_index=True, default="", max_length=40),
        ),
        migrations.RunPython(fill_provinces, migrations.RunPython.noop),
    ]
