from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from api.models.orders import Order
from api.models.subjects import Subject
from api.models.user_profile import UserProfile
from django.db.models import Count
from api.models.coordinator_invite import CoordinatorInvite
from rest_framework.permissions import AllowAny
from api.utils.column_fields import normalizeColumnKey


QUICK_ADD_HIDDEN_COLUMN_KEYS = frozenset({
    'name', 'full name', 'fullname', 'first name', 'firstname', 'middle name', 'middlename', 'middle initial',
    'm.i.', 'mi', 'm i', 'last name', 'lastname', 'surname', 'family name',
    'id', 'student id', 'subject id', 'employee id', 'id number', 'id no', 'student number',
})


def _quick_add_fields(source_columns):
    """Expose XLSX columns Quick Add can collect; name and ID stay system-managed."""
    if not isinstance(source_columns, list):
        return []
    fields = []
    label_counts = {}
    for column in source_columns:
        if not isinstance(column, dict):
            continue
        key = str(column.get('key') or '')
        label = str(column.get('label') or key).strip()
        if not key or not label or normalizeColumnKey(key) in QUICK_ADD_HIDDEN_COLUMN_KEYS:
            continue
        label_key = label.casefold()
        label_counts[label_key] = label_counts.get(label_key, 0) + 1
        if label_counts[label_key] > 1:
            label = f"{label} ({label_counts[label_key]})"
        fields.append({'key': key, 'label': label})
    return fields


def is_coordinator(user):
    try:
        return user.profile.role == UserProfile.Role.COORDINATOR
    except Exception:
        return False

@api_view(['GET'])
@permission_classes([AllowAny])
def validate_invite(request, token):
    """Check if a token is valid before showing the set-password form."""
    try:
        invite = CoordinatorInvite.objects.select_related('user', 'institution').get(token=token)
    except CoordinatorInvite.DoesNotExist:
        return Response({'error': 'Invalid invite link'}, status=404)

    if not invite.is_valid():
        return Response({'error': 'This invite link has expired or already been used'}, status=410)

    return Response({
        'name':             invite.user.first_name,
        'email':            invite.user.email,
        'institution_name': invite.institution.name,
    })


@api_view(['POST'])
@permission_classes([AllowAny])
def accept_invite(request, token):
    """Coordinator sets their password and activates their account."""
    try:
        invite = CoordinatorInvite.objects.select_related('user').get(token=token)
    except CoordinatorInvite.DoesNotExist:
        return Response({'error': 'Invalid invite link'}, status=404)

    if not invite.is_valid():
        return Response({'error': 'This invite link has expired or already been used'}, status=410)

    password = request.data.get('password', '')
    if len(password) < 8:
        return Response({'error': 'Password must be at least 8 characters'}, status=400)

    user = invite.user
    user.set_password(password)
    # Django's default authentication backends reject inactive User records,
    # even when the associated profile has been activated.
    user.is_active = True
    user.save()

    # Activate the profile
    profile = user.profile
    profile.is_active = True
    profile.save()

    # Mark invite as used
    invite.is_used = True
    invite.save()

    # Log them in immediately — return JWT tokens
    from rest_framework_simplejwt.tokens import RefreshToken
    refresh = RefreshToken.for_user(user)

    return Response({
        'message': 'Account activated. Welcome!',
        'tokens': {
            'access':  str(refresh.access_token),
            'refresh': str(refresh),
        }
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def coordinator_orders(request):
    """Returns all orders for the coordinator's institution."""
    if not is_coordinator(request.user):
        return Response({'error': 'Coordinator access required'}, status=403)

    institution = request.user.profile.institution
    if not institution:
        return Response({'error': 'No institution linked to this account'}, status=403)

    orders = Order.objects.filter(
        institution=institution,
        assigned_coordinators=request.user,
    ).annotate(
        total_students=Count('subjects')
    ).values(
        'id', 'school_name', 'batch_name', 'status', 'created_at', 'total_students', 'source_columns'
    )

    return Response([
        {
            **{k: v for k, v in o.items() if k not in {'total_students', 'source_columns'}},
            'student_count': o['total_students'],
            'quick_add_fields': _quick_add_fields(o.get('source_columns')),
        }
        for o in orders
    ])

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def coordinator_search_students(request):
    """
    Searches subjects across all orders belonging to the coordinator's institution.
    Query param: ?q=<name or student_id>
    """
    if not is_coordinator(request.user):
        return Response({'error': 'Coordinator access required'}, status=403)

    institution = request.user.profile.institution
    if not institution:
        return Response({'error': 'No institution linked'}, status=403)

    query = request.GET.get('q', '').strip()
    if not query:
        return Response({'error': 'Query parameter q is required'}, status=400)

    subjects = Subject.objects.filter(
        order__institution=institution,
        order__assigned_coordinators=request.user,
    ).filter(
        full_name__icontains=query
    ).select_related('order').values(
        'id', 'student_id', 'full_name', 'grade_level', 'section',
        'photo_status', 'is_photographed', 'is_walk_in', 'qr_code_url',
        'order__id', 'order__school_name', 'order__batch_name', 'order__status'
    )

    return Response(list(subjects))

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def coordinator_student_list(request, order_id):
    """Returns full student list for an order belonging to the coordinator's institution."""
    if not is_coordinator(request.user):
        return Response({'error': 'Coordinator access required'}, status=403)

    institution = request.user.profile.institution
    if not institution:
        return Response({'error': 'No institution linked'}, status=403)

    try:
        order = Order.objects.get(
            id=order_id,
            institution=institution,
            assigned_coordinators=request.user,
        )
    except Order.DoesNotExist:
        return Response({'error': 'Order not found'}, status=404)

    students = Subject.objects.filter(order=order).values(
        'id', 'student_id', 'full_name', 'grade_level', 'section',
        'photo_status', 'is_photographed', 'is_walk_in', 'qr_code_url'
    ).order_by('full_name')

    return Response(list(students))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_photographed(request, student_id):
    """Toggle is_photographed for a subject. Coordinator only."""
    if not is_coordinator(request.user):
        return Response({'error': 'Coordinator access required'}, status=403)

    try:
        subject = Subject.objects.select_related('order__institution').get(id=student_id)
    except Subject.DoesNotExist:
        return Response({'error': 'Subject not found'}, status=404)

    if (
        subject.order.institution != request.user.profile.institution
        or not subject.order.assigned_coordinators.filter(pk=request.user.pk).exists()
    ):
        return Response({'error': 'Access denied'}, status=403)

    subject.is_photographed = not subject.is_photographed
    subject.save(update_fields=['is_photographed'])

    return Response({'id': subject.id, 'is_photographed': subject.is_photographed})

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def coordinator_proofing_orders(request):
    """Returns orders in PROOFING status for the coordinator's institution."""
    if not is_coordinator(request.user):
        return Response({'error': 'Coordinator access required'}, status=403)

    institution = request.user.profile.institution
    if not institution:
        return Response({'error': 'No institution linked'}, status=403)

    orders = Order.objects.filter(
        institution=institution,
        status=Order.Status.PROOFING,
        assigned_coordinators=request.user,
    ).values('id', 'school_name', 'batch_name', 'student_count')

    return Response(list(orders))

