from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from django.db.models import Q
from django.contrib.auth.models import User
from django.utils import timezone
from django.utils.crypto import get_random_string
from api.models.user_profile import UserProfile
from api.models.institution import Institution
from api.models.subjects import Subject
from api.models.orders import Order
from api.models.processing_attempt import ProcessingAttempt
from api.models.quality_event import QualityEvent
from django.db.models.functions import TruncMonth
from django.db.models import Count, Min, Max, Avg, F, ExpressionWrapper, DurationField
from api.utils.date_ranges import apply_period_bounds, get_period_bounds


def is_admin(user):
    try:
        return user.profile.role == UserProfile.Role.ADMIN
    except Exception as e:
        return False

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_analytics_overview(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)
    
    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    orders = apply_period_bounds(Order.objects.all(), 'created_at', start, end)
    completed_orders = apply_period_bounds(
        Order.objects.filter(
            status=Order.Status.COMPLETED,
            completed_at__isnull=False,
        ),
        'completed_at', start, end,
    )

    total_ids = Subject.objects.filter(order__in=completed_orders).count()
    total_orders = orders.count()
    pending_orders = orders.filter(status__in=['PENDING', 'PROCESSING', 'PROOFING', 'PRINTING']).count()
    active_institutions = Institution.objects.filter(status='ACTIVE').count()
    active_operators = UserProfile.objects.filter(role='OPERATOR', is_active=True).count()
    
    avg_data = completed_orders.annotate(
        turnaround=ExpressionWrapper(
            F('completed_at') - F('created_at'),
            output_field=DurationField()
        )
    ).aggregate(avg_turnaround=Avg('turnaround'))

    avg = avg_data['avg_turnaround']
    avg_days = round(avg.total_seconds() / 86400, 1) if avg else None
    
    return Response({
        'total_ids': total_ids,
        'total_orders': total_orders,
        'pending_orders': pending_orders,   
        'active_institutions': active_institutions,
        'active_operators': active_operators,
        'avg_turnaround_days': avg_days
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_orders_per_month(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    created_orders = apply_period_bounds(Order.objects.all(), 'created_at', start, end)
    completed_orders = apply_period_bounds(
        Order.objects.filter(
            status=Order.Status.COMPLETED,
            completed_at__isnull=False,
        ),
        'completed_at', start, end,
    )

    created_data = (
        created_orders
        .annotate(month=TruncMonth('created_at'))
        .values('month')
        .annotate(count=Count('id'))
        .order_by('month')
    )
    completed_data = (
        completed_orders
        .annotate(month=TruncMonth('completed_at'))
        .values('month')
        .annotate(count=Count('id'))
        .order_by('month')
    )
    produced_ids_data = (
        Subject.objects.filter(order__in=completed_orders)
        .annotate(month=TruncMonth('order__completed_at'))
        .values('month')
        .annotate(count=Count('pk'))
        .order_by('month')
    )
    created_by_month = {row['month'].strftime('%Y-%m'): row['count'] for row in created_data}
    completed_by_month = {row['month'].strftime('%Y-%m'): row['count'] for row in completed_data}
    ids_by_month = {row['month'].strftime('%Y-%m'): row['count'] for row in produced_ids_data}
    months = sorted(set(created_by_month) | set(completed_by_month) | set(ids_by_month))

    return Response({
        'orders_per_month': [
            {
                'month': month,
                'count': created_by_month.get(month, 0),
                'created': created_by_month.get(month, 0),
                'completed': completed_by_month.get(month, 0),
                'ids_produced': ids_by_month.get(month, 0),
            }
            for month in months
        ]
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_manual_review_rate(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    subjects = apply_period_bounds(Subject.objects.all(), 'created_at', start, end)
    total_subjects = subjects.count()
    manual_review_subjects = subjects.filter(photo_status=Subject.PhotoStatus.MANUAL_REVIEW).count()
    
    if total_subjects == 0:
        return Response({
            'rate': 0,
            'manual_review_count': 0,
            'total_subjects': 0
        })
    
    rate = round((manual_review_subjects / total_subjects) * 100, 2)
    return Response({
        'rate': rate,
        'manual_review_count': manual_review_subjects,
        'total_subjects': total_subjects
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_avg_turnaround(request):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    completed_orders = apply_period_bounds(Order.objects.filter(
        status=Order.Status.COMPLETED,
        completed_at__isnull=False,
        created_at__isnull=False,
    ), 'completed_at', start, end).annotate(
        turnaround=ExpressionWrapper(
            F('completed_at') - F('created_at'),
            output_field=DurationField()
        )
    )

    avg = completed_orders.aggregate(avg_turnaround=Avg('turnaround'))['avg_turnaround']

    if avg is None:
        return Response({
            'avg_turnaround_days': None,
            'avg_turnaround_hours': None,
            'completed_order_count': 0,
            'message': 'No completed orders yet'
        })

    total_seconds      = avg.total_seconds()
    avg_days           = round(total_seconds / 86400, 1)
    avg_hours          = round(total_seconds / 3600, 1)
    completed_count = completed_orders.count()

    return Response({
        'avg_turnaround_days':  avg_days,
        'avg_turnaround_hours': avg_hours,
        'completed_order_count': completed_count,
    })

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_pipeline_metrics(request):
    if not is_admin(request.user):
        return Response({
            "error": "Admin access required"
        }, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    attempts = apply_period_bounds(ProcessingAttempt.objects.all(), 'created_at', start, end)

    scored = Q(
        detector="mediapipe",
        face_confidence__gte=0,
        face_confidence__lte=1
    )

    stats = attempts.aggregate(
        total=Count("pk"),
        processed=Count(
            "pk", filter=Q(outcome=ProcessingAttempt.Outcome.PROCESSED)
        ),
        manual_review=Count(
            "pk", filter=Q(outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW)
        ),
        errors=Count(
            "pk", filter=Q(outcome=ProcessingAttempt.Outcome.ERROR)
        ),
        avg_elapsed_ms=Avg("elapsed_ms"),
        qr_known=Count("pk", filter=Q(qr_detected__isnull=False)),
        qr_detected=Count("pk", filter=Q(qr_detected=True)),
        record_match_known=Count("pk", filter=Q(record_matched__isnull=False)),
        record_matched=Count("pk", filter=Q(record_matched=True)),
        low=Count("pk", filter=scored & Q(face_confidence__lt=0.70)),
        medium=Count(
            "pk",
            filter=scored & Q(face_confidence__gte=0.70, face_confidence__lt=0.90),
        ),
        high=Count("pk", filter=scored & Q(face_confidence__gte=0.90)),
    )

    total = stats["total"]
    average = stats["avg_elapsed_ms"]
    by_reason = list(
        attempts.exclude(fail_reason="")
        .values("fail_reason")
        .annotate(count=Count("pk"))
        .order_by("-count", "fail_reason")
    )
    by_detector = list(
        attempts.exclude(detector="")
        .values("detector")
        .annotate(count=Count("pk"), avg_elapsed_ms=Avg("elapsed_ms"))
        .order_by("-count", "detector")
    )
    by_batch = list(
        attempts.values(
            "order_id",
            "order__school_name",
            "order__batch_name",
            "order__institution__name",
        )
        .annotate(
            total_attempts=Count("pk"),
            processed=Count("pk", filter=Q(outcome=ProcessingAttempt.Outcome.PROCESSED)),
            average_elapsed_ms=Avg("elapsed_ms"),
            started_at=Min("started_at"),
            finished_at=Max("finished_at"),
        )
        .order_by("-order_id")
    )
    batch_metrics = []
    for row in by_batch:
        started_at = row["started_at"]
        finished_at = row["finished_at"]
        total_elapsed_ms = (
            round((finished_at - started_at).total_seconds() * 1000)
            if started_at and finished_at else None
        )
        batch_metrics.append({
            **row,
            "total_elapsed_ms": total_elapsed_ms,
            "average_elapsed_ms": round(row["average_elapsed_ms"], 1)
                if row["average_elapsed_ms"] is not None else None,
        })

    return Response({
        "total_attempts": total,
        "processed": stats["processed"],
        "manual_review": stats["manual_review"],
        "unexpected_errors": stats["errors"],
        "success_rate": round(stats["processed"] * 100 / total, 2) if total else None,
        "manual_review_rate": (
            round(stats["manual_review"] * 100 / total, 2) if total else None
        ),
        "avg_elapsed_ms": round(average, 1) if average is not None else None,
        "qr_detection_known_attempts": stats["qr_known"],
        "qr_detected": stats["qr_detected"],
        "qr_decode_rate": round(stats["qr_detected"] * 100 / stats["qr_known"], 2)
            if stats["qr_known"] else None,
        "record_match_known_attempts": stats["record_match_known"],
        "record_matched": stats["record_matched"],
        "record_match_rate": round(stats["record_matched"] * 100 / stats["record_match_known"], 2)
            if stats["record_match_known"] else None,
        "scored_attempts": stats["low"] + stats["medium"] + stats["high"],
        "confidence_bins": [
            {"range": "Below 70%", "count": stats["low"]},
            {"range": "70% to <90%", "count": stats["medium"]},
            {"range": "90%–100%", "count": stats["high"]},
        ],
        "by_failure_reason": by_reason,
        "by_detector": [
            {
                **row,
                "avg_elapsed_ms": round(row["avg_elapsed_ms"], 1)
                    if row["avg_elapsed_ms"] is not None else None,
            }
            for row in by_detector
        ],
        "processing_time_by_batch": batch_metrics,
    })

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_sla_metrics(request):
    if not is_admin(request.user):
        return Response({"error": "Admin access required"}, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    completed = apply_period_bounds(
        Order.objects.filter(
            status=Order.Status.COMPLETED,
            completed_at__isnull=False,
            deadline__isnull=False,
        ),
        "completed_at",
        start,
        end,
    )

    total_with_deadline = 0
    on_time_count = 0
    late_days = []

    for completed_at, deadline in completed.values_list("completed_at", "deadline"):
        completed_date = timezone.localtime(completed_at).date()
        days_late = (completed_date - deadline).days
        total_with_deadline += 1

        if days_late <= 0:
            on_time_count += 1
        else:
            late_days.append(days_late)

    return Response({
        "completed_with_deadline": total_with_deadline,
        "on_time_count": on_time_count,
        "on_time_rate": round(on_time_count * 100 / total_with_deadline, 2)
            if total_with_deadline else None,
        "average_days_late": round(sum(late_days) / len(late_days), 1)
            if late_days else 0,
        "late_order_count": len(late_days),
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_quality_metrics(request):
    if not is_admin(request.user):
        return Response({"error": "Admin access required"}, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    events = apply_period_bounds(QualityEvent.objects.all(), "created_at", start, end)
    validation_events = events.filter(event_type=QualityEvent.EventType.VALIDATION_FLAG)
    revision_events = events.filter(event_type=QualityEvent.EventType.REVISION_REQUESTED)
    preprint_events = events.filter(event_type=QualityEvent.EventType.PREPRINT_ERROR)

    processed_attempts = apply_period_bounds(
        ProcessingAttempt.objects.filter(
            outcome=ProcessingAttempt.Outcome.PROCESSED,
            subject_id__isnull=False,
        ),
        "created_at", start, end,
    )
    processed_subject_count = processed_attempts.values("subject_id").distinct().count()
    revised_subject_count = revision_events.exclude(
        subject_id__isnull=True
    ).values("subject_id").distinct().count()
    processing_failures = apply_period_bounds(
        ProcessingAttempt.objects.filter(
            outcome__in=[
                ProcessingAttempt.Outcome.MANUAL_REVIEW,
                ProcessingAttempt.Outcome.ERROR,
            ]
        ),
        "created_at", start, end,
    )

    errors_by_stage = [
        {"stage": QualityEvent.Stage.DATA_VALIDATION, "count": validation_events.count()},
        {"stage": QualityEvent.Stage.PHOTO_PROCESSING, "count": processing_failures.count()},
        {"stage": QualityEvent.Stage.CLIENT_PROOFING, "count": revision_events.count()},
        {"stage": QualityEvent.Stage.PREPRINT, "count": preprint_events.count()},
    ]
    validation_by_code = list(
        validation_events.values("code")
        .annotate(count=Count("pk"))
        .order_by("-count", "code")
    )

    validation_count = validation_events.count()
    revision_count = revision_events.count()
    return Response({
        "validation_flags": validation_count,
        "validation_by_code": validation_by_code,
        "proofing_revision_events": revision_count,
        "revised_subjects": revised_subject_count,
        "processed_subjects": processed_subject_count,
        "revision_rate": round(revised_subject_count * 100 / processed_subject_count, 2)
            if processed_subject_count else None,
        "preprint_error_count": preprint_events.count(),
        "errors_by_stage": errors_by_stage,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def get_operator_productivity(request):
    if not is_admin(request.user):
        return Response({"error": "Admin access required"}, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    attempts = apply_period_bounds(
        ProcessingAttempt.objects.filter(order__assigned_operator__isnull=False),
        "created_at", start, end,
    )
    attempt_rows = attempts.values(
        "order__assigned_operator_id",
        "order__assigned_operator__username",
    ).annotate(
        processing_attempts=Count("pk"),
        processed_subjects=Count(
            "subject_id",
            filter=Q(outcome=ProcessingAttempt.Outcome.PROCESSED),
            distinct=True,
        ),
        approved_subjects=Count(
            "subject_id",
            filter=Q(
                outcome=ProcessingAttempt.Outcome.PROCESSED,
                subject__is_approved=True,
            ),
            distinct=True,
        ),
        average_processing_ms=Avg("elapsed_ms"),
    )

    completed_orders = apply_period_bounds(
        Order.objects.filter(
            status=Order.Status.COMPLETED,
            completed_at__isnull=False,
            assigned_operator__isnull=False,
        ),
        "completed_at", start, end,
    )
    completed_rows = completed_orders.values(
        "assigned_operator_id",
        "assigned_operator__username",
    ).annotate(completed_orders=Count("pk"))

    metrics = {}
    for row in attempt_rows:
        operator_id = row["order__assigned_operator_id"]
        metrics[operator_id] = {
            "operator_id": operator_id,
            "username": row["order__assigned_operator__username"],
            "completed_orders": 0,
            "processing_attempts": row["processing_attempts"],
            "processed_subjects": row["processed_subjects"],
            "approved_subjects": row["approved_subjects"],
            "approval_rate": round(
                row["approved_subjects"] * 100 / row["processed_subjects"], 2
            ) if row["processed_subjects"] else None,
            "average_processing_ms": round(row["average_processing_ms"], 1)
                if row["average_processing_ms"] is not None else None,
        }

    for row in completed_rows:
        operator_id = row["assigned_operator_id"]
        metrics.setdefault(operator_id, {
            "operator_id": operator_id,
            "username": row["assigned_operator__username"],
            "processing_attempts": 0,
            "processed_subjects": 0,
            "approved_subjects": 0,
            "approval_rate": None,
            "average_processing_ms": None,
        })["completed_orders"] = row["completed_orders"]

    return Response({
        "operators": sorted(
            metrics.values(),
            key=lambda item: (-item["completed_orders"], item["username"] or ""),
        )
    })
