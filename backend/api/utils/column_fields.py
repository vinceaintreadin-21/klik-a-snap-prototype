"""Pure helpers for matching uploaded columns and formatting field labels."""

import re
import unicodedata


ABBREVIATIONS = frozenset({'lrn', 'id'})
NAME_COLUMN_KEYS = frozenset({
    'name', 'full name', 'fullname', 'first name', 'middle name', 'last name',
})
GRADE_COLUMN_KEYS = frozenset({'grade', 'grade level'})
SECTION_COLUMN_KEYS = frozenset({'section'})
_SOURCE_POSITION_SUFFIX = re.compile(r'__column_\d+$', re.IGNORECASE)


def normalizeColumnKey(name):
    """Canonical lowercase key; underscores, hyphens, and spaces are equal."""
    if name is None:
        return ''
    value = unicodedata.normalize('NFKC', str(name)).strip().casefold()
    value = _SOURCE_POSITION_SUFFIX.sub('', value)
    return ' '.join(part for part in re.split(r'[_\-\s]+', value) if part)


def isGradeSectionColumn(name):
    """Recognize a combined grade/section source column as a composite field."""
    normalized = normalizeColumnKey(name)
    words = re.sub(r'[^a-z0-9]+', ' ', normalized).strip()
    return words in {'grade section', 'grade level section'}


def formatColumnLabel(name):
    """Humanize a source heading, uppercasing only standalone LRN and ID."""
    value = unicodedata.normalize('NFKC', str(name or '')).strip()
    value = _SOURCE_POSITION_SUFFIX.sub('', value)
    words = [part for part in re.split(r'[_\-\s]+', value) if part]
    return ' '.join(
        word.upper() if word.casefold() in ABBREVIATIONS else word[:1].upper() + word[1:].lower()
        for word in words
    )


def buildFieldDescriptors(columns):
    """Return unique key/label descriptors, preserving source order and values.

    Columns can be raw strings or dictionaries with ``key`` and ``label``.
    Duplicate normalized identifiers get a deterministic source-position key;
    duplicate human labels get a numbered display suffix.
    """
    descriptors = []
    seen_keys = {}
    seen_labels = {}
    for index, column in enumerate(columns, start=1):
        if isinstance(column, dict):
            raw_key = str(column.get('key') or '')
            raw_label = str(column.get('label') or raw_key)
            source_position = int(column.get('source_position', index))
        else:
            raw_key = raw_label = str(column or '')
            source_position = index
        canonical = normalizeColumnKey(raw_key)
        if not canonical:
            continue
        seen_keys[canonical] = seen_keys.get(canonical, 0) + 1
        field_key = canonical.replace(' ', '_')
        source_suffix = _SOURCE_POSITION_SUFFIX.search(raw_key)
        if source_suffix:
            # Already-persisted identifiers keep their source-position suffix.
            field_key = raw_key
        elif seen_keys[canonical] > 1:
            field_key = f'{field_key}__column_{source_position}'
        label = formatColumnLabel(raw_label)
        if not label:
            continue
        seen_labels[label.casefold()] = seen_labels.get(label.casefold(), 0) + 1
        if seen_labels[label.casefold()] > 1:
            label = f'{label} ({seen_labels[label.casefold()]})'
        descriptors.append({'key': field_key, 'label': label})
    return descriptors
