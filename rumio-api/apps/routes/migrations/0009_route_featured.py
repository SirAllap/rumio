from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("routes", "0008_route_region"),
    ]

    operations = [
        migrations.AddField(
            model_name="route",
            name="featured_rank",
            field=models.PositiveSmallIntegerField(blank=True, db_index=True, null=True),
        ),
        migrations.AddField(
            model_name="route",
            name="featured_blurb",
            field=models.TextField(blank=True, default=""),
        ),
    ]
