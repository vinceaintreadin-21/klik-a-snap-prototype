from django.db import migrations, models


def backfill_active_revision_requests(apps, schema_editor):
    Subject = apps.get_model("api", "Subject")
    QualityEvent = apps.get_model("api", "QualityEvent")

    for subject in Subject.objects.filter(photo_status="MANUAL_REVIEW", is_approved=False).iterator():
        event = QualityEvent.objects.filter(
            subject_id=subject.pk,
            event_type="REVISION_REQUESTED",
        ).order_by("-created_at", "-pk").first()
        if event:
            Subject.objects.filter(pk=subject.pk).update(
                client_revision_requested_at=event.created_at,
                client_revision_reason=event.message,
            )


def clear_backfilled_revision_requests(apps, schema_editor):
    Subject = apps.get_model("api", "Subject")
    Subject.objects.update(
        client_revision_requested_at=None,
        client_revision_reason="",
    )


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0007_processingattempt_review_details"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="submitted_for_client_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="subject",
            name="operator_reviewed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="subject",
            name="client_revision_requested_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="subject",
            name="client_revision_resolved_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="subject",
            name="client_revision_reason",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.RunPython(backfill_active_revision_requests, clear_backfilled_revision_requests),
    ]
