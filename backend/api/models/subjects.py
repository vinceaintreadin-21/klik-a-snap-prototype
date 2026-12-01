from django.db import models
from django.utils import timezone

def student_photo_path(instance, filename):
    return f'student_photos/order_{instance.order_id}/{filename}'

class Subject(models.Model):
    class PhotoStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSED = 'PROCESSED', 'Processed'
        MANUAL_REVIEW = 'MANUAL_REVIEW', 'Manual Review'

    order = models.ForeignKey(
        'Order',
        on_delete=models.CASCADE,
        related_name='subjects'
    )

    # Identity
    student_id = models.CharField(max_length=50)
    full_name = models.CharField(max_length=255)
    grade_level = models.CharField(max_length=50)
    section = models.CharField(max_length=100, blank=True)

    # Photos
    photo = models.ImageField(
        upload_to=student_photo_path,
        null=True, blank=True,
    )
    processed_photo = models.URLField(
        max_length=500,
        null=True, blank=True,
        help_text='Cloudinary URL of the rendered ID card front side'
    )
    processed_photo_back = models.URLField(
        max_length=500,
        null=True, blank=True,
        help_text='Cloudinary URL of the rendered ID card back side'
    )
    
    #QR Code
    qr_code_data = models.CharField(
        max_length = 255,
        unique = True,
        null = True,
        blank = True,
        editable = False
    )
    
    qr_code_url = models.URLField(
        max_length=500,
        null=True, blank=True,
        help_text = 'Cloudinary URL for QR code'
    )
    

    # Status flags
    photo_status = models.CharField(
        max_length=20,
        choices=PhotoStatus.choices,
        default=PhotoStatus.PENDING
    )

    fail_reason = models.CharField(
        max_length=100,
        blank=True,
        default='',
        help_text="Reason for MANUAL_REVIEW: 'no_qr', 'qr_not_found', 'no_face', 'no_layout', 'error'"
    )

    original_photo_url = models.URLField(
        max_length=500,
        null=True,
        blank=True,
        help_text='Cloudinary URL of the original uploaded photo'
    )

    extra_data = models.JSONField(
        default=dict,
        blank=True,
        help_text="Additional SIS fields"
    )
    
    is_approved = models.BooleanField(default=False)
    operator_reviewed_at = models.DateTimeField(null=True, blank=True)
    client_revision_requested_at = models.DateTimeField(null=True, blank=True)
    client_revision_resolved_at = models.DateTimeField(null=True, blank=True)
    client_revision_reason = models.TextField(blank=True, default="")
    is_walk_in = models.BooleanField(default=False)
    is_photographed = models.BooleanField(default=False)

    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'subjects'
        unique_together = ('order', 'student_id')
        indexes = [
            models.Index(fields=['qr_code_data'])
        ]

    def __str__(self):
        return f"{self.student_id} - {self.full_name}"
