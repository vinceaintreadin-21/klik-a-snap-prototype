# api/services/order_service.py
from api.models.orders import Order
from api.models.subjects import Subject
from api.models.quality_event import QualityEvent
from django.db import transaction
from api.services.qr_service import bulk_generate_qr_codes
from uuid import uuid4

def create_full_order(school_name, batch_name, student_list, institution=None, created_by=None):
    student_list = [
        {
            **row,
            "name": (row.get("name") or "").strip(),
            "student_id": (row.get("student_id") or "").strip() or f"KAS-{uuid4().hex}",
            "grade": row.get("grade") or "",
        }
        for row in student_list
    ]

    validation_issues = []
    for row_number, row in enumerate(student_list, start=1):
        if not row["name"]:
            validation_issues.append({
                "row": row_number,
                "code": "missing_name",
                "message": "Each subject must have a name.",
                "student_id": row["student_id"],
            })

    id_rows = {}
    for row_number, row in enumerate(student_list, start=1):
        id_rows.setdefault(row["student_id"], []).append(row_number)
    for student_id, row_numbers in id_rows.items():
        if len(row_numbers) > 1:
            for row_number in row_numbers:
                validation_issues.append({
                    "row": row_number,
                    "code": "duplicate_subject_id",
                    "message": f"Duplicate student_id value: {student_id}",
                    "student_id": student_id,
                })

    if validation_issues:
        QualityEvent.objects.bulk_create([
            QualityEvent(
                institution=institution,
                event_type=QualityEvent.EventType.VALIDATION_FLAG,
                stage=QualityEvent.Stage.DATA_VALIDATION,
                code=issue["code"],
                message=issue["message"],
                details={"row": issue["row"], "student_id": issue["student_id"]},
                created_by=created_by,
            )
            for issue in validation_issues
        ])
        raise ValueError(validation_issues[0]["message"])

    # We use a transaction (like Laravel's DB::transaction)
    # This ensures that if one subject fails, the whole order isn't created.
    with transaction.atomic():
        if institution is not None:
            from api.models.institution import Institution
            institution = Institution.objects.select_for_update().get(pk=institution.pk)
            if institution.status != Institution.Status.ACTIVE:
                raise ValueError('Only active institutions can create orders')

        new_order = Order.objects.create(
            school_name=school_name,
            batch_name=batch_name,
            student_count=len(student_list),
            institution=institution
        )

        # Bulk create for performance
        subject_objs = [
            Subject(
                order=new_order,
                full_name=s['name'],
                student_id=s['student_id'],
                grade_level=s['grade'],
                section=s.get('section', ''),
                extra_data=s.get('extra_fields', {})
            ) for s in student_list
        ]

        Subject.objects.bulk_create(subject_objs)

    # Run QR generation OUTSIDE the transaction — Cloudinary calls inside a
    # transaction hold the DB connection open for the full duration
    subjects = Subject.objects.filter(order_id=new_order.id)
    qr_result = bulk_generate_qr_codes(subjects, new_order.id)

    print(f"QR Generation: {qr_result['generated']} success, {qr_result['failed']} failed")
    if qr_result['errors']:
        print(f"QR Errors: {qr_result['errors']}")

    new_order.student_count = qr_result['generated']
    new_order.save()

    return new_order
