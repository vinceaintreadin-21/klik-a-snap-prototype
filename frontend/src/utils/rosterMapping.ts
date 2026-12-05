function normalizeHeader(value: string) {
    return value.replace(/__column_\d+$/i, '').toLowerCase().trim().replace(/[_.-]+/g, ' ').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ')
}

export function mapRosterValues(values: Record<string, string>, nameOverride = '') {
    const normalized = new Map<string, string>()
    for (const [key, value] of Object.entries(values)) {
        const normalizedKey = normalizeHeader(key)
        if (!normalized.has(normalizedKey)) normalized.set(normalizedKey, String(value ?? '').trim())
    }
    const get = (...keys: string[]) => keys.map((key) => normalized.get(key) ?? '').find(Boolean) ?? ''
    const fullName = get('full name', 'fullname', 'name')
    const first = get('first name', 'firstname')
    const middle = get('middle name', 'middle initial', 'mi', 'm i')
    const last = get('last name', 'lastname', 'surname')
    const name = fullName || [first, middle, last].filter(Boolean).join(' ') || nameOverride.trim()
    return {
        name,
        student_id: get('student id', 'id number', 'id no', 'student number'),
        grade: get('grade', 'grade level', 'group'),
        section: get('section', 'section/position', 'section / position', 'position'),
        extra_fields: values,
    }
}
