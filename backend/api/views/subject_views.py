# subject_views.py
import json
import re

import cloudinary
import cloudinary.api
import cloudinary.uploader
from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from api.models.orders import Order
from api.models.subjects import Subject
from api.models.quality_event import QualityEvent
from api.models.processing_attempt import ProcessingAttempt
from api.models.user_profile import UserProfile
from api.services.qr_service import generate_student_qr
from api.utils.permissions import check_order_access, check_student_access, OrderAction
from api.utils.column_fields import isGradeSectionColumn, normalizeColumnKey

from django.db import transaction
from django.db.models import Count, F, Q


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def student_detail_controller(request, order_id):
    order, err = check_order_access(request, order_id)
    if err:
        return err

    subjects = list(
        Subject.objects.filter(order=order).values(
            "id",
            "student_id",
            "full_name",
            "grade_level",
            "is_approved",
            "photo_status",
            "operator_reviewed_at",
            "client_revision_requested_at",
            "client_revision_resolved_at",
            "client_revision_reason",
            "is_walk_in",
            "processed_photo",
            "processed_photo_back",
            "fail_reason",
            "original_photo_url",
            "photo",
            "extra_data",
        )
    )

    subject_ids = [subject['id'] for subject in subjects]
    latest_attempts = {}
    attempt_counts = {}
    if subject_ids:
        for row in ProcessingAttempt.objects.filter(
            order=order,
            subject_id__in=subject_ids,
        ).values('subject_id').annotate(count=Count('pk')):
            attempt_counts[row['subject_id']] = row['count']

        for attempt in ProcessingAttempt.objects.filter(
            order=order,
            subject_id__in=subject_ids,
        ).order_by('subject_id', '-created_at'):
            latest_attempts.setdefault(attempt.subject_id, attempt)

    for s in subjects:
        if not s['original_photo_url'] and s['photo']:
            s['original_photo_url'] = request.build_absolute_uri(
                settings.MEDIA_URL + s['photo']
            )
        elif s['original_photo_url'] and not s['original_photo_url'].startswith(('http://', 'https://')):
            s['original_photo_url'] = request.build_absolute_uri(
                settings.MEDIA_URL + s['original_photo_url'].lstrip('/')
            )
        latest_attempt = latest_attempts.get(s['id'])
        revision_active = bool(
            s['client_revision_requested_at']
            and (
                not s['client_revision_resolved_at']
                or s['client_revision_requested_at'] > s['client_revision_resolved_at']
            )
        )
        s['client_revision_active'] = revision_active
        s['review_status'] = (
            'approved' if s['is_approved'] else
            'revision_requested' if revision_active else
            'reviewed' if s['operator_reviewed_at'] else
            'awaiting_review'
        )
        if latest_attempt:
            s['processing_stage'] = latest_attempt.stage
            s['processing_time'] = latest_attempt.created_at
            s['processing_elapsed_ms'] = latest_attempt.elapsed_ms
            s['processing_tries'] = attempt_counts.get(s['id'], 1)
            s['decoded_qr_data'] = latest_attempt.decoded_qr_data
            s['source_photo_corrupt'] = latest_attempt.source_photo_corrupt
        if s["processed_photo"]:
            # In production, _render_id_card stores a full Cloudinary URL directly.
            # In development, it stores a relative path under MEDIA_URL.
            val = s["processed_photo"]
            if val.startswith("http://") or val.startswith("https://"):
                s["processed_photo_url"] = val
            else:
                s["processed_photo_url"] = request.build_absolute_uri(
                    settings.MEDIA_URL + val
                )
        else:
            s["processed_photo_url"] = None

        if s["processed_photo_back"]:
            back_value = s["processed_photo_back"]
            if back_value.startswith(("http://", "https://")):
                s["processed_photo_back_url"] = back_value
            else:
                s["processed_photo_back_url"] = request.build_absolute_uri(
                    settings.MEDIA_URL + back_value.lstrip("/")
                )
        else:
            s["processed_photo_back_url"] = None

        # Keep the existing client UI compatible until its replacement is provided.
        # The database photo status remains reserved for processing state.
        if revision_active and request.user.profile.role in (
            UserProfile.Role.INSTITUTION,
            UserProfile.Role.COORDINATOR,
        ):
            s['photo_status'] = Subject.PhotoStatus.MANUAL_REVIEW
            s['fail_reason'] = s['client_revision_reason']

    unmatched_attempts = ProcessingAttempt.objects.filter(
        order=order,
        subject__isnull=True,
        outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
        fail_reason__in=('no_qr', 'qr_not_found', 'error'),
    ).exclude(source_photo_url='').order_by('created_at')
    for attempt in unmatched_attempts:
        subjects.append({
            "id": -attempt.id,
            "processing_attempt_id": attempt.id,
            "student_id": "",
            "full_name": "Unlinked review photo",
            "grade_level": "Unassigned",
            "is_approved": False,
            "photo_status": Subject.PhotoStatus.MANUAL_REVIEW,
            "is_walk_in": False,
            "processed_photo": None,
            "processed_photo_back": None,
            "processed_photo_url": None,
            "fail_reason": attempt.fail_reason,
            "original_photo_url": attempt.source_photo_url,
            "decoded_qr_data": attempt.decoded_qr_data,
            "processing_stage": attempt.stage,
            "processing_time": attempt.created_at,
            "processing_elapsed_ms": attempt.elapsed_ms,
            "processing_tries": 1,
            "source_photo_corrupt": attempt.source_photo_corrupt,
            "extra_data": {},
        })

    return Response(subjects)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def search_students(request, order_id):
    query = request.GET.get("q", "").strip()
    if not query:
        return Response({"error": "Query parameter q is required"}, status=400)

    order, err = check_order_access(request, order_id)
    if err:
        return err

    subjects = Subject.objects.filter(order=order, full_name__icontains=query).values(
        "id", "student_id", "full_name", "grade_level"
    )

    return Response(list(subjects))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def quick_add_student(request, order_id):
    """Fail-Safe C: Walk-in subject — create instantly and return student_id for QR display"""

    order, err = check_order_access(request, order_id, OrderAction.ADD_STUDENT)
    if err:
        return err
    try:
        data = request.data
        extra_fields = data.get("extra_fields", {})
        if not isinstance(extra_fields, dict):
            return Response({"error": "Extra subject fields must be an object"}, status=400)

        source_columns = order.source_columns if isinstance(order.source_columns, list) else []
        allowed_keys = {
            str(column.get("key"))
            for column in source_columns
            if isinstance(column, dict) and column.get("key")
        }
        unknown_keys = set(extra_fields) - allowed_keys
        if unknown_keys:
            return Response({"error": "One or more fields do not belong to this order"}, status=400)

        saved_extra_fields = {
            str(key): str(value).strip() if value is not None else ""
            for key, value in extra_fields.items()
        }
        values_by_column = {}
        for key, value in saved_extra_fields.items():
            values_by_column.setdefault(normalizeColumnKey(key), value)

        def first_value(*keys):
            return next((values_by_column[key] for key in keys if values_by_column.get(key)), "")

        grade_level = first_value("grade", "grade level", "group")
        section = first_value("section", "section / position", "section/position", "position")

        if not grade_level or not section:
            combined = next((
                value for key, value in saved_extra_fields.items()
                if value and (isGradeSectionColumn(key) or normalizeColumnKey(key) == "grade and section")
            ), "")
            if combined:
                match = re.match(
                    r"^\s*(?:grade\s*)?(.+?)\s*(?:/|&|\band\b|\||;|,|\s+[–—-]\s+)\s*(?:section\s*)?(.+?)\s*$",
                    combined,
                    re.IGNORECASE,
                )
                if match:
                    combined_grade = re.sub(r"^grade\s*", "", match.group(1).strip(), flags=re.IGNORECASE)
                    combined_section = re.sub(r"^section\s*", "", match.group(2).strip(), flags=re.IGNORECASE)
                    grade_level = grade_level or combined_grade
                    section = section or combined_section
                elif not grade_level:
                    grade_level = combined

        full_name = str(data.get("full_name") or "").strip()
        if not full_name:
            return Response({"error": "Full name is required"}, status=400)

        subject = Subject.objects.create(
            order=order,
            full_name=full_name,
            grade_level=grade_level,
            section=section,
            student_id=_generate_student_id(order),
            is_walk_in=True,
            extra_data=saved_extra_fields,
        )

        generate_student_qr(subject, order_id)
        subject.refresh_from_db()

        return Response(
            {
                "id": subject.id,
                "student_id": subject.student_id,
                "full_name": subject.full_name,
                "qr_code_url": subject.qr_code_url,
                "grade_level": subject.grade_level,
                "section": subject.section,
                "is_walk_in": subject.is_walk_in,
                "photo_status": subject.photo_status,
                "message": "Walk-in subject added. Display QR for photo.",
            },
            status=201,
        )
    except Exception as e:
        return Response({"error": str(e)}, status=400)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def manual_link_photo(request, order_id):
    """Fail-Safe B: Operator manually links an unmatched photo to a subject"""

    order, err = check_order_access(request, order_id, OrderAction.LINK_PHOTO)
    if err is not None:
        return err

    if request.user.profile.role not in ("ADMIN", "OPERATOR"):
        return Response(
            {"error": "Only authorized admin or assigned operator can link photos"},
            status=403,
        )

    if order is None:
        return Response({'error': 'Order not found'}, status=404)
            
    if order.status not in (
        Order.Status.PENDING,
        Order.Status.FAILED,
        Order.Status.PROOFING,
    ):
        return Response(
            {"error": "Photos cannot be change in this current order status"},
            status=400,
        )

    try:
        subject_id = request.data.get("student_id")
        photo_file = request.FILES.get("photo")
        attempt_id = request.data.get("processing_attempt_id")

        if not subject_id or (photo_file is None and not attempt_id):
            return Response({"error": "subject id and either a photo or unmatched processing attempt are required"}, status=400)

        subject = Subject.objects.get(id=subject_id, order_id=order_id)

        attempt = None
        if attempt_id:
            attempt = ProcessingAttempt.objects.select_for_update().filter(
                id=attempt_id,
                order=order,
                subject__isnull=True,
                outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
                fail_reason__in=('no_qr', 'qr_not_found', 'error'),
            ).exclude(source_photo_url='').first()
            if attempt is None:
                return Response({"error": "Unassigned review photo was not found or has already been linked"}, status=404)
        if photo_file is not None:
            upload_result = cloudinary.uploader.upload(
                photo_file,
                folder=f"student_photos/order_{order_id}/manual",
                resource_type="image",
                use_filename=True,
                unique_filename=True,
            )
            photo_url = upload_result["secure_url"]
        elif attempt is not None:
            photo_url = attempt.source_photo_url
        else:
            return Response({"error": "A replacement photo is required"}, status=400)

        subject.original_photo_url = photo_url
        subject.photo_status = Subject.PhotoStatus.PENDING  # Re-queue for processing
        subject.fail_reason = ""
        subject.is_approved = False
        subject.operator_reviewed_at = None
        subject.save(update_fields=[
            "original_photo_url", "photo_status", "fail_reason", "is_approved",
            "operator_reviewed_at", "updated_at",
        ])
        if order.submitted_for_client_at:
            order.submitted_for_client_at = None
            order.save(update_fields=["submitted_for_client_at", "updated_at"])

        if attempt is not None:
            attempt.subject = subject
            attempt.record_matched = True
            attempt.save(update_fields=["subject", "record_matched"])

        return Response(
            {
                "message": f"Photo linked to {subject.full_name}. Re-queued for processing.",
                "photo_url": photo_url,
            }
        )
    except Subject.DoesNotExist:
        return Response({"error": "Subject not found"}, status=404)
    except Exception as e:
        return Response({"error": str(e)}, status=400)


def _generate_student_id(order):
    """Auto-generate KAS-YYYY-XXXX style ID for walk-ins"""
    import uuid

    from django.utils import timezone

    year = timezone.now().year
    suffix = uuid.uuid4().hex[:6].upper()
    return f"KAS-{year}-{suffix}"


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def approve_order(request, order_id):
    order, err = check_order_access(request, order_id, action=OrderAction.APPROVE_ORDER)
    if err:
        return err

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=order_id).first()
        if order is None:
            return Response({"error": "Order not found"}, status=404)

        if order.status != Order.Status.PROOFING:
            return Response({"error": "Order is not in PROOFING status"}, status=400)

        if not order.submitted_for_client_at:
            return Response({"error": "Order has not been sent for client approval"}, status=400)

        subjects = Subject.objects.filter(order=order)
        total = subjects.count()
        unresolved = subjects.exclude(photo_status=Subject.PhotoStatus.PROCESSED).count()
        revision_pending = subjects.filter(
            client_revision_requested_at__isnull=False,
        ).filter(
            Q(client_revision_resolved_at__isnull=True)
            | Q(client_revision_resolved_at__lt=F('client_revision_requested_at'))
        ).count()
        missing_output_filter = Q(processed_photo="") | Q(processed_photo__isnull=True)
        requires_back = order.layouts.filter(side="BACK").exists()
        if requires_back:
            missing_output_filter |= Q(processed_photo_back="") | Q(processed_photo_back__isnull=True)
        missing_output = subjects.filter(
            missing_output_filter, photo_status=Subject.PhotoStatus.PROCESSED
        ).count()

        if total == 0 or unresolved or missing_output or revision_pending:
            return Response(
                {
                    "error": "Batch is incomplete",
                    "total": total,
                    "unresolved": unresolved,
                    "missing_rendered_output": missing_output,
                    "revision_pending": revision_pending,
                    "requires_back": requires_back,
                },
                status=400,
            )

        subjects.update(is_approved=True)
        order.status = Order.Status.APPROVED
        order.approved_by = request.user
        order.approved_at = timezone.now()
        order.approval_notes = request.data.get("notes", "")
        order.save(update_fields=["status", "approved_by", "approved_at", "approval_notes"])

    return Response({"message": "Order approved", "status": order.status})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def approve_student(request, student_id):
    subject, err = check_student_access(request, student_id, OrderAction.APPROVE_STUDENT)
    if err:
        return err

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=subject.order_id).first()
        if order is None:
            return Response({"error": "Order not found"}, status=404)
        subject = Subject.objects.filter(pk=subject.pk, order=order).first()
        if subject is None:
            return Response({"error": "Subject not found"}, status=404)
        if order.status != Order.Status.PROOFING:
            return Response({"error": "Order is not in PROOFING status"}, status=400)
        if not order.submitted_for_client_at:
            return Response({"error": "Order has not been sent for client approval"}, status=400)
        if subject.photo_status != Subject.PhotoStatus.PROCESSED or not subject.processed_photo:
            return Response({"error": "A rendered card is required before approval"}, status=400)
        has_active_revision = bool(
            subject.client_revision_requested_at
            and (
                not subject.client_revision_resolved_at
                or subject.client_revision_requested_at > subject.client_revision_resolved_at
            )
        )
        if has_active_revision:
            return Response({"error": "This ID has an unresolved revision request"}, status=400)

        subject.is_approved = True
        subject.save(update_fields=["is_approved", "updated_at"])

    return Response({"id": subject.id, "is_approved": True})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def request_revision(request, student_id):
    subject, err = check_student_access(request, student_id, action=OrderAction.REQUEST_REVISION)
    if err is not None:
        return err

    reason = request.data.get("reason", "revision_requested")
    if not isinstance(reason, str) or not reason.strip() or len(reason) > 1000:
        return Response({"error": "Provide a revision reason of 1 to 1000 characters"}, status=400)

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=subject.order_id).first()
        if order is None:
            return Response({"error": "Order not found"}, status=404)
        if order.status != Order.Status.PROOFING:
            return Response({"error": "This order is not open for client proofing"}, status=400)

        now = timezone.now()
        subject.client_revision_requested_at = now
        subject.client_revision_resolved_at = None
        subject.client_revision_reason = reason.strip()
        subject.is_approved = False
        subject.save(update_fields=[
            "client_revision_requested_at", "client_revision_resolved_at",
            "client_revision_reason", "is_approved", "updated_at",
        ])
        # Keep the current client review session open so the client can review
        # other cards. Active revision records still block batch approval.
        QualityEvent.objects.create(
            order=order,
            subject=subject,
            institution=order.institution,
            event_type=QualityEvent.EventType.REVISION_REQUESTED,
            stage=QualityEvent.Stage.CLIENT_PROOFING,
            code="client_revision_requested",
            message=reason.strip(),
            created_by=request.user,
        )

    return Response({
        "id": subject.pk,
        "client_revision_active": True,
        "client_revision_reason": subject.client_revision_reason,
        "review_status": "revision_requested",
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_subject_reviewed(request, student_id):
    subject, err = check_student_access(request, student_id, action=OrderAction.PROCESS)
    if err:
        return err
    if request.user.profile.role != UserProfile.Role.OPERATOR:
        return Response({"error": "Operator access required"}, status=403)
    if subject.order.status != Order.Status.PROOFING:
        return Response({"error": "This order is not open for operator review"}, status=400)
    if subject.photo_status != Subject.PhotoStatus.PROCESSED or not subject.processed_photo:
        return Response({"error": "A processed ID card is required before marking it reviewed"}, status=400)

    now = timezone.now()
    subject.operator_reviewed_at = now
    updates = ["operator_reviewed_at", "updated_at"]
    if subject.client_revision_requested_at and (
        not subject.client_revision_resolved_at
        or subject.client_revision_requested_at > subject.client_revision_resolved_at
    ):
        subject.client_revision_resolved_at = now
        updates.append("client_revision_resolved_at")
    subject.save(update_fields=updates)
    return Response({"id": subject.pk, "review_status": "reviewed"})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def send_subject_to_manual_review(request, student_id):
    subject, err = check_student_access(request, student_id, action=OrderAction.PROCESS)
    if err:
        return err
    if request.user.profile.role != UserProfile.Role.OPERATOR:
        return Response({"error": "Operator access required"}, status=403)
    if subject.order.status != Order.Status.PROOFING:
        return Response({"error": "This order is not open for operator proofing"}, status=400)

    subject.photo_status = Subject.PhotoStatus.MANUAL_REVIEW
    subject.fail_reason = "error"
    subject.is_approved = False
    subject.operator_reviewed_at = None
    subject.save(update_fields=[
        "photo_status", "fail_reason", "is_approved", "operator_reviewed_at", "updated_at",
    ])
    if subject.order.submitted_for_client_at:
        subject.order.submitted_for_client_at = None
        subject.order.save(update_fields=["submitted_for_client_at", "updated_at"])
    return Response({
        "id": subject.pk,
        "photo_status": subject.photo_status,
        "review_status": "awaiting_review",
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit_order_for_client_approval(request, order_id):
    order, err = check_order_access(request, order_id, action=OrderAction.PROCESS)
    if err:
        return err
    if request.user.profile.role != UserProfile.Role.OPERATOR:
        return Response({"error": "Operator access required"}, status=403)
    if order.status != Order.Status.PROOFING:
        return Response({"error": "Order is not in operator proofing"}, status=400)

    outstanding_revisions = Subject.objects.filter(
        order=order,
        client_revision_requested_at__isnull=False,
    ).filter(
        Q(client_revision_resolved_at__isnull=True)
        | Q(client_revision_resolved_at__lt=F("client_revision_requested_at"))
    ).count()
    if outstanding_revisions:
        return Response({
            "error": "Review all client revision requests before submitting",
            "outstanding_revisions": outstanding_revisions,
        }, status=400)

    order.submitted_for_client_at = timezone.now()
    order.save(update_fields=["submitted_for_client_at", "updated_at"])
    return Response({"id": order.id, "status": order.status, "submitted_for_client_at": order.submitted_for_client_at})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reject_subject_photo(request, student_id):
    subject, err = check_student_access(request, student_id, action=OrderAction.PROCESS)
    if err is not None:
        return err

    return _flag_subject_for_review(
        subject, "rejected",
        allowed_statuses=(Order.Status.PENDING, Order.Status.FAILED, Order.Status.PROOFING),
    )


def _flag_subject_for_review(
    subject,
    reason,
    *,
    allowed_statuses,
    quality_event_type=None,
    actor=None,
):
    if not isinstance(reason, str) or not reason.strip() or len(reason) > 100:
        return Response({"error": "Provide a revision reason of 1 to 100 characters"}, status=400)

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(pk=subject.order_id).first()
        if order is None:
            return Response({"error": "Order not found"}, status=404)
        if order.status not in allowed_statuses:
            return Response({"error": "This order is not open for photo review"}, status=400)

        updated = Subject.objects.filter(pk=subject.pk, order=order).update(
            is_approved=False,
            photo_status=Subject.PhotoStatus.MANUAL_REVIEW,
            fail_reason=reason.strip(),
            updated_at=timezone.now(),
        )
        if not updated:
            return Response({"error": "Subject not found"}, status=404)

        if quality_event_type:
            QualityEvent.objects.create(
                order=order,
                subject=subject,
                institution=order.institution,
                event_type=quality_event_type,
                stage=QualityEvent.Stage.CLIENT_PROOFING,
                code="client_revision_requested",
                message=reason.strip(),
                created_by=actor,
            )

    return Response({"id": subject.pk, "photo_status": Subject.PhotoStatus.MANUAL_REVIEW})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reprocess_student(request, student_id):
    """Reprocess a single subject through the AI pipeline.
    If the photo was manually linked (/manual/ path), bypass QR detection
    and go straight to face crop + ID card render.
    """
    subject, err = check_student_access(request, student_id, action=OrderAction.PROCESS)
    if err:
        return err
    if subject.order.status not in (Order.Status.PENDING, Order.Status.FAILED, Order.Status.PROOFING):
        return Response({"error": "This order is not open for photo processing"}, status=400)

    if not subject.original_photo_url:
        return Response({"error": "No photo available to reprocess"}, status=400)

    subject.photo_status = Subject.PhotoStatus.PENDING
    subject.fail_reason = ""
    subject.is_approved = False
    subject.operator_reviewed_at = None
    subject.save(update_fields=[
        "photo_status", "fail_reason", "is_approved", "operator_reviewed_at", "updated_at",
    ])
    if subject.order.submitted_for_client_at:
        subject.order.submitted_for_client_at = None
        subject.order.save(update_fields=["submitted_for_client_at", "updated_at"])

    # Manually linked photos have no QR code — route to the bypass path
    if "/manual/" in subject.original_photo_url:
        return _process_linked_photo(subject)

    import threading

    from api.services.id_engine import process_single_photo

    def run():
        process_single_photo(subject.original_photo_url, subject.order_id)

    thread = threading.Thread(target=run)
    thread.daemon = True
    thread.start()

    return Response({"message": f"Reprocessing started for {subject.full_name}"})


def _process_linked_photo(subject):
    """
    Process a subject whose photo was manually linked.
    Skips QR detection — goes straight to face crop + ID card render.
    """
    if not subject.original_photo_url:
        return Response({"error": "No photo linked to this subject"}, status=400)

    import threading
    from api.services.id_engine import process_linked_subject_photo

    def run():
        process_linked_subject_photo(subject)

    thread = threading.Thread(target=run)
    thread.daemon = True
    thread.start()

    return Response({"message": f"Processing started for {subject.full_name}"})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def process_linked_photo(request, student_id):
    """API endpoint: POST /students/<student_id>/process-linked/"""
    subject, err = check_student_access(request, student_id, action=OrderAction.PROCESS)
    if err:
        return err
    if subject.order.status not in (Order.Status.PENDING, Order.Status.FAILED, Order.Status.PROOFING):
        return Response({"error": "This order is not open for photo processing"}, status=400)
    return _process_linked_photo(subject)
