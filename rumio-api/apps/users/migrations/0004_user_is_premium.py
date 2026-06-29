from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("users", "0003_socialaccount"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="is_premium",
            field=models.BooleanField(default=False),
        ),
    ]
