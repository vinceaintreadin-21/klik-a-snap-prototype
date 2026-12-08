# api/services/order_service.py
from uuid import uuid4
import re

from django.db import transaction
from django.utils import timezone

from api.models.deferred_order_row import DeferredOrderRow
from api.models.orders import Order
from api.models.quality_event import QualityEvent
from api.models.subjects import Subject
from api.services.qr_service import bulk_generate_qr_codes


NON_UNIQUE_FIELD_KEYWORDS = {
    "grade", "section", "department", "office", "position", "level", "year", "strand", "course",
}
PRIMARY_ID_HEADERS = {"student id", "id number", "id no", "student number"}


def _normalize_header(value):
    value = str(value or "")
    value = re.sub(r"__column_\d+$", "", value, flags=re.IGNORECASE)
    value = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", value)
    return " ".join(re.sub(r"[._/-]+", " ", value.lower()).split())


def _is_category_header(header):
    normalized = _normalize_header(header)
    return any(keyword in normalized for keyword in NON_UNIQUE_FIELD_KEYWORDS)


def _is_primary_id_header(header):
    return _normalize_header(header) in PRIMARY_ID_HEADERS


def _is_guardian_header(header):
    normalized = _normalize_header(header)
    return bool(
        "parent" in normalized
        or "guardian" in normalized
        or "emergency contact" in normalized
        or ("contact" in normalized and any(token in normalized for token in ("person", "name", "number", "phone", " no")))
    )


def _row_last_name(row):
    source = row.get("source_data") or row.get("extra_fields") or {}
    if not isinstance(source, dict):
        source = {}
    for key, value in source.items():
        if _normalize_header(key) in {"last name", "surname", "family name"} and str(value or "").strip():
            return " ".join(str(value).lower().split())
    # The uploaded roster parser has already composed the subject's name when
    # no explicit last-name column is present; use its final token as a fallback.
    parts = str(row.get("name") or "").strip().lower().split()
    return parts[-1] if len(parts) > 1 else ""


def _duplicate_field_issues(rows):
    """Return repeat-value validation issues, excluding category and ID fields.

    Shared guardian/contact values are allowed when the subjects share a last
    name. A missing or different last name means the relationship is unverified
    and the rows are deferred for review.
    """
    groups = {}
    for row in rows:
        source = row.get("source_data") or row.get("extra_fields") or {}
        if not isinstance(source, dict):
            continue
        for key, value in source.items():
            if _is_primary_id_header(key) or _is_category_header(key):
                continue
            display_value = " ".join(str(value or "").split())
            if not display_value:
                continue
            normalized_value = display_value.casefold()
            groups.setdefault((str(key), normalized_value), {
                "field": str(key),
                "display_value": display_value,
                "rows": [],
                "guardian": _is_guardian_header(key),
            })["rows"].append(row)

    issues = {}
    for group in groups.values():
        grouped_rows = group["rows"]
        if len(grouped_rows) <= 1:
            continue
        duplicate_rows = grouped_rows
        if group["guardian"]:
            duplicate_rows = [
                row for row in grouped_rows
                if not _row_last_name(row) or any(
                    other is not row and _row_last_name(other) != _row_last_name(row)
                    for other in grouped_rows
                )
            ]
        if len(duplicate_rows) <= 1:
            continue
        for row in duplicate_rows:
            row_number = row["source_row_number"]
            issues.setdefault(row_number, []).append({
                "field": group["field"],
                "code": "duplicate_field_value",
                "message": f"Repeated value in {group['field']}: {group['display_value']}.",
            })
    return issues


def create_full_order(school_name, batch_name, student_list, institution=None, created_by=None, source_columns=None):
    """Create valid subjects and keep invalid roster rows for later correction.

    Deferred rows are not Subjects and do not receive QR codes until corrected.
    The incoming column payload remains flexible. Missing names, duplicate
    supplied student IDs, and unverified repeated field values are deferred
    for correction. Category fields such as grade/section may repeat, and
    shared guardian details are allowed for matching last names.
    """
    normalized_rows = []
    for index, row in enumerate(student_list):
        raw_number = row.get("source_row_number", index + 2)
        try:
            row_number = int(raw_number)
        except (TypeError, ValueError):
            row_number = index + 2

        normalized_rows.append({
            **row,
            "name": str(row.get("name") or "").strip(),
            "student_id": str(row.get("student_id") or "").strip(),
            "grade": str(row.get("grade") or ""),
            "section": str(row.get("section") or ""),
            "source_row_number": row_number,
            "source_data": row.get("source_data") or row.get("extra_fields") or {},
        })

    if not normalized_rows:
        raise ValueError("Student list is empty")

    validation_by_row = {}
    for row in normalized_rows:
        if not row["name"]:
            validation_by_row.setdefault(row["source_row_number"], []).append({
                "field": "name",
                "code": "missing_name",
                "message": "Name is required.",
            })

    supplied_ids = {}
    for row in normalized_rows:
        if row["student_id"]:
            supplied_ids.setdefault(row["student_id"], []).append(row["source_row_number"])
    for student_id, row_numbers in supplied_ids.items():
        if len(row_numbers) > 1:
            for row_number in row_numbers:
                validation_by_row.setdefault(row_number, []).append({
                    "field": "student_id",
                    "code": "duplicate_subject_id",
                    "message": f"Duplicate ID number: {student_id}.",
                })

    for row_number, issues in _duplicate_field_issues(normalized_rows).items():
        validation_by_row.setdefault(row_number, []).extend(issues)

    valid_rows = [
        row for row in normalized_rows
        if row["source_row_number"] not in validation_by_row
    ]
    deferred_rows = [
        row for row in normalized_rows
        if row["source_row_number"] in validation_by_row
    ]

    with transaction.atomic():
        if institution is not None:
            from api.models.institution import Institution
            institution = Institution.objects.select_for_update().get(pk=institution.pk)
            if institution.status != Institution.Status.ACTIVE:
                raise ValueError("Only active institutions can create orders")

        contract_deadline = None
        if institution is not None and institution.contract_ends_at is not None:
            contract_end = institution.contract_ends_at
            contract_deadline = (
                timezone.localtime(contract_end).date()
                if timezone.is_aware(contract_end)
                else contract_end.date()
            )

        new_order = Order.objects.create(
            school_name=school_name,
            batch_name=batch_name,
            student_count=len(valid_rows),
            institution=institution,
            source_columns=source_columns or [],
            deadline=contract_deadline,
        )

        subjects = [
            Subject(
                order=new_order,
                full_name=row["name"],
                student_id=row["student_id"] or f"KAS-{uuid4().hex}",
                grade_level=row["grade"],
                section=row.get("section", ""),
                extra_data=row.get("extra_fields") or {},
            )
            for row in valid_rows
        ]
        if subjects:
            Subject.objects.bulk_create(subjects)

        if deferred_rows:
            DeferredOrderRow.objects.bulk_create([
                DeferredOrderRow(
                    order=new_order,
                    row_number=row["source_row_number"],
                    raw_data=row["source_data"],
                    errors=validation_by_row[row["source_row_number"]],
                )
                for row in deferred_rows
            ])
            QualityEvent.objects.bulk_create([
                QualityEvent(
                    order=new_order,
                    institution=institution,
                    event_type=QualityEvent.EventType.VALIDATION_FLAG,
                    stage=QualityEvent.Stage.DATA_VALIDATION,
                    code=issue["code"],
                    message=issue["message"],
                    details={"row": row["source_row_number"], "field": issue["field"]},
                    created_by=created_by,
                )
                for row in deferred_rows
                for issue in validation_by_row[row["source_row_number"]]
            ])

    # QR generation only sees Subjects created from valid rows. Deferred rows
    # are promoted to Subjects, then receive QRs, after they are corrected.
    qr_result = bulk_generate_qr_codes(
        Subject.objects.filter(order_id=new_order.id),
        new_order.id,
    )
    if qr_result["errors"]:
        print(f"QR Errors for order {new_order.id}: {qr_result['errors']}")

    # Keep student_count equal to actual Subject rows, even when a QR upload
    # fails; QR readiness is returned separately to the creation UI.
    new_order.qr_generated_count = qr_result["generated"]
    new_order.qr_failed_count = qr_result["failed"]
    new_order.deferred_count = len(deferred_rows)
    return new_order
