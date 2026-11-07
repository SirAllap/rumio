from django.db import migrations, models

from core.regions import region_for_point


def fill_regions(apps, schema_editor):
    """Set the region of every existing route from its start point."""
    Route = apps.get_model("routes", "Route")
    batch = []
    for route in Route.objects.all().only("id", "start_point").iterator(chunk_size=500):
        point = route.start_point
        if point is None:
            continue
        region = region_for_point(point.x, point.y)
        if region:
            route.region = region
            batch.append(route)
        if len(batch) >= 500:
            Route.objects.bulk_update(batch, ["region"])
            batch = []
    if batch:
        Route.objects.bulk_update(batch, ["region"])


class Migration(migrations.Migration):

    dependencies = [
        ("routes", "0007_route_hidden_at_route_hidden_by_route_hidden_reason_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="route",
            name="region",
            field=models.CharField(blank=True, db_index=True, default="", max_length=40),
        ),
        migrations.RunPython(fill_regions, migrations.RunPython.noop),
    ]
