from django.http import FileResponse, JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from django.db.models import Count, F, Q, Exists, OuterRef
from api.models.id_layout import IDLayout
from api.services.order_workflow import get_order_workflow
from django.db import transaction
from api.services.qr_service import bulk_generate_qr_codes
from api.services.id_engine import finalize_order_production
from api.services.order_service import create_full_order
from rest_framework.decorators import api_view, permission_classes, parser_classes
from api.models.orders import Order
from api.models.deferred_order_row import DeferredOrderRow
from api.models.quality_event import QualityEvent
from api.models.subjects import Subject
from api.models.processing_attempt import ProcessingAttempt
from api.models.uploaded_photo import UploadedPhoto
from api.services.processing_service import start_processing_queue
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser
from django.conf import settings
from api.models.user_profile import UserProfile
from api.utils.permissions import check_order_access, check_student_access, OrderAction
from api.utils.column_fields import buildFieldDescriptors, normalizeColumnKey
import os
import re
import zipfile
from io import BytesIO
import threading
import json
from django.utils import timezone
from uuid import uuid4
import requests
import cloudinary


# Download all QR codes for an order as a ZIP file
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download_qr_codes(request, order_id):
    order, err = check_order_access(request, order_id)
    if err:
        return err

    try:
        students = Subject.objects.filter(order=order).exclude(qr_code_url__isnull=True).exclude(qr_code_url='')
        
        if not students.exists():
            return Response({'error': 'No QR codes found'}, status=404)
        
        zip_buffer = BytesIO()
        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
            for student in students:
                if student.qr_code_url:
                    try:
                        response = requests.get(student.qr_code_url, timeout=10)
                        if response.status_code == 200 and len(response.content) > 0:
                            clean_name = student.full_name.replace(' ', '_')
                            filename = f"{student.student_id}_{clean_name}.png"
                            zip_file.writestr(filename, response.content)
                        else:
                            print(f"Warning: Could not download QR for student {student.id}")
                    except Exception as e:
                        print(f"Error downloading QR for student {student.id}: {e}")
        
        zip_buffer.seek(0)
        content = zip_buffer.getvalue()
        
        if not content or len(content) < 100:
            return Response({'error': 'Generated ZIP was empty'}, status=500)
        
        response = HttpResponse(content, content_type='application/zip')
        response['Content-Disposition'] = f'attachment; filename="qr_codes_order_{order_id}.zip"'
        return response

    except Exception as e:
        return Response({'error': str(e)}, status=500)

# Get single student QR code
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_student_qr(request, student_id):
    student, err = check_student_access(request, student_id)
    if err:
        return err
    if not student.qr_code_image:
        return Response({'error': 'QR code not generated yet'}, status=404)
    return Response(student.qr_code_image.read(), content_type='image/png')

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def order_controller(request):
    if request.method == 'GET':
        return _list_orders(request)
    return _create_order(request)

def _list_orders(request):
    try:
        try:
            profile = request.user.profile
        except UserProfile.DoesNotExist:
            return Response({'error': 'User profile not found.'}, status=403)

        # Default to nothing — never leak data
        orders = Order.objects.none()

        if profile.role == UserProfile.Role.ADMIN:
            orders = Order.objects.annotate(
                total_students=Count('subjects', distinct=True),
                processed_count=Count('subjects', filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED), distinct=True),
                qr_ready_count=Count('subjects', filter=Q(subjects__qr_code_url__gt=''), distinct=True),
                deferred_count=Count('deferred_rows', filter=Q(deferred_rows__resolved_at__isnull=True), distinct=True),
            )

        elif profile.role == UserProfile.Role.OPERATOR:
            orders = Order.objects.annotate(
                total_students=Count('subjects', distinct=True),
                processed_count=Count('subjects', filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED), distinct=True),
                qr_ready_count=Count('subjects', filter=Q(subjects__qr_code_url__gt=''), distinct=True),
                deferred_count=Count('deferred_rows', filter=Q(deferred_rows__resolved_at__isnull=True), distinct=True),
                uploaded_count=Count('uploaded_photos', distinct=True),
            ).filter(assigned_operator=request.user)

        elif profile.role == UserProfile.Role.INSTITUTION:
            try:
                institution = request.user.institution
            except Exception:
                return Response({'error': 'No institution linked to this account.'}, status=403)
            orders = Order.objects.annotate(
                total_students=Count('subjects', distinct=True),
                processed_count=Count('subjects', filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED), distinct=True),
                qr_ready_count=Count('subjects', filter=Q(subjects__qr_code_url__gt=''), distinct=True),
                deferred_count=Count('deferred_rows', filter=Q(deferred_rows__resolved_at__isnull=True), distinct=True),
            ).filter(institution=institution)

        elif profile.role == UserProfile.Role.COORDINATOR:
            if not profile.institution:
                return Response({'error': 'No institution linked to this account.'}, status=403)
            orders = Order.objects.annotate(
                total_students=Count('subjects', distinct=True),
                processed_count=Count('subjects', filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED), distinct=True),
                qr_ready_count=Count('subjects', filter=Q(subjects__qr_code_url__gt=''), distinct=True),
                deferred_count=Count('deferred_rows', filter=Q(deferred_rows__resolved_at__isnull=True), distinct=True),
            ).filter(
                institution=profile.institution,
                assigned_coordinators=request.user,
            )

        if profile.role == UserProfile.Role.OPERATOR:
            active_revision = (
                Q(subjects__client_revision_requested_at__isnull=False)
                & (
                    Q(subjects__client_revision_resolved_at__isnull=True)
                    | Q(subjects__client_revision_resolved_at__lt=F('subjects__client_revision_requested_at'))
                )
            )
            orders = orders.annotate(
                processed_count=Count('subjects', filter=Q(subjects__photo_status=Subject.PhotoStatus.PROCESSED), distinct=True),
                manual_review_count=Count(
                    'subjects',
                    filter=(
                        Q(subjects__photo_status=Subject.PhotoStatus.MANUAL_REVIEW)
                        & ~Q(subjects__fail_reason='no_layout')
                    ),
                    distinct=True,
                ),
                unlinked_review_count=Count(
                    'processing_attempts',
                    filter=Q(
                        processing_attempts__subject__isnull=True,
                        processing_attempts__outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
                        processing_attempts__fail_reason__in=('no_qr', 'qr_not_found', 'error'),
                        processing_attempts__source_photo_url__gt='',
                    ),
                    distinct=True,
                ),
                has_layout=Exists(IDLayout.objects.filter(
                    order_id=OuterRef('pk'), side='FRONT', background_image_url__isnull=False
                ).exclude(background_image_url='')),
                revision_pending_count=Count('subjects', filter=active_revision, distinct=True),
                reviewed_count=Count(
                    'subjects',
                    filter=Q(subjects__operator_reviewed_at__isnull=False)
                    & ~active_revision
                    & Q(subjects__is_approved=False),
                    distinct=True,
                ),
                awaiting_review_count=Count(
                    'subjects',
                    filter=Q(subjects__operator_reviewed_at__isnull=True)
                    & ~active_revision
                    & Q(subjects__is_approved=False),
                    distinct=True,
                ),
            )
        fields = [
            'id', 'school_name', 'batch_name', 'status', 'created_at', 'completed_at', 'deadline',
            'submitted_for_client_at', 'total_students', 'processed_count',
            'qr_ready_count', 'deferred_count',
        ]
        if profile.role == UserProfile.Role.OPERATOR:
            fields += [
                'processed_count', 'manual_review_count', 'has_layout',
                'unlinked_review_count', 'uploaded_count', 'processing_paused',
                'revision_pending_count', 'reviewed_count', 'awaiting_review_count',
                'institution__name', 'institution__logo_url',
            ]
        result = orders.values(*fields)

        order_list = [
            {**{k: v for k, v in o.items() if k != 'total_students'}, 'student_count': o['total_students']}
            for o in result
        ]
        if profile.role == UserProfile.Role.OPERATOR:
            for order in order_list:
                order['manual_review_count'] = (
                    (order.get('manual_review_count') or 0)
                    + (order.get('unlinked_review_count') or 0)
                )
                order.update(get_order_workflow(order))
        return Response(order_list)

    except Exception as e:
        return Response({'error': str(e)}, status=500)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_manual_review_summary(request):
    """Return operator-scoped manual-review totals, excluding layout setup issues."""
    try:
        profile = request.user.profile
    except UserProfile.DoesNotExist:
        return Response({'error': 'User profile not found.'}, status=403)

    if profile.role != UserProfile.Role.OPERATOR:
        return Response({'error': 'Operator access required.'}, status=403)

    subjects = Subject.objects.filter(
        order__assigned_operator=request.user,
        photo_status=Subject.PhotoStatus.MANUAL_REVIEW,
    ).exclude(fail_reason='no_layout')

    known_reasons = {'no_qr', 'qr_not_found', 'no_face', 'error'}
    by_reason = {reason: 0 for reason in known_reasons}
    by_order = {}

    grouped = subjects.values('order_id', 'fail_reason').annotate(count=Count('pk'))
    for row in grouped:
        reason = row['fail_reason'] if row['fail_reason'] in known_reasons else 'error'
        count = row['count']
        by_reason[reason] += count
        order_id = row['order_id']
        by_order.setdefault(order_id, {'order_id': order_id, 'total': 0, 'by_reason': {key: 0 for key in known_reasons}})
        by_order[order_id]['total'] += count
        by_order[order_id]['by_reason'][reason] += count

    orphan_attempts = ProcessingAttempt.objects.filter(
        order__assigned_operator=request.user,
        subject__isnull=True,
        outcome=ProcessingAttempt.Outcome.MANUAL_REVIEW,
        fail_reason__in=known_reasons,
    ).exclude(source_photo_url='').values('order_id', 'fail_reason').annotate(count=Count('pk'))
    for row in orphan_attempts:
        order_id = row['order_id']
        count = row['count']
        reason = row['fail_reason']
        by_reason[reason] += count
        by_order.setdefault(order_id, {'order_id': order_id, 'total': 0, 'by_reason': {key: 0 for key in known_reasons}})
        by_order[order_id]['total'] += count
        by_order[order_id]['by_reason'][reason] += count

    return Response({
        'total': sum(by_reason.values()),
        'by_reason': by_reason,
        'orders': list(by_order.values()),
    })
    
def _create_order(request):
    try:
        try:
            data = json.loads(request.body)
        except json.JSONDecodeError:
            return Response({'error': 'Invalid JSON format'}, status=400)

        # Accept both field name conventions
        school_name = data.get('school_name') or data.get('batch_name', '')
        batch_name  = data.get('batch_name', '')
        students    = data.get('students', [])

        if not batch_name:
            return Response({'error': 'Missing batch name'}, status=400)

        # Fall back to batch_name when school_name is absent
        if not school_name:
            school_name = batch_name

        if not isinstance(students, list) or len(students) == 0:
            return Response({'error': 'Student list is empty'}, status=400)
        
        try:
            institution = request.user.institution
        except Exception:
            institution = None

        #Quota check 
        if institution and institution.order_quota is not None:
            curr_count = Order.objects.filter(
                institution=institution
            ).exclude(
                status__in=[Order.Status.CANCELLED, Order.Status.FAILED]
            ).count()
            if curr_count >= institution.order_quota:
                return Response({
                    'error': f'Order quota reached. This institution is limited to {institution.order_quota} active order(s)'
                }, status=403)

        new_order = create_full_order(
            school_name=school_name,
            batch_name=batch_name,
            student_list=students,
            institution=institution,
            created_by=request.user,
            source_columns=data.get("source_columns", []),
        )

        # Return the same structure as _list_orders so the UI doesn't break
        return JsonResponse({
            'id': new_order.id, #type: ignore
            'school_name': new_order.school_name,
            'batch_name': new_order.batch_name,
            'status': new_order.status,
            'created_at': new_order.created_at,
            'completed_at': new_order.completed_at,
            'deadline': new_order.deadline,
            'student_count': new_order.student_count,
            'qr_generated': new_order.qr_generated_count,
            'ready_count': new_order.qr_generated_count,
            'qr_ready_count': new_order.qr_generated_count,
            'processed_count': 0,
            'qr_failed': new_order.qr_failed_count,
            'deferred_count': new_order.deferred_count,
            'total_rows': len(students),
            'message': 'Order created successfully.'
        }, status=201)

    except Exception as e:
        return Response({'error': str(e)}, status=400)
    
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def start_processing(request, pk):
    order, err = check_order_access(request, pk, action=OrderAction.PROCESS)
    if err:
        return err
    if not order.layouts.filter(side='FRONT', background_image_url__isnull=False).exclude(background_image_url='').exists():
        return Response({'error': 'Save a front layout before starting photo processing.'}, status=400)
    if order.deferred_rows.filter(resolved_at__isnull=True).exists():
        return Response({'error': 'Resolve deferred roster rows before starting photo processing.'}, status=400)
    try:
        updated = Order.objects.filter(id=pk, status__in=['PENDING', 'FAILED', 'PROOFING']).update(
            status='PROCESSING', processing_paused=False,
        )
        if not updated:
            return Response({'error': 'Order is already processing or does not exist'}, status=400)

        thread = threading.Thread(target=start_processing_queue, args=(pk,))
        thread.daemon = True
        thread.start()
        return Response({'message': 'Processing started in the background', 'order_id': pk})
    except Exception as e:
        return Response({'error': str(e)}, status=500)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def set_processing_paused(request, pk):
    order, err = check_order_access(request, pk, action=OrderAction.PROCESS)
    if err:
        return err
    paused = request.data.get('paused')
    if not isinstance(paused, bool):
        return Response({'error': 'paused must be a boolean'}, status=400)
    if order.status != Order.Status.PROCESSING:
        return Response({'error': 'Only a processing order can be paused or resumed'}, status=409)

    updated = Order.objects.filter(id=pk, status=Order.Status.PROCESSING).update(processing_paused=paused)
    if not updated:
        return Response({'error': 'The order is no longer processing'}, status=409)

    from api.services.processing_service import broadcast_status
    broadcast_status(pk, Order.Status.PROCESSING, {'processing_paused': paused})
    return Response({'order_id': pk, 'status': Order.Status.PROCESSING, 'processing_paused': paused})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_deferred_order_rows(request, order_id):
    order, err = check_order_access(request, order_id)
    if err:
        return err

    rows = DeferredOrderRow.objects.filter(order=order, resolved_at__isnull=True).values(
        'id', 'row_number', 'raw_data', 'errors', 'resolved_subject_id', 'created_at',
    )
    return Response(list(rows))


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def resolve_deferred_order_row(request, order_id, row_id):
    order, err = check_order_access(request, order_id, action=OrderAction.EDIT_DEFERRED)
    if err:
        return err

    try:
        deferred = DeferredOrderRow.objects.select_related('resolved_subject').get(
            pk=row_id, order=order,
        )
    except DeferredOrderRow.DoesNotExist:
        return Response({'error': 'Deferred row not found'}, status=404)

    if deferred.resolved_at:
        return Response({'error': 'This row has already been resolved'}, status=409)

    subject = deferred.resolved_subject
    if subject is None:
        name = str(request.data.get('name') or '').strip()
        if not name:
            return Response({'error': 'A subject name is required'}, status=400)

        student_id = str(request.data.get('student_id') or '').strip() or f'KAS-{uuid4().hex}'
        if Subject.objects.filter(order=order, student_id=student_id).exists():
            return Response({'error': 'This ID number already exists in the order'}, status=400)

        extra_data = request.data.get('extra_data', {})
        if not isinstance(extra_data, dict):
            return Response({'error': 'Extra subject data must be an object'}, status=400)

        with transaction.atomic():
            subject = Subject.objects.create(
                order=order,
                full_name=name,
                student_id=student_id,
                grade_level=str(request.data.get('grade') or ''),
                section=str(request.data.get('section') or ''),
                extra_data=extra_data,
            )
            deferred.resolved_subject = subject
            deferred.save(update_fields=['resolved_subject', 'updated_at'])

    if not subject.qr_code_url:
        qr_result = bulk_generate_qr_codes([subject], order.id)
        if qr_result['failed']:
            return Response({
                'error': 'The record was saved, but its QR code could not be generated. Retry after checking the connection.',
                'qr_failed': True,
            }, status=502)
        subject.refresh_from_db()

    now = timezone.now()
    deferred.errors = []
    deferred.resolved_at = now
    deferred.save(update_fields=['errors', 'resolved_at', 'updated_at'])
    QualityEvent.objects.filter(
        order=order,
        stage=QualityEvent.Stage.DATA_VALIDATION,
        resolved_at__isnull=True,
        details__row=deferred.row_number,
    ).update(resolved_at=now)
    order.student_count = order.subjects.count()
    order.save(update_fields=['student_count', 'updated_at'])

    return Response({
        'id': deferred.id,
        'subject_id': subject.id,
        'student_id': subject.student_id,
        'full_name': subject.full_name,
        'qr_code_url': subject.qr_code_url,
        'resolved_at': deferred.resolved_at,
        'deferred_count': order.deferred_rows.filter(resolved_at__isnull=True).count(),
    })
    
@api_view(['POST']) 
@permission_classes([IsAuthenticated])
def complete_order(request, pk):
    order, err = check_order_access(request, pk, action=OrderAction.COMPLETE)
    if err:
        return err
    try:
        success, new_status = finalize_order_production(pk, expected_status=request.data.get('expected_status'))
        if success:
            return JsonResponse({'message': f'Order moved to {new_status}', 'status': new_status}, status=200)
        return JsonResponse({"error": "Order is not in a state that can be completed"}, status=400)
    except ValueError as e:
        return Response({'error': str(e)}, status=400)
    except Exception as e:
        return Response({"error": str(e)}, status=500)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def upload_photos(request, order_id, student_id=None):
    order, err = check_order_access(request, order_id, action=OrderAction.PROCESS)
    if err:
        return err
    
    if order.status not in (Order.Status.PENDING, Order.Status.FAILED, Order.Status.PROOFING):
        return Response({'error': 'Photos can only be changed when the order is PENDING, PROOFING or FAILED'}, status=400)

    if student_id is not None:
        from api.services.id_engine import manual_crop_photo as execute_manual_crop
        return execute_manual_crop(request, order_id, student_id)

    files = request.FILES.getlist('files')

    if not files:
        return Response({'error': 'No files provided'}, status=400)
    
    uploaded = []
    failed = []

    for file in files: 
        upload_result = None
        try: 
            upload_result = cloudinary.uploader.upload(
                file,
                folder=f'student_photos/order_{order_id}',
                resource_type='image',
                use_filename=True,
                unique_filename=False,
                transformation=[
                    {'width': 1200, 'height': 1600, 'crop': 'limit', 'quality': 85}
                ]
            )
            photo_record, photo_created = UploadedPhoto.objects.get_or_create(
                order=order,
                public_id=upload_result['public_id'],
                defaults={
                    'filename': os.path.basename(file.name)[:255],
                    'url': upload_result['secure_url'],
                },
            )
            uploaded.append({
                'file': file.name,
                'url': upload_result['secure_url'],
                'public_id': upload_result['public_id'],
                'photo_id': photo_record.id,
                'counted': photo_created,
                'photo_linked': False,
            })
        except Exception as e:
            # If Cloudinary accepted the file but its record could not be saved,
            # remove the untracked asset so the pipeline won't pick it up anyway.
            if upload_result and upload_result.get('public_id'):
                try:
                    cloudinary.uploader.destroy(upload_result['public_id'], resource_type='image')
                except Exception:
                    pass
            failed.append({'file': file.name, 'error': str(e)})
        
    return Response({
        'message': f'{len(uploaded)} photo(s) uploaded successfully',
        'uploaded': uploaded,
        'failed': failed
    }, status=207 if failed else 201)

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def uploaded_photo_list(request, order_id):
    order, err = check_order_access(request, order_id, action=OrderAction.PROCESS)
    if err:
        return err
    photos = list(UploadedPhoto.objects.filter(order=order).values(
        'id', 'filename', 'url', 'public_id', 'uploaded_at',
    ))
    linked_urls = set(Subject.objects.filter(order=order)
        .exclude(original_photo_url='')
        .values_list('original_photo_url', flat=True))
    attempted_urls = set(ProcessingAttempt.objects.filter(order=order)
        .exclude(source_photo_url='')
        .values_list('source_photo_url', flat=True))
    for photo in photos:
        photo['photo_linked'] = photo['url'] in linked_urls or photo['url'] in attempted_urls
    return Response(photos)


@api_view(['PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def uploaded_photo_detail(request, order_id, photo_id):
    """Replace or remove an uploaded source photo for an editable order."""
    order, err = check_order_access(request, order_id, action=OrderAction.PROCESS)
    if err:
        return err

    if order.status not in (Order.Status.PENDING, Order.Status.FAILED, Order.Status.PROOFING):
        return Response({'error': 'Photos can only be changed when the order is PENDING, PROOFING or FAILED'}, status=400)

    try:
        photo = UploadedPhoto.objects.get(id=photo_id, order=order)
    except UploadedPhoto.DoesNotExist:
        return Response({'error': 'Uploaded photo not found'}, status=404)

    linked_to_subject = Subject.objects.filter(
        order=order,
        original_photo_url=photo.url,
    ).exists()
    has_processing_attempt = ProcessingAttempt.objects.filter(
        order=order,
        source_photo_url=photo.url,
    ).exists()
    if linked_to_subject or has_processing_attempt:
        return Response({
            'error': 'This photo has already been processed or linked. Resolve it in Manual Review before replacing or removing it.',
            'photo_linked': True,
        }, status=409)

    if request.method == 'DELETE':
        try:
            deletion = cloudinary.uploader.destroy(photo.public_id, resource_type='image')
        except Exception as exc:
            return Response({'error': f'Could not remove the stored photo: {exc}'}, status=502)
        if not isinstance(deletion, dict) or deletion.get('result') not in ('ok', 'not found'):
            return Response({'error': 'Cloud storage did not confirm photo removal'}, status=502)
        photo.delete()
        return Response({'message': 'Uploaded photo removed'})

    replacement = request.FILES.get('file')
    if replacement is None:
        return Response({'error': 'Replacement photo is required'}, status=400)
    if replacement.size > 5 * 1024 * 1024:
        return Response({'error': 'Photo must be 5 MB or smaller'}, status=400)
    if not (replacement.content_type or '').startswith('image/'):
        return Response({'error': 'Replacement must be an image'}, status=400)

    new_asset = None
    old_values = (photo.filename, photo.url, photo.public_id)
    try:
        new_asset = cloudinary.uploader.upload(
            replacement,
            folder=f'student_photos/order_{order_id}',
            public_id=f'replacement_{uuid4().hex}',
            resource_type='image',
            transformation=[
                {'width': 1200, 'height': 1600, 'crop': 'limit', 'quality': 85}
            ],
        )
        photo.filename = os.path.basename(replacement.name)[:255]
        photo.url = new_asset['secure_url']
        photo.public_id = new_asset['public_id']
        photo.save(update_fields=['filename', 'url', 'public_id'])

        deletion = cloudinary.uploader.destroy(old_values[2], resource_type='image')
        if not isinstance(deletion, dict) or deletion.get('result') not in ('ok', 'not found'):
            photo.filename, photo.url, photo.public_id = old_values
            photo.save(update_fields=['filename', 'url', 'public_id'])
            raise RuntimeError('Cloud storage did not confirm removal of the previous photo')
    except Exception as exc:
        if new_asset and photo.public_id == new_asset.get('public_id') and old_values[2] != photo.public_id:
            photo.filename, photo.url, photo.public_id = old_values
            try:
                photo.save(update_fields=['filename', 'url', 'public_id'])
            except Exception:
                pass
        if new_asset and new_asset.get('public_id'):
            try:
                cloudinary.uploader.destroy(new_asset['public_id'], resource_type='image')
            except Exception:
                pass
        return Response({'error': f'Could not replace the stored photo: {exc}'}, status=502)

    return Response({
        'id': photo.id,
        'filename': photo.filename,
        'url': photo.url,
        'public_id': photo.public_id,
        'photo_linked': False,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@parser_classes([MultiPartParser, FormParser])
def parse_order_file(request):
    file = request.FILES.get('file')
    if not file:
        return Response({'error': 'No file provided'}, status=400)

    file_name = file.name.lower()
    sheet_name = request.data.get('sheet_name', None)

    COLUMN_MAP = {
        'name':       ['full name', 'full_name', 'fullname', 'name'],
        'student_id': ['student_id', 'student id', 'studentid', 'id_number', 'id number'],
        'grade':      ['grade', 'grade level', 'grade_level', 'group'],
        'section':    ['section', 'section / position', 'section/position', 'position'],
    }

    COMBINED_GRADE_SECTION_KEYS = {
        'grade/section', 'grade section', 'grade & section', 'grade and section',
    }

    def normalize_header(value):
        value = str(value or '').strip().casefold()
        value = re.sub(r'[\s_-]+', ' ', value)
        return re.sub(r'\s*/\s*', '/', value).strip()

    def split_grade_section(value):
        raw = str(value or '').strip()
        if not raw:
            return '', ''

        paired = re.match(
            r'^\s*(?:grade\s*)?(.+?)\s*(?:/|\||;|,\s*|\s+[–—-]\s+)\s*(?:section\s*)?(.+?)\s*$',
            raw,
            re.IGNORECASE,
        )
        labeled = re.match(r'^\s*grade\s+(.+?)\s+section\s+(.+?)\s*$', raw, re.IGNORECASE)
        match = paired or labeled
        if not match:
            grade_only = re.match(r'^\s*grade\s+(.+?)\s*$', raw, re.IGNORECASE)
            section_only = re.match(r'^\s*section\s+(.+?)\s*$', raw, re.IGNORECASE)
            if grade_only:
                return grade_only.group(1).strip(), ''
            if section_only:
                return '', section_only.group(1).strip()
            return raw, ''

        grade = re.sub(r'^grade\s*', '', match.group(1), flags=re.IGNORECASE).strip()
        section = re.sub(r'^section\s*', '', match.group(2), flags=re.IGNORECASE).strip()
        return grade, section

    def map_row(row: dict) -> dict:
        result = {}
        row_lower = {normalize_header(k): v for k, v in row.items()}

        INTEGER_FIELDS = {'student_id', 'grade',}

        for standard_key, variants in COLUMN_MAP.items():
            for variant in variants:
                normalized_variant = normalize_header(variant)
                if normalized_variant in row_lower:
                    raw_val = row_lower[normalized_variant]
                    if raw_val:
                        str_val = str(raw_val).strip()
                        
                        if standard_key in INTEGER_FIELDS:
                            try:
                                str_val = str(int(float(str_val)))
                            except (ValueError, TypeError):
                                pass
                        result[standard_key] = str_val
                    else:
                        result[standard_key] = ''
                    break
            else:
                result[standard_key] = ''

        combined_value = next(
            (value for key, value in row_lower.items() if key in COMBINED_GRADE_SECTION_KEYS),
            '',
        )
        combined_grade, combined_section = split_grade_section(combined_value)
        if not result['grade']:
            result['grade'] = combined_grade
            if combined_grade:
                try:
                    result['grade'] = str(int(float(combined_grade)))
                except (ValueError, TypeError):
                    pass
        if not result['section']:
            result['section'] = combined_section

        if not result['name']:
            first = str(row_lower.get('first name', '') or '').strip()
            middle = str(
                row_lower.get('middle name', '')
                or row_lower.get('middle initial', '') or row_lower.get('m.i.', '') or row_lower.get('mi', '')
                or ''
            ).strip()
            last  = str(row_lower.get('last name', '') or '').strip()
            if first or middle or last:
                result['name'] = ' '.join(part for part in (first, middle, last) if part)
            
        all_known_variants = {
            normalize_header(v) for variants in COLUMN_MAP.values() for v in variants
        }
        all_known_variants.update({
            'first_name', 'first name', 'middle_name', 'middle name', 'middle initial', 'm.i.', 'mi',
            'last_name', 'last name',
        })
        all_known_variants.update(COMBINED_GRADE_SECTION_KEYS)

        def _to_str(val):
            if val is None:
                return ''
            if isinstance(val, float) and val.is_integer():
                return str(int(val))
            
            if isinstance(val, str):
                stripped = val.strip()
                if stripped.endswith('.0'):
                    try:
                        return str(int(float(stripped)))
                    except (ValueError, TypeError):
                        pass
                return stripped
            
            return str(val).strip()

        result['extra_fields'] = {
            k.strip().lower().replace(' ', '_'): _to_str(v)
            for k, v in row.items()
            if normalize_header(k) not in all_known_variants
        }   
        
        return result

    def build_preview(headers, data_rows):
        indexed_headers = [
            (index, str(header or '').strip())
            for index, header in enumerate(headers)
            if str(header or '').strip()
        ]
        descriptors = buildFieldDescriptors([
            {'key': header, 'label': header, 'source_position': source_index + 1}
            for source_index, header in indexed_headers
        ])
        indexed_columns = [
            (source_index, {'key': descriptor['key'], 'label': header})
            for (source_index, header), descriptor in zip(indexed_headers, descriptors)
        ]
        columns = [column for _, column in indexed_columns]
        preview_rows = []
        mapped_rows = []
        for row_number, source_values in enumerate(data_rows, start=2):
            values = {
                column['key']: str(source_values[source_index] or '').strip()
                for source_index, column in indexed_columns
            }
            if not any(values.values()):
                continue

            normalized_values = {}
            for key, value in values.items():
                normalized_values.setdefault(normalizeColumnKey(key), value)
            name = next(
                (normalized_values.get(key, '') for key in ('full name', 'name', 'fullname')
                 if normalized_values.get(key, '').strip()),
                '',
            )
            if not name:
                name = ' '.join(
                    normalized_values.get(key, '').strip()
                    for key in ('first name', 'middle name', 'middle initial', 'm.i.', 'mi', 'last name')
                    if normalized_values.get(key, '').strip()
                )
            preview_rows.append({'row': row_number, 'name': name, 'values': values})
            mapped_rows.append(map_row(values))
        return columns, preview_rows, mapped_rows

    try:
        # ── CSV ───────────────────────────────────────────────────────────────
        if file_name.endswith('.csv'):
            import csv, io
            decoded = file.read().decode('utf-8-sig')
            reader = csv.reader(io.StringIO(decoded))
            raw_headers = next(reader, [])
            headers = [str(header or '').strip().lstrip('\ufeff') for header in raw_headers]
            columns, preview_rows, rows = build_preview(headers, list(reader))

            return Response({
                'rows': rows,
                'columns': columns,
                'preview_rows': preview_rows,
                'sheets': [],
                'total_rows': len(preview_rows),
                'file_name': file.name,
            })

        # ── xlsx ──────────────────────────────────────────────────────────────
        elif file_name.endswith('.xlsx'):
            from openpyxl import load_workbook

            file.seek(0)
            file_bytes = BytesIO(file.read())
            file_bytes.seek(0)  # ✅ seek BytesIO after writing

            wb          = load_workbook(file_bytes, read_only=True, data_only=True)
            sheet_names = wb.sheetnames

            if len(sheet_names) > 1 and not sheet_name:
                wb.close()
                return Response({
                    'rows':       [],
                    'sheets':     sheet_names,
                    'total_rows': 0,
                    'file_name':  file.name,
                })

            target_sheet = sheet_name if sheet_name in sheet_names else sheet_names[0]
            ws           = wb[target_sheet]
            rows_iter    = ws.iter_rows(values_only=True)
            
            headers = []
            header_row_number = 0 

            for sheet_row, cells in enumerate(rows_iter, start=1):
                headers = [str(cell).strip() if cell is not None else "" for cell in cells]
                if any(headers):
                    header_row_number = sheet_row
                    break

            descriptors = buildFieldDescriptors([
                {'key': label, 'label': label, 'source_position': index + 1}
                for index, label in enumerate(headers)
            ])
            indexed_columns = []
            descriptor_iter = iter(descriptors)
            for index, label in enumerate(headers):
                if label:
                    descriptor = next(descriptor_iter)
                    indexed_columns.append((index, {'key': descriptor['key'], 'label': label}))
            columns = [column for _, column in indexed_columns]

            if not columns:
                wb.close()
                return Response({
                    "error": "The sheet needs at least one non-empty column header."
                }, status=400)

            rows = []
            preview_rows = []

            for sheet_row, cells in enumerate(rows_iter, start=header_row_number + 1):
                values = {}
                for index, column in indexed_columns:
                    value = cells[index] if index < len(cells) else None
                    values[column["key"]] = "" if value is None else str(value).strip()

                if not any(values.values()):
                    continue

                normalized_values = {}
                for key, value in values.items():
                    normalized_values.setdefault(normalizeColumnKey(key), value)
                name = next(
                    (normalized_values.get(key, '') for key in ('full name', 'name', 'fullname')
                     if normalized_values.get(key, '').strip()),
                    '',
                )
                if not name:
                    name = ' '.join(
                        normalized_values.get(key, '').strip()
                    for key in ('first name', 'middle name', 'middle initial', 'm.i.', 'mi', 'last name')
                        if normalized_values.get(key, '').strip()
                    )

                preview_rows.append({"row": sheet_row, "name": name, "values": values})
                rows.append(map_row(values))

            wb.close()

            return Response({
                "columns": columns,
                "preview_rows": preview_rows,
                "rows": rows,
                "sheets": sheet_names,
                "total_rows": len(preview_rows),
                "file_name": file.name,
            })

        # ── xls ───────────────────────────────────────────────────────────────
        elif file_name.endswith('.xls'):
            import xlrd

            file.seek(0)
            wb          = xlrd.open_workbook(file_contents=file.read())
            sheet_names = wb.sheet_names()

            if len(sheet_names) > 1 and not sheet_name:
                return Response({
                    'rows':       [],
                    'sheets':     sheet_names,
                    'total_rows': 0,
                    'file_name':  file.name,
                })

            target_sheet = sheet_name if sheet_name in sheet_names else sheet_names[0]
            ws           = wb.sheet_by_name(target_sheet)

            if ws.nrows == 0:
                return Response({'error': 'The selected sheet is empty.'}, status=400)

            headers = []
            header_row_idx = 0
            for row_idx in range(ws.nrows):
                candidate = [str(ws.cell_value(row_idx, col)).strip() for col in range(ws.ncols)]
                if any(candidate):  # ✅ skip blank rows
                    headers = candidate
                    header_row_idx = row_idx
                    break

            rows = []
            for row_idx in range(header_row_idx + 1, ws.nrows): 
                raw = {
                    headers[col]: str(ws.cell_value(row_idx, col)).strip()
                    for col in range(ws.ncols)
                }
                if not any(raw.values()):
                    continue
                rows.append(map_row(raw))

            return Response({
                'rows':       rows,
                'sheets':     sheet_names,
                'total_rows': len(rows),
                'file_name':  file.name,
            })

        else:
            return Response({'error': 'Unsupported file type.'}, status=400)

    except Exception as e:
        return Response({'error': f'Failed to parse file: {str(e)}'}, status=400)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def check_duplicate_order(request):
    """
    Checks if an order with the same school_name + batch_name already exists
    for this institution.

    Body:
        - school_name: str
        - batch_name: str
        - student_count: int

    Returns:
        - is_duplicate: bool
        - existing_order_id: int | null
        - existing_count: int | null
        - can_override: bool (true if new file has more rows than existing)
    """
    school_name = request.data.get('school_name', '').strip()
    batch_name = request.data.get('batch_name', '').strip()
    student_count = request.data.get('student_count', 0)
    
    if not school_name or not batch_name:
        return Response({'error': 'school_name and batch_name are required'}, status=400)
    
    try: 
        student_count = int(student_count)
    except (ValueError, TypeError):
        return Response({'error': 'student_count must be an integer'}, status=400)

    try:
        institution = request.user.institution
    except Exception:
        institution = None
    
    existing = Order.objects.filter(
        school_name__iexact=school_name,
        batch_name__iexact=batch_name,
        institution=institution
    ).exclude(
        status__in=[Order.Status.CANCELLED, Order.Status.FAILED]
    ).first()

    if not existing:
        return Response({
            'is_duplicate': False,
            'existing_order_id': None,
            'existing_count': None,
            'can_override': False,
        })
    
    can_override = student_count > existing.student_count

    return Response({
        'is_duplicate':      True,
        'existing_order_id': existing.id,
        'existing_count':    existing.student_count,
        'can_override':      can_override,
    })

@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def update_order(request, order_id):
    """
    Updates an existing order in place with a new student list.
    Used when a duplicate order is detected but the new file
    has more rows (override confirmed by user).

    Body:
        - school_name: str (optional)
        - batch_name: str (optional)
        - students: list of { name, student_id, grade, section }
    """
    order, err = check_order_access(request, order_id)
    if err:
        return err

    # Guard — only allow override on non-terminal statuses
    locked_statuses = [
        Order.Status.PRINTING,
        Order.Status.COMPLETED,
        Order.Status.CANCELLED,
    ]
    if order.status in locked_statuses:
        return Response({
            'error': f'Order cannot be updated in {order.status} status'
        }, status=400)

    students = request.data.get('students', [])
    if not isinstance(students, list) or len(students) == 0:
        return Response({'error': 'Student list is empty'}, status=400)

    # Optional field updates
    if 'school_name' in request.data:
        order.school_name = request.data['school_name'].strip()
    if 'batch_name' in request.data:
        order.batch_name = request.data['batch_name'].strip()

    try:
        with transaction.atomic():
            # Wipe existing subjects and re-create
            Subject.objects.filter(order=order).delete()

            student_ids = [s['student_id'] for s in students]
            if len(student_ids) != len(set(student_ids)):
                raise ValueError('Duplicate student_id values in the new student list')

            subject_objs = [
                Subject(
                    order=order,
                    full_name=s['name'],
                    student_id=s['student_id'],
                    grade_level=s['grade'],
                    section=s.get('section', ''),
                ) for s in students
            ]
            Subject.objects.bulk_create(subject_objs)

            # Reset order back to PENDING with new count
            order.student_count = len(students)
            order.status = Order.Status.PENDING
            order.approved_by = None
            order.approved_at = None
            order.approval_notes = ''
            order.save()

            # Re-generate QR codes for new subjects
            new_subjects = Subject.objects.filter(order=order)
            qr_result = bulk_generate_qr_codes(new_subjects, order.id)
            print(f"QR Re-generation: {qr_result['generated']} success, {qr_result['failed']} failed")

    except ValueError as e:
        return Response({'error': str(e)}, status=400)
    except Exception as e:
        return Response({'error': f'Update failed: {str(e)}'}, status=500)

    return Response({
        'id':            order.id,
        'school_name':   order.school_name,
        'batch_name':    order.batch_name,
        'status':        order.status,
        'student_count': order.student_count,
        'message':       'Order updated successfully.',
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download_id_cards(request, order_id):
    order, err = check_order_access(request, order_id)
    if err:
        return err

    students = Subject.objects.filter(
        order=order,
        photo_status=Subject.PhotoStatus.PROCESSED
    ).exclude(processed_photo='').exclude(processed_photo__isnull=True)

    if not students.exists():
        return Response({'error': 'No processed ID cards found for this order'}, status=404)

    zip_buffer = BytesIO()
    added = 0

    with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
        for student in students:
            val = student.processed_photo
            if not val:
                continue

            clean_name = student.full_name.replace(' ', '_')
            filename = f"{student.student_id}_{clean_name}.png"

            try:
                # Case 1: External Cloudinary / HTTP URL
                if val.startswith('http://') or val.startswith('https://'):
                    res = requests.get(val, timeout=10)
                    if res.status_code == 200:
                        zip_file.writestr(filename, res.content)
                        added += 1  # Increment counter

                # Case 2: Local Development Media Storage
                else:
                    file_path = os.path.join(settings.MEDIA_ROOT, val.lstrip('/'))
                    if os.path.exists(file_path):
                        zip_file.write(file_path, arcname=filename)
                        added += 1  # Increment counter
                    else:
                        # Fallback to absolute local URI request
                        full_url = request.build_absolute_uri(settings.MEDIA_URL + val.lstrip('/'))
                        res = requests.get(full_url, timeout=10)
                        if res.status_code == 200:
                            zip_file.writestr(filename, res.content)
                            added += 1  # Increment counter

            except Exception as e:
                print(f"Skipping student {student.student_id}: {e}")

    if added == 0:
        return Response({'error': 'No ID card files found on disk or remote storage'}, status=404)

    zip_buffer.seek(0)
    response = HttpResponse(zip_buffer.getvalue(), content_type='application/zip')
    response['Content-Disposition'] = f'attachment; filename="id_cards_order_{order_id}.zip"'
    return response


#FOR TESTING ONLY
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def generate_test_photos(request, order_id):
    """Generate one test photo per QR-ready subject using distinct inputs."""
    import hashlib
    import logging
    import random

    import qrcode
    from PIL import Image, ImageOps

    order, err = check_order_access(
        request, order_id, action=OrderAction.PROCESS
    )
    if err is not None:
        return err

    subjects = list(
        Subject.objects.filter(order=order)
        .exclude(qr_code_data__isnull=True)
        .exclude(qr_code_data='')
        .order_by('id')
    )

    if not subjects:
        return Response(
            {'error': 'No subjects with QR payloads found for this order.'},
            status=404,
        )

    photo_files = request.FILES.getlist('photos')
    if not photo_files:
        return Response(
            {'error': 'At least one base photo is required.'},
            status=400,
        )

    def read_photo(upload):
        upload.seek(0)
        with Image.open(BytesIO(upload.read())) as image:
            return ImageOps.exif_transpose(image).convert('RGB')

    # Compare decoded pixels, including dimensions.
    # Keep uploaded files instead of retaining every decoded image in memory.
    unique_photos = []
    seen_images = set()
    invalid_files = []

    for upload in photo_files:
        try:
            with read_photo(upload) as photo:
                if min(photo.size) < 4:
                    invalid_files.append(upload.name)
                    continue

                digest = hashlib.sha256()
                digest.update(
                    f'{photo.width}x{photo.height}:'.encode()
                )
                digest.update(photo.tobytes())
                fingerprint = digest.digest()

            if fingerprint not in seen_images:
                seen_images.add(fingerprint)
                unique_photos.append(upload)

        except (OSError, ValueError, Image.DecompressionBombError):
            invalid_files.append(upload.name)

    if len(unique_photos) < len(subjects):
        return Response(
            {
                'error': (
                    f'This order has {len(subjects)} QR-ready subjects, '
                    f'but only {len(unique_photos)} distinct readable '
                    'photos were uploaded. Upload one distinct photo '
                    'per subject.'
                ),
                'required': len(subjects),
                'available': len(unique_photos),
                'invalid_files': invalid_files,
            },
            status=400,
        )

    # Shuffle once, then assign each selected photo to exactly one subject.
    random.shuffle(unique_photos)
    zip_buffer = BytesIO()

    try:
        with zipfile.ZipFile(
            zip_buffer, 'w', zipfile.ZIP_DEFLATED
        ) as archive:
            for subject, upload in zip(subjects, unique_photos):
                with read_photo(upload) as photo:
                    # Processing matches this exact payload to the subject.
                    qr = qrcode.QRCode(
                        error_correction=qrcode.constants.ERROR_CORRECT_L,
                        box_size=10,
                        border=4,
                    )
                    qr.add_data(subject.qr_code_data)
                    qr.make(fit=True)

                    qr_size = min(photo.size) // 4

                    with qr.make_image().convert('RGB') as qr_source:
                        qr_image = qr_source.resize(
                            (qr_size, qr_size),
                            Image.Resampling.NEAREST,
                        )

                    try:
                        center_x = (photo.width - qr_size) // 2
                        offset = int(photo.width * 0.10)

                        paste_x = max(
                            0,
                            min(
                                center_x + random.randint(-offset, offset),
                                photo.width - qr_size,
                            ),
                        )

                        y_low = min(
                            int(photo.height * 0.75),
                            photo.height - qr_size,
                        )
                        y_high = min(
                            max(
                                y_low,
                                int(photo.height * 0.90) - qr_size,
                            ),
                            photo.height - qr_size,
                        )

                        photo.paste(
                            qr_image,
                            (paste_x, random.randint(y_low, y_high)),
                        )
                    finally:
                        qr_image.close()

                    output = BytesIO()
                    photo.save(output, format='JPEG', quality=95)

                    clean_name = subject.full_name.replace(' ', '_')
                    filename = (
                        f'{subject.student_id}_{clean_name}.jpg'
                    )
                    archive.writestr(filename, output.getvalue())

    except Exception:
        logging.getLogger(__name__).exception(
            'Test-photo generation failed for order %s',
            order_id,
        )
        return Response(
            {'error': 'Test-photo generation failed. Please try again.'},
            status=500,
        )

    response = HttpResponse(
        zip_buffer.getvalue(),
        content_type='application/zip',
    )
    response['Content-Disposition'] = (
        f'attachment; filename="test_photos_order_{order_id}.zip"'
    )
    return response

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download_print_sheets(request, order_id):
    """
    Triggers compose_print_sheet and returns all sheet PNGs as a ZIP.
    """
    order, err = check_order_access(request, order_id, action=OrderAction.COMPLETE)
    if err:
        return err
    if order.status not in (Order.Status.APPROVED, Order.Status.PRINTING, Order.Status.COMPLETED):
        return Response({'error': 'Print sheets are available after the client approves the order.'}, status=400)

    from api.services.id_engine import compose_print_sheet

    try:
        sheet_paths = compose_print_sheet(order_id)
    except Exception as e:
        QualityEvent.objects.create(
            order=order,
            institution=order.institution,
            event_type=QualityEvent.EventType.PREPRINT_ERROR,
            stage=QualityEvent.Stage.PREPRINT,
            code="print_sheet_generation_failed",
            message=str(e),
            created_by=request.user,
        )
        return Response({'error': f'Print sheet generation failed: {str(e)}'}, status=500)

    if not sheet_paths:
        QualityEvent.objects.create(
            order=order,
            institution=order.institution,
            event_type=QualityEvent.EventType.PREPRINT_ERROR,
            stage=QualityEvent.Stage.PREPRINT,
            code="no_print_sheets_generated",
            message="No processed subjects found to generate print sheets.",
            created_by=request.user,
        )
        return Response({'error': 'No processed subjects found to generate print sheets.'}, status=404)

    zip_buffer = BytesIO()
    with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zf:
        for path_or_url in sheet_paths:
            filename = os.path.basename(path_or_url.split('?')[0])
            try:
                if path_or_url.startswith('http'):
                    res = requests.get(path_or_url, timeout=15)
                    if res.status_code == 200:
                        zf.writestr(filename, res.content)
                    else:
                        QualityEvent.objects.create(
                            order=order,
                            institution=order.institution,
                            event_type=QualityEvent.EventType.PREPRINT_ERROR,
                            stage=QualityEvent.Stage.PREPRINT,
                            code="print_sheet_download_failed",
                            message=f"Print sheet download returned HTTP {res.status_code}.",
                            details={"filename": filename},
                            created_by=request.user,
                        )
                else:
                    abs_path = os.path.join(settings.MEDIA_ROOT, path_or_url.lstrip('/'))
                    if os.path.exists(abs_path):
                        zf.write(abs_path, arcname=filename)
                    else:
                        QualityEvent.objects.create(
                            order=order,
                            institution=order.institution,
                            event_type=QualityEvent.EventType.PREPRINT_ERROR,
                            stage=QualityEvent.Stage.PREPRINT,
                            code="print_sheet_file_missing",
                            message="A generated print sheet could not be found on disk.",
                            details={"filename": filename},
                            created_by=request.user,
                        )
            except Exception as e:
                print(f"Skipping sheet {filename}: {e}")
                QualityEvent.objects.create(
                    order=order,
                    institution=order.institution,
                    event_type=QualityEvent.EventType.PREPRINT_ERROR,
                    stage=QualityEvent.Stage.PREPRINT,
                    code="print_sheet_packaging_failed",
                    message=str(e),
                    details={"filename": filename},
                    created_by=request.user,
                )

    zip_buffer.seek(0)
    if order.status == Order.Status.APPROVED:
        try:
            finalize_order_production(
                order_id,
                expected_status=Order.Status.APPROVED,
                print_sheets_prepared=True,
            )
        except ValueError as exc:
            return Response({'error': str(exc)}, status=409)
    response = HttpResponse(zip_buffer.getvalue(), content_type='application/zip')
    response['Content-Disposition'] = f'attachment; filename="print_sheets_order_{order_id}.zip"'
    return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download_print_sheets_pdf(request, order_id):
    """Stream a standalone PDF with five front/back ID pairs per page."""
    order, err = check_order_access(request, order_id, action=OrderAction.COMPLETE)
    if err:
        return err
    if order.status not in (Order.Status.APPROVED, Order.Status.PRINTING, Order.Status.COMPLETED):
        return Response({'error': 'Print-ready PDFs are available after the client approves the order.'}, status=400)

    from api.services.id_engine import compose_print_sheet_pdf

    try:
        pdf_file = compose_print_sheet_pdf(order_id)
    except Exception as exc:
        QualityEvent.objects.create(
            order=order,
            institution=order.institution,
            event_type=QualityEvent.EventType.PREPRINT_ERROR,
            stage=QualityEvent.Stage.PREPRINT,
            code="print_sheet_pdf_generation_failed",
            message=str(exc),
            created_by=request.user,
        )
        return Response({'error': f'Print-ready PDF generation failed: {str(exc)}'}, status=500)

    if pdf_file is None:
        QualityEvent.objects.create(
            order=order,
            institution=order.institution,
            event_type=QualityEvent.EventType.PREPRINT_ERROR,
            stage=QualityEvent.Stage.PREPRINT,
            code="no_print_sheet_pdf_generated",
            message="No processed subjects were available to generate the print-ready PDF.",
            created_by=request.user,
        )
        return Response({'error': 'No processed subjects found to generate the print-ready PDF.'}, status=404)

    if order.status == Order.Status.APPROVED:
        try:
            finalize_order_production(
                order_id,
                expected_status=Order.Status.APPROVED,
                print_sheets_prepared=True,
            )
        except ValueError as exc:
            pdf_file.close()
            return Response({'error': str(exc)}, status=409)

    return FileResponse(
        pdf_file,
        as_attachment=True,
        filename=f'print_sheets_order_{order_id}.pdf',
        content_type='application/pdf',
    )

