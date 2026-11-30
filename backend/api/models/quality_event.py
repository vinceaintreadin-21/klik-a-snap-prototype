from django.conf import settings
from django.db import models


class QualityEvent(models.Model):
    class EventType(models.TextChoices):
        VALIDATION_FLAG = "VALIDATION_FLAG", "Validation flag"
        REVISION_REQUESTED = "REVISION_REQUESTED", "Revision requested"
        PREPRINT_ERROR = "PREPRINT_ERROR", "Pre-print error"

    class Stage(models.TextChoices):
        DATA_VALIDATION = "DATA_VALIDATION", "Data validation"
        PHOTO_PROCESSING = "PHOTO_PROCESSING", "Photo processing"
        CLIENT_PROOFING = "CLIENT_PROOFING", "Client proofing"
        PREPRINT = "PREPRINT", "Pre-print"

    order = models.ForeignKey(
        "api.Order",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="quality_events",
    )
    subject = models.ForeignKey(
        "api.Subject",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quality_events",
    )
    institution = models.ForeignKey(
        "api.Institution",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quality_events",
    )
    event_type = models.CharField(max_length=32, choices=EventType.choices)
    stage = models.CharField(max_length=32, choices=Stage.choices)
    code = models.CharField(max_length=80, blank=True)
    message = models.TextField(blank=True)
    details = models.JSONField(default=dict, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="quality_events_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["event_type", "stage", "created_at"], name="qe_type_stage_date"),
            models.Index(fields=["order", "event_type"], name="qe_order_type"),
        ]

    def __str__(self):
        return f"{self.event_type} at {self.stage} ({self.created_at:%Y-%m-%d})"
