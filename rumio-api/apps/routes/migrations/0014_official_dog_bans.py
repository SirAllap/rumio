"""Flag existing routes that follow an official trail closed to dogs."""

from django.contrib.gis.geos import Polygon
from django.db import migrations

from core.dogs import _no_dog_trails, official_ban


def forwards(apps, schema_editor):
    Route = apps.get_model("routes", "Route")
    pts = [p for t in _no_dog_trails()[1] for line in t["lines"] for p in line]
    box = Polygon.from_bbox(
        (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
    )
    box.srid = 4326
    for route in Route.objects.filter(path__intersects=box).only("id", "path", "dog_info").iterator():
        ban = official_ban(list(route.path.coords))
        if ban:
            Route.objects.filter(pk=route.pk).update(
                dog_banned=True, dog_info={**(route.dog_info or {}), "official_ban": ban}
            )


class Migration(migrations.Migration):
    dependencies = [("routes", "0013_route_guide_route_variant_label_route_variant_of")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
