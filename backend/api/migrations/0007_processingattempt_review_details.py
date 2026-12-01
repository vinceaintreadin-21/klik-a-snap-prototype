from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0006_merge_attempt_photo_source'),
    ]

    operations = [
        migrations.AddField(
            model_name='processingattempt',
            name='decoded_qr_data',
            field=models.CharField(blank=True, default='', max_length=500),
        ),
        migrations.AddField(
            model_name='processingattempt',
            name='source_photo_corrupt',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='processingattempt',
            name='stage',
            field=models.CharField(blank=True, default='', max_length=32),
        ),
    ]
