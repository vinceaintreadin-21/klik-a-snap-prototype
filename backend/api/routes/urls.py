from django.urls import path
from api.views.auth_views import request_password_reset, confirm_password_reset
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from api.views.order_views import (
    order_controller, start_processing, set_processing_paused, complete_order,
    download_qr_codes, get_student_qr, upload_photos, 
    parse_order_file, update_order, check_duplicate_order, uploaded_photo_detail, uploaded_photo_list,
    download_id_cards, generate_test_photos, download_print_sheets, download_print_sheets_pdf,
    get_manual_review_summary, get_deferred_order_rows, resolve_deferred_order_row,
)

from api.views.subject_views import (
    student_detail_controller, search_students, 
    quick_add_student, manual_link_photo, approve_order,
    approve_student, request_revision, reprocess_student,
    process_linked_photo, reject_subject_photo, mark_subject_reviewed,
    send_subject_to_manual_review, submit_order_for_client_approval,
)
from api.views.layout_views import create_layout, get_layout, get_layout_fields, preview_layout
from api.views.auth_views import register_user, get_user_profile, login_user, logout_user, accept_account_invite, validate_account_invite
from api.views.admin_views import (    
    get_operators, create_operator, operator_detail,
    update_operator, reset_password, delete_operator, get_all_orders,
    assign_operator, override_order_status 

)
from api.views.institution_views import (
    get_institutions, create_institution, institution_detail,
    update_institution, get_institution_orders,
    get_my_institution, update_my_institution, change_my_password, 
    invite_coordinator, list_coordinators, resend_coordinator_invite,
    assign_coordinator_orders,
)

from api.views.analytics_views import (
    get_analytics_overview, get_orders_per_month, get_manual_review_rate,
    get_avg_turnaround, get_pipeline_metrics, get_sla_metrics,
    get_quality_metrics, get_operator_productivity,
)

from api.views.logs_views import (
    get_audit_logs, get_processing_logs, get_error_logs
)

from api.views.coordinator_views import (
    coordinator_orders, coordinator_search_students,
    validate_invite, accept_invite,
    coordinator_student_list, mark_photographed,
    coordinator_proofing_orders
)

urlpatterns = [
    # Order routes
    path('orders/', order_controller, name='orders-list-create'),
    path('orders/manual-review-summary/', get_manual_review_summary, name='manual-review-summary'),
    path('orders/parse-file/', parse_order_file, name='parse-order-file'),
    path('orders/check-duplicate/', check_duplicate_order, name='check_duplicate_order'),
    path('orders/<int:order_id>/update/', update_order, name='update-order'),

    # Auth routes
    path('auth/register/', register_user, name='register'),
    path('auth/login/', login_user, name='login'),
    path('auth/password-reset/', request_password_reset, name='password-reset'),
    path('auth/password-reset/confirm/', confirm_password_reset, name='password-reset-confirm'),
    path('auth/logout/', logout_user, name='logout'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/me/', get_user_profile, name='user_profile'),

    # Student routes
    path('orders/<int:order_id>/students/', student_detail_controller, name='order-students'),
    path('orders/<int:order_id>/deferred-rows/', get_deferred_order_rows, name='deferred-order-rows'),
    path('orders/<int:order_id>/deferred-rows/<int:row_id>/resolve/', resolve_deferred_order_row, name='resolve-deferred-order-row'),
    path('orders/<int:pk>/process/', start_processing, name='process-order'),
    path('orders/<int:pk>/processing/pause/', set_processing_paused, name='pause-processing-order'),
    path('orders/<int:pk>/complete/', complete_order, name='complete-order'),
    
    path('orders/<int:order_id>/students/search/', search_students, name='student-search'),
    path('orders/<int:order_id>/students/quick-add/', quick_add_student, name='student-quick-add'),
    path('orders/<int:order_id>/students/manual-link/', manual_link_photo, name='student-manual-link'),
    
    path('orders/<int:order_id>/layout/create/', create_layout, name='create-layout'),
    path('orders/<int:order_id>/layout/', get_layout, name='get-layout'),
    path('orders/<int:order_id>/layout-fields/', get_layout_fields, name='get-layout-fields'),
    path('orders/<int:order_id>/layout/preview/', preview_layout, name='layout-preview'),
    
    #Operator Management for admin (tentative)
    path('admin/operators/', get_operators, name='get_operators'), #GET
    path('admin/create-operator/',  create_operator, name='create_operator'), #POST
    path('admin/operators/<int:id>/', operator_detail, name='operator_detail'), #GET
    path('admin/operators/<int:id>/update/', update_operator, name='update_operator'), #PATCH
    path('admin/operators/<int:id>/reset-password/', reset_password, name='reset_password'), #PATCH
    path('admin/operators/<int:id>/delete/', delete_operator, name='delete_operator'), #DELETE
    
    #Institution Management
    path('admin/institutions/', get_institutions, name='get_institutions'),
    path('admin/create-institution/', create_institution, name='create_institution'),
    path('admin/institutions/<int:id>/', institution_detail, name='institution_detail'),
    path('admin/institutions/<int:id>/update/', update_institution, name='update_institution'),
    path('admin/institutions/<int:id>/orders/', get_institution_orders, name='institution_orders'),

    #Analytics
    path('admin/analytics/overview/', get_analytics_overview, name='analytics-overview'),
    path('admin/analytics/orders-per-month/', get_orders_per_month, name='orders-per-month'),
    path('admin/analytics/manual-review-rate/', get_manual_review_rate, name='manual-review-rate'),

    #Logs
    path('admin/logs/audit/', get_audit_logs, name='audit-logs'),
    path('admin/logs/processing/', get_processing_logs, name='processing-logs'),
    path('admin/logs/errors/', get_error_logs, name='error-logs'),

    path('admin/analytics/avg-turnaround/', get_avg_turnaround, name='avg-turnaround'),

    path('admin/orders/<int:order_id>/assign/', assign_operator, name='assign-operator'),
    path('admin/orders/<int:order_id>/override-status/', override_order_status, name='override-order-status'),

    path('admin/orders/', get_all_orders, name='all-orders'),

    path('orders/<int:order_id>/approve/', approve_order, name='approve-order'),
    path('students/<int:student_id>/approve/', approve_student, name='approve-student'),
    path('students/<int:student_id>/request-revision/', request_revision, name='request-revision'),
    path('students/<int:student_id>/mark-reviewed/', mark_subject_reviewed, name='mark-subject-reviewed'),
    path('students/<int:student_id>/send-to-manual-review/', send_subject_to_manual_review, name='send-subject-to-manual-review'),
    path('orders/<int:order_id>/submit-for-client-approval/', submit_order_for_client_approval, name='submit-for-client-approval'),

    #Operator
    path('orders/<int:order_id>/photos/upload/', upload_photos, name='upload-photos'),
    path('orders/<int:order_id>/photos/', uploaded_photo_list, name='uploaded-photo-list'),
    path('orders/<int:order_id>/photos/<int:photo_id>/', uploaded_photo_detail, name='uploaded-photo-detail'),
    path('orders/<int:order_id>/students/<int:student_id>/manual-crop/', upload_photos, name='student-manual-crop'),

    # QR code generation
    path('orders/<int:order_id>/qr-codes/download/', download_qr_codes, name='download_qr_codes'),
    path('students/<int:student_id>/qr-code/', get_student_qr, name='get_student_qr'),

    path('orders/<int:order_id>/id-cards/download/', download_id_cards, name='download_id_cards'),

    path('institution/profile/', get_my_institution, name='my-institution'),
    path('institution/profile/update/', update_my_institution, name='update-my-institution'),
    path('institution/profile/change-password/', change_my_password, name='change-my-password'),

    path('coordinator/orders/', coordinator_orders, name='coordinator-orders'),
    path('coordinator/students/search/', coordinator_search_students, name='coordinator-student-search'),


    path('institution/coordinators/', list_coordinators, name='list-coordinators'),
    path('institution/coordinators/invite/', invite_coordinator, name='invite-coordinator'),
    path('institution/coordinators/<int:coordinator_id>/resend-invite/', resend_coordinator_invite, name='resend-coordinator-invite'),
    path('institution/coordinators/<int:coordinator_id>/assign-orders/', assign_coordinator_orders, name='assign-coordinator-orders'),

    path('coordinator/join/<uuid:token>/', validate_invite, name='validate-invite'),   # GET
    path('coordinator/join/<uuid:token>/accept/', accept_invite, name='accept-invite'),

    path('coordinator/proofing-orders/', coordinator_proofing_orders, name='coordinator-proofing-orders'),
    
    path('coordinator/orders/<int:order_id>/students/', coordinator_student_list, name='coordinator-student-list'),
    path('coordinator/students/<int:student_id>/mark-photographed/', mark_photographed, name='mark-photographed'),

    path('orders/<int:order_id>/generate-test-photos/', generate_test_photos, name='generate-test-photos'),

    path('auth/invite/<uuid:token>/', validate_account_invite, name='validate-account-invite'),
    path('auth/invite/<uuid:token>/accept/', accept_account_invite, name='accept-account-invite'),

    path('students/<int:student_id>/reject-photo/', reject_subject_photo, name='reject-subject-photo'),
    path('students/<int:student_id>/reprocess/', reprocess_student, name='reprocess-student'),

    path('students/<int:student_id>/process-linked/', process_linked_photo, name='process-linked-photo'),
    
    path('orders/<int:order_id>/print-sheets/download/', download_print_sheets, name='download_print_sheets'),
    path('orders/<int:order_id>/print-sheets/pdf-download/', download_print_sheets_pdf, name='download_print_sheets_pdf'),

    path('admin/analytics/pipeline-metrics/', get_pipeline_metrics, name='pipeline-metrics'),
    path("admin/analytics/sla/", get_sla_metrics, name="analytics-sla"),
    path('admin/analytics/quality/', get_quality_metrics, name='analytics-quality'),
    path('admin/analytics/operator-productivity/', get_operator_productivity, name='operator-productivity'),
]       
