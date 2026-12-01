from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0004_processingattempt'),
    ]

    operations = [
        migrations.AddField(
            model_name='processingattempt',
            name='source_photo_url',
            field=models.URLField(blank=True, default='', max_length=500),
        ),
    ]
