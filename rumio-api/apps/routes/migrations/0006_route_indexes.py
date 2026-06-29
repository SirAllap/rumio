# Generated manually for issues #103 and #112.

import django.contrib.postgres.indexes
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("routes", "0005_route_tags"),
    ]

    operations = [
        # #103: GIN index so tags__contains (@>) can use an index.
        migrations.AddIndex(
            model_name="route",
            index=django.contrib.postgres.indexes.GinIndex(
                fields=["tags"], name="route_tags_gin"
            ),
        ),
        # #112: composite index for the primary feed/list query
        # (filter is_public, order by -created_at).
        migrations.AddIndex(
            model_name="route",
            index=models.Index(
                fields=["is_public", "-created_at"], name="route_pub_created_idx"
            ),
        ),
    ]
