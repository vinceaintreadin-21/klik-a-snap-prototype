from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from django.db.models import Q, TextField
from django.db.models.functions import Cast
from api.models.processing_attempt import ProcessingAttempt
from api.models.processing_log import ProcessingLog 
from api.models.admin_audit_log import AdminAuditLog 
from api.models.user_profile import UserProfile 
from api.utils.date_ranges import apply_period_bounds, get_period_bounds

def is_admin(user):
    try:
        return user.profile.role == UserProfile.Role.ADMIN 
    except: 
        return False 

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_processing_logs(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)
    
    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    logs = ProcessingLog.objects.select_related('order', 'created_by').all()

    # Optional filters are shared between pipeline events and processing attempts.
    order_id = request.query_params.get('order_id')
    level = request.query_params.get('level')
    fail_reason = request.query_params.get('fail_reason')
    search = request.query_params.get('search', '').strip()

    if order_id:
        try:
            order_id = int(order_id)
        except (TypeError, ValueError):
            return Response({'error': 'order_id must be an integer.'}, status=400)
        logs = logs.filter(order_id=order_id)
    logs = apply_period_bounds(logs, 'created_at', start, end)
    if search:
        search_query = (
            Q(message__icontains=search)
            | Q(details_text__icontains=search)
        )
        if search.isdigit():
            search_query |= Q(order_id=int(search))
        logs = logs.annotate(details_text=Cast('details', output_field=TextField())).filter(search_query)
    if fail_reason:
        logs = logs.filter(details__fail_reason=fail_reason)

    attempts = ProcessingAttempt.objects.select_related('order', 'subject').all()
    if order_id:
        attempts = attempts.filter(order_id=order_id)
    attempts = apply_period_bounds(attempts, 'created_at', start, end)
    fail_reason_options = list(
        attempts.exclude(fail_reason='').values_list('fail_reason', flat=True).distinct().order_by('fail_reason')
    )
    if fail_reason:
        attempts = attempts.filter(fail_reason=fail_reason)
    if search:
        search_query = (
            Q(source_photo_url__icontains=search)
            | Q(subject__full_name__icontains=search)
            | Q(subject__student_id__icontains=search)
            | Q(decoded_qr_data__icontains=search)
        )
        if search.isdigit():
            search_query |= Q(order_id=int(search))
        attempts = attempts.filter(search_query)

    # Keep the severity totals stable while a severity chip is selected.
    summary_attempts = attempts
    summary_logs = logs
    if level:
        logs = logs.filter(level=level.upper())
        level_filter = level.upper()
        outcome_by_level = {
            'INFO': ProcessingAttempt.Outcome.PROCESSED,
            'WARNING': ProcessingAttempt.Outcome.MANUAL_REVIEW,
            'ERROR': ProcessingAttempt.Outcome.ERROR,
            'CRITICAL': ProcessingAttempt.Outcome.ERROR,
        }
        if level_filter in outcome_by_level:
            attempts = attempts.filter(outcome=outcome_by_level[level_filter])
    # ProcessingAttempt is the per-photo event source. Merge it with batch/system
    # ProcessingLog records while fetching only enough rows from each source for
    # this page; sorting the merged candidates preserves globally newest-first order.
    attempt_count = attempts.count()
    log_count = logs.count()
    total_count = attempt_count + log_count
    try:
        page = max(1, int(request.query_params.get('page', 1)))
        page_size = min(100, max(1, int(request.query_params.get('page_size', 20))))
    except (TypeError, ValueError):
        return Response({'error': 'page and page_size must be integers.'}, status=400)
    offset = (page - 1) * page_size
    candidate_limit = offset + page_size

    attempt_rows = list(attempts.order_by('-created_at', '-id')[:candidate_limit])
    log_rows = list(logs.order_by('-created_at', '-id')[:candidate_limit])

    def photo_name(url):
        return url.split('?', 1)[0].rstrip('/').rsplit('/', 1)[-1] if url else ''

    event_rows = []
    for attempt in attempt_rows:
        if attempt.outcome == ProcessingAttempt.Outcome.PROCESSED:
            event_level = 'INFO'
            message = f'Photo processed for {attempt.subject.full_name}' if attempt.subject else 'Photo processed successfully'
        elif attempt.outcome == ProcessingAttempt.Outcome.MANUAL_REVIEW:
            event_level = 'WARNING'
            message = f'{attempt.fail_reason.replace("_", " ").capitalize() or "Photo needs review"}; sent to Manual Review'
        else:
            event_level = 'ERROR'
            message = f'Photo processing failed: {attempt.fail_reason.replace("_", " ") or "system error"}'
        event_rows.append({
            'id': f'attempt-{attempt.id}',
            'order_id': attempt.order_id,
            'level': event_level,
            'message': message,
            'details': {
                'fail_reason': attempt.fail_reason,
                'detector': attempt.detector,
                'duration_ms': attempt.elapsed_ms,
                'subject': attempt.subject.full_name if attempt.subject else None,
                'technical_message': attempt.stage,
            },
            'fail_reason': attempt.fail_reason,
            'photo': photo_name(attempt.source_photo_url),
            'photo_url': attempt.source_photo_url,
            'created_at': attempt.created_at,
            'created_by': None,
        })

    for log in log_rows:
        details = log.details if isinstance(log.details, dict) else {}
        event_rows.append({
            'id': f'log-{log.id}',
            'order_id': log.order_id,
            'level': log.level,
            'message': log.message,
            'details': details,
            'fail_reason': details.get('fail_reason', ''),
            'photo': photo_name(details.get('photo_url') or details.get('source_photo_url') or details.get('photo')),
            'photo_url': details.get('photo_url') or details.get('source_photo_url') or '',
            'created_at': log.created_at,
            'created_by': log.created_by.username if log.created_by else None,
        })

    event_rows.sort(key=lambda row: (row['created_at'], row['id']), reverse=True)
    page_rows = event_rows[offset:offset + page_size]

    summary = {
        'total': summary_attempts.count() + summary_logs.count(),
        'info': summary_attempts.filter(outcome=ProcessingAttempt.Outcome.PROCESSED).count() + summary_logs.filter(level='INFO').count(),
        'warning': summary_attempts.filter(outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW).count() + summary_logs.filter(level='WARNING').count(),
        'error': summary_attempts.filter(outcome=ProcessingAttempt.Outcome.ERROR).count() + summary_logs.filter(level__in=['ERROR', 'CRITICAL']).count(),
    }

    return Response({
        'logs': page_rows,
        'count': total_count,
        'page': page,
        'page_size': page_size,
        'total_pages': max(1, (total_count + page_size - 1) // page_size),
        'summary': summary,
        'fail_reasons': fail_reason_options,
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_error_logs(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)

    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    logs = ProcessingLog.objects.select_related('order', 'created_by').filter(
        level__in=['ERROR', 'CRITICAL']
    )

    #Optional filters
    order_id = request.query_params.get('order_id')

    if order_id:
        logs = logs.filter(order=order_id)
    logs = apply_period_bounds(logs, 'created_at', start, end)

    logs = logs.order_by('-created_at')

    return Response({
        'error_count': logs.count(),
        'logs': [
            {
                'id': log.id,
                'order_id': log.order_id,
                'order_name': str(log.order),
                'level': log.level,
                'message': log.message,
                'details': log.details,
                'created_at': log.created_at,
                'created_by': log.created_by.username if log.created_by else None,
            }
            for log in logs
        ]
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_audit_logs(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)
    
    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    logs = AdminAuditLog.objects.select_related('admin_user').all()

    #Optional filters
    admin_username = request.query_params.get('admin_user')
    action = request.query_params.get('action')
    target_model = request.query_params.get('target_model')

    logs = apply_period_bounds(logs, 'created_at', start, end)
    available_actions = list(logs.values_list('action', flat=True).distinct().order_by('action'))
    available_admins = list(
        logs.exclude(admin_user__isnull=True)
        .values_list('admin_user__username', flat=True).distinct().order_by('admin_user__username')
    )

    if admin_username:
        logs = logs.filter(admin_user__username=admin_username)
    if action:
        logs = logs.filter(action=action.upper())
    if target_model:
        logs = logs.filter(target_model=target_model.upper())

    search = request.query_params.get('search', '').strip()
    if search:
        query = (
            Q(admin_user__username__icontains=search)
            | Q(action__icontains=search)
            | Q(target_model__icontains=search)
            | Q(details_text__icontains=search)
        )
        if search.isdigit():
            query |= Q(target_id=int(search))
        logs = logs.annotate(details_text=Cast('details', output_field=TextField())).filter(query)

    try:
        page = max(1, int(request.query_params.get('page', 1)))
        page_size = min(100, max(1, int(request.query_params.get('page_size', 20))))
    except (TypeError, ValueError):
        return Response({'error': 'page and page_size must be integers.'}, status=400)

    logs = logs.order_by('-created_at', '-id')
    total_count = logs.count()
    offset = (page - 1) * page_size

    return Response({
        'count': total_count,
        'page': page,
        'page_size': page_size,
        'total_pages': max(1, (total_count + page_size - 1) // page_size),
        'available_actions': available_actions,
        'available_admins': available_admins,
        'logs': [
            {
                'id': log.id,
                'admin_user': log.admin_user.username if log.admin_user else None, 
                'action': log.action,
                'target_model': log.target_model,
                'target_id': log.target_id,
                'details': log.details,
                'created_at': log.created_at
            }
            for log in logs[offset:offset + page_size]
        ]
    })
