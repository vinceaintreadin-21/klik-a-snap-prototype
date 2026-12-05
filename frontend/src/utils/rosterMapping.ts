function normalizeHeader(value: string) {
    return value.replace(/__column_\d+$/i, '').toLowerCase().trim().replace(/[_.-]+/g, ' ').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ')
}

function splitGradeSection(value: string) {
    const raw = String(value ?? '').trim()
    if (!raw) return { grade: '', section: '' }

    const paired = raw.match(
        /^\s*(?:grade\s*)?(.+?)\s*(?:\/|\||;|,\s*|\s+[–—-]\s+)\s*(?:section\s*)?(.+?)\s*$/i,
    )
    const labeled = raw.match(/^\s*grade\s+(.+?)\s+section\s+(.+?)\s*$/i)
    const match = paired ?? labeled

    if (!match) {
        const gradeOnly = raw.match(/^\s*grade\s+(.+?)\s*$/i)
        const sectionOnly = raw.match(/^\s*section\s+(.+?)\s*$/i)
        if (gradeOnly) return { grade: gradeOnly[1].trim(), section: '' }
        if (sectionOnly) return { grade: '', section: sectionOnly[1].trim() }
        return { grade: raw, section: '' }
    }

    return {
        grade: match[1].replace(/^grade\s*/i, '').trim(),
        section: match[2].replace(/^section\s*/i, '').trim(),
    }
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
    const combined = splitGradeSection(get(
        'grade / section', 'grade section', 'grade & section', 'grade and section',
    ))
    return {
        name,
        student_id: get('student id', 'id number', 'id no', 'student number'),
        grade: get('grade', 'grade level', 'group') || combined.grade,
        section: get('section', 'section/position', 'section / position', 'position') || combined.section,
        extra_fields: values,
    }
}
