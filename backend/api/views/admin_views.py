from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from django.core.mail import send_mail
from django.contrib.auth.models import User
from api.models.account_invite import AccountInvite
from datetime import timedelta
from django.conf import settings
from django.utils import timezone
from django.utils.crypto import get_random_string
from django.db.models import Count, Q
from api.models.user_profile import UserProfile
from api.models.orders import Order
from api.models.subjects import Subject
from api.models.admin_audit_log import AdminAuditLog 
from api.utils.emails import send_transactional_email
from api.utils.date_ranges import apply_period_bounds, get_period_bounds

def is_admin(user): 
    try:
        return user.profile.role == UserProfile.Role.ADMIN
    except Exception as e:
        return False

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_operators(request):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)
    
    operators = UserProfile.objects.filter(
        role = UserProfile.Role.OPERATOR
    ).select_related('user', 'deactivated_by').annotate(
        order_count=Count('user__assigned_orders', distinct=True),
        active_order_count=Count(
            'user__assigned_orders',
            filter=~Q(user__assigned_orders__status__in=[
                Order.Status.COMPLETED,
                Order.Status.CANCELLED,
                Order.Status.FAILED,
            ]),
            distinct=True,
        ),
    ).values(
        'id',
        'user__id',
        'user__username',
        'user__first_name',
        'user__last_name',
        'user__email',
        'user__date_joined',
        'is_active',
        'last_password_reset',
        'deactivated_at',
        'deactivated_by__username',
        'order_count',
        'active_order_count',
    )
    
    return Response(list(operators))

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_operator(request):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)
    
    username = request.data.get('username', '').strip()
    email = request.data.get('email', '').strip()
    full_name = request.data.get('full_name', '').strip()
    
    if not full_name or not username or not email:
        return Response({'error': 'Full name, username and work email are required'}, status=400)

    if User.objects.filter(username=username).exists():
        return Response({'error': 'Username already taken'}, status=400)

    if User.objects.filter(email=email).exists():
        return Response({'error': 'Email already in use'}, status=400)


    #New implementation: Creates user with unusable password, they set it via invite link
    name_parts = full_name.split(maxsplit=1)
    user = User.objects.create_user(
        username = username,
        email = email,
        first_name = name_parts[0],
        last_name = name_parts[1] if len(name_parts) > 1 else '',
        password=None,
        is_active=False
    )
    
    profile = user.profile
    profile.role = UserProfile.Role.OPERATOR
    profile.is_active = False
    profile.save()

    #Create invite token
    invite = AccountInvite.objects.create(
        user=user,
        invite_type='OPERATOR',
        expires_at=timezone.now() + timedelta(hours=72)
    )

    base_url = settings.FRONTEND_BASE_URL

    invite_url = f"{base_url}/activate/{invite.token}/"

    send_transactional_email(
        subject='Your QueueBits Operator Account',
        message=f'Hi {full_name},\n\nYour operator account has been created.\n\nSet your password here:\n{invite_url}\n\nThis link expires in 72 hours.',
        recipient_list=[email],
    )
    
    return Response({
        'message': 'Operator created. Activation email sent.',
        'operator_id': profile.id,
        'full_name': full_name,
        'username': user.username,
        'email': user.email,
    }, status = 201)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def operator_detail(request, id):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    try:
        profile = UserProfile.objects.select_related(
            'user', 'deactivated_by'
        ).get(id = id, role = UserProfile.Role.OPERATOR)
    except UserProfile.DoesNotExist:
        return Response({'error': 'Operator not found'}, status=404)
    
    return Response({
        'id': profile.id,
        'user_id': profile.user.id,
        'username': profile.user.username,
        'email': profile.user.email,
        'is_active': profile.is_active,
        'date_joined': profile.user.date_joined,
        'last_password_reset': profile.last_password_reset,
        'deactivated_at': profile.deactivated_at,
        'deactivated_by': profile.deactivated_by.username if profile.deactivated_by else None,
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_operator(request, id):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    try:
        profile = UserProfile.objects.select_related('user').get(
            id = id,
            role = UserProfile.Role.OPERATOR
        )
    except UserProfile.DoesNotExist:
        return Response({'error': 'Operator not found'}, status=404)

    data = request.data
    
    #Update info
    new_username = data.get('username', '').strip()
    if new_username:
        if User.objects.exclude(id=profile.user.id).filter(username=new_username).exists():
            return Response({'error': 'Username already taken'}, status=400)
        profile.user.username = new_username

    new_email = data.get('email', '').strip()
    if new_email:
        if User.objects.exclude(id=profile.user.id).filter(email=new_email).exists():
            return Response({'error': 'Email already in use'}, status=400)
        profile.user.email = new_email
        
    #Deactivation
    if 'is_active' in data:
        new_status = bool(data['is_active'])
        profile.is_active = new_status
        profile.user.is_active = new_status 
        
        if not new_status:
            #Deactivating
            profile.deactivated_at = timezone.now()
            profile.deactivated_by = request.user
        else: 
            #Reactivating
            profile.deactivated_at = None
            profile.deactivated_by = None
    
    profile.user.save()
    profile.save()
    
    return Response({
        'message': 'Operator updated successfully'
    })
    
@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def reset_password(request, id):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)
    
    try:
        profile = UserProfile.objects.select_related('user').get(
            id = id,
            role = UserProfile.Role.OPERATOR    
        )
    except UserProfile.DoesNotExist:
        return Response({
            'error': 'Operator not found'
        }, status = 404)
        
    new_password = get_random_string(
        length = 12,
        allowed_chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%'
    )
    
    profile.user.set_password(new_password)
    profile.user.save()
    
    profile.last_password_reset = timezone.now()
    profile.save()
    
    return Response({
        'message': 'Password reset successfully.',
        'temp_password': new_password
    }) 
           
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def delete_operator(request, id):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    try:
        profile = UserProfile.objects.select_related('user').get(
            id=id, role=UserProfile.Role.OPERATOR
        )
    except UserProfile.DoesNotExist:
        return Response({'error': 'Operator not found'}, status=404)

    assigned_count = profile.user.assigned_orders.count()
    if assigned_count > 0:
        return Response({
            'error': f'Cannot delete — operator has {assigned_count} assigned order(s). Deactivate instead.'
        }, status=400)

    profile.user.delete() 
    return Response({'message': 'Operator deleted successfully.'}, status=200)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_all_orders(request):
    if not is_admin(request.user):
        return Response({
            'error': 'Admin access required'
        }, status=403)
    
    start, end, error = get_period_bounds(request)
    if error:
        return Response(error, status=400)

    orders = Order.objects.select_related('institution', 'assigned_operator').annotate(
        processed_count=Count(
            'subjects',
            filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED),
        ),
    ).values(
        'id',
        'institution_id',
        'institution__name',
        'school_name',
        'batch_name',
        'student_count',
        'processed_count',
        'status',
        'deadline',
        'created_at',
        'completed_at',
        'assigned_operator__username'
    )

    status_filter = request.query_params.get('status')
    institution_id = request.query_params.get('institution_id')
    if status_filter:
        orders = orders.filter(status=status_filter.upper())
    if institution_id:
        orders = orders.filter(institution_id=institution_id)
    orders = apply_period_bounds(orders, 'created_at', start, end)
    
    orders = orders.order_by('-created_at')
    
    return Response({
        'orders': list(orders)
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def assign_operator(request, order_id): 
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    operator_id = request.data.get('operator_id')  

    try:
        order = Order.objects.get(id=order_id)  
    except Order.DoesNotExist:
        return Response({'error': 'Order not found'}, status=404)

    if operator_id is None:
        order.assigned_operator = None
    else:
        try:
            profile = UserProfile.objects.get(user__id=operator_id, role=UserProfile.Role.OPERATOR, is_active=True)
        except UserProfile.DoesNotExist:
            return Response({'error': 'Operator not found'}, status=404)
        order.assigned_operator = profile.user

    order.save()

    return Response({
        'message': 'Operator assignment updated',
        'order_id': order.id,
        'assigned_operator': order.assigned_operator.username if order.assigned_operator else None
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def override_order_status(request, order_id):
    if not is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    try:
        order = Order.objects.get(id=order_id)
    except Order.DoesNotExist:
        return Response({'error': 'Order not found'}, status=404)

    new_status = request.data.get('status')
    reason = request.data.get('reason', '')

    if new_status not in [choice[0] for choice in Order.Status.choices]:
        return Response({'error': 'Invalid status'}, status=400)

    old_status = order.status
    order.status = new_status
    order.save()

    AdminAuditLog.objects.create(
        admin_user=request.user,
        action='OVERRIDE_ORDER_STATUS',
        target_model='Order',
        target_id=order.id,
        details={
            'old_status': old_status,
            'new_status': new_status,
            'reason': reason
        }
    )

    return Response({
        'message': 'Order status overridden',
        'order_id': order.id,
        'old_status': old_status,
        'new_status': order.status
    })
