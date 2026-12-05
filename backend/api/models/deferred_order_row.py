from django.db import models


class DeferredOrderRow(models.Model):
    """Uploaded roster row that needs correction before it becomes a subject."""

    order = models.ForeignKey(
        "api.Order",
        on_delete=models.CASCADE,
        related_name="deferred_rows",
    )
    row_number = models.PositiveIntegerField()
    raw_data = models.JSONField(default=dict, blank=True)
    errors = models.JSONField(default=list, blank=True)
    resolved_subject = models.ForeignKey(
        "api.Subject",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_deferred_rows",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "deferred_order_rows"
        ordering = ["row_number", "id"]
        constraints = [
            models.UniqueConstraint(fields=["order", "row_number"], name="uniq_deferred_row_per_order"),
        ]
        indexes = [
            models.Index(fields=["order", "resolved_at"], name="deferred_order_resolved"),
        ]

    def __str__(self):
        return f"Deferred row {self.row_number} for order {self.order_id}"
