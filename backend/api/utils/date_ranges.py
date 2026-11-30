from datetime import datetime, time, timedelta

from django.utils import timezone
from django.utils.dateparse import parse_date


def get_period_bounds(request):
    """Return an inclusive-start/exclusive-end datetime range from query params."""
    raw_start = request.query_params.get("date_from")
    raw_end = request.query_params.get("date_to")

    if not raw_start and not raw_end:
        return None, None, None

    start_date = parse_date(raw_start) if raw_start else None
    end_date = parse_date(raw_end) if raw_end else None

    if (raw_start and start_date is None) or (raw_end and end_date is None):
        return None, None, {"error": "date_from and date_to must use YYYY-MM-DD format."}

    if start_date and end_date and start_date > end_date:
        return None, None, {"error": "date_from must be on or before date_to."}

    start = None
    end = None
    if start_date:
        start = timezone.make_aware(datetime.combine(start_date, time.min))
    if end_date:
        end = timezone.make_aware(datetime.combine(end_date + timedelta(days=1), time.min))

    return start, end, None


def apply_period_bounds(queryset, field, start, end):
    """Apply [start, end) bounds to a DateTimeField queryset."""
    filters = {}
    if start is not None:
        filters[f"{field}__gte"] = start
    if end is not None:
        filters[f"{field}__lt"] = end
    return queryset.filter(**filters) if filters else queryset
