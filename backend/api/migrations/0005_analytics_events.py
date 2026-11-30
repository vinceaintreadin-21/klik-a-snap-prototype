from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0004_processingattempt"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="processingattempt",
            name="qr_detected",
            field=models.BooleanField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="processingattempt",
            name="record_matched",
            field=models.BooleanField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="processingattempt",
            name="started_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="processingattempt",
            name="finished_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="QualityEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("event_type", models.CharField(choices=[("VALIDATION_FLAG", "Validation flag"), ("REVISION_REQUESTED", "Revision requested"), ("PREPRINT_ERROR", "Pre-print error")], max_length=32)),
                ("stage", models.CharField(choices=[("DATA_VALIDATION", "Data validation"), ("PHOTO_PROCESSING", "Photo processing"), ("CLIENT_PROOFING", "Client proofing"), ("PREPRINT", "Pre-print")], max_length=32)),
                ("code", models.CharField(blank=True, max_length=80)),
                ("message", models.TextField(blank=True)),
                ("details", models.JSONField(blank=True, default=dict)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="quality_events_created", to=settings.AUTH_USER_MODEL)),
                ("institution", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="quality_events", to="api.institution")),
                ("order", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="quality_events", to="api.order")),
                ("subject", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="quality_events", to="api.subject")),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.AddIndex(
            model_name="qualityevent",
            index=models.Index(fields=["event_type", "stage", "created_at"], name="qe_type_stage_date"),
        ),
        migrations.AddIndex(
            model_name="qualityevent",
            index=models.Index(fields=["order", "event_type"], name="qe_order_type"),
        ),
    ]
