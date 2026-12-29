from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('emergencies', '0013_chat_channels_and_read'),
    ]

    operations = [
        migrations.AddField(
            model_name='emergencymedia',
            name='is_public',
            # Existing rows (uploaded before this feature existed) default to public, matching the
            # same default new uploads get from the "Add Photos" form going forward.
            field=models.BooleanField(default=True),
        ),
    ]
