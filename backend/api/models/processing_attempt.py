from django.db import models 

class ProcessingAttempt(models.Model):
    class Outcome(models.TextChoices):
        PROCESSED = "processed", "Processed",
        MANUAL_REVIEW = "manual_review", "Manual review"
        ERROR = "error", "Unexpected error"

    order = models.ForeignKey(
        "api.Order",
        on_delete=models.CASCADE,
        related_name="processing_attempts"
    )

    subject = models.ForeignKey(
        "api.Subject",
        on_delete=models.SET_NULL,
        null=True,
        blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    elapsed_ms = models.PositiveIntegerField()
    outcome = models.CharField(max_length=16, choices=Outcome.choices)
    fail_reason = models.CharField(max_length=32, blank=True)
    source_photo_url = models.URLField(max_length=500, blank=True, default="")
    source_photo_corrupt = models.BooleanField(default=False)
    decoded_qr_data = models.CharField(max_length=500, blank=True, default="")
    stage = models.CharField(max_length=32, blank=True, default="")
    detector = models.CharField(max_length=16, blank=True)
    face_confidence = models.FloatField(null=True, blank=True)
    qr_detected = models.BooleanField(null=True, blank=True)
    record_matched = models.BooleanField(null=True, blank=True)
