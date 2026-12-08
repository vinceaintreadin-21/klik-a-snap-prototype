from django.db import models


class UploadedPhoto(models.Model):
    """A successfully uploaded source photo awaiting or undergoing processing."""

    order = models.ForeignKey(
        "api.Order",
        on_delete=models.CASCADE,
        related_name="uploaded_photos",
    )
    filename = models.CharField(max_length=255)
    url = models.URLField(max_length=500)
    public_id = models.CharField(max_length=255)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "uploaded_photos"
        ordering = ["uploaded_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["order", "public_id"],
                name="uniq_uploaded_photo_order_public_id",
            ),
        ]
        indexes = [models.Index(fields=["order", "uploaded_at"])]

    def __str__(self):
        return f"{self.filename} · order {self.order_id}"
