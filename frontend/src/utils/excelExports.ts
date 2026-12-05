import ExcelJS from 'exceljs'

const workbookMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function saveWorkbook(buffer: ArrayBuffer, fileName: string) {
    const blob = new Blob([buffer], { type: workbookMime })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
    URL.revokeObjectURL(url)
}

export async function downloadRosterTemplate() {
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Subject Roster')
    worksheet.columns = [
        { header: 'ID Number', key: 'student_id', width: 18 },
        { header: 'Last Name', key: 'last_name', width: 22 },
        { header: 'First Name', key: 'first_name', width: 22 },
        { header: 'M.I.', key: 'middle_initial', width: 10 },
        { header: 'Group', key: 'group', width: 16 },
        { header: 'Section / Position', key: 'section_position', width: 24 },
        { header: 'Emergency Contact', key: 'emergency_contact', width: 22 },
    ]
    worksheet.views = [{ state: 'frozen', ySplit: 1 }]
    worksheet.autoFilter = 'A1:G1'
    worksheet.getRow(1).font = { bold: true, color: { argb: 'FF6424A8' } }
    worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2E7FF' } }
    const buffer = await workbook.xlsx.writeBuffer()
    saveWorkbook(buffer as ArrayBuffer, 'queuebits-subject-roster-template.xlsx')
}

export async function downloadSubjectListXlsx(order: any, subjects: any[]) {
    const extraKeys = Array.from(new Set(subjects.flatMap((subject) =>
        Object.keys(subject.extra_data && typeof subject.extra_data === 'object' ? subject.extra_data : {}),
    )))
    const standardColumns = [
        { header: 'ID Number', key: 'student_id', width: 18 },
        { header: 'Full Name', key: 'full_name', width: 28 },
        { header: 'Group', key: 'grade_level', width: 16 },
        { header: 'Section / Position', key: 'section', width: 22 },
    ]
    const extraColumns = extraKeys.map((key) => ({ header: key, key: `extra:${key}`, width: 22 }))
    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Subjects')
    worksheet.columns = [...standardColumns, ...extraColumns]
    worksheet.views = [{ state: 'frozen', ySplit: 1 }]
    worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: standardColumns.length + extraColumns.length },
    }
    worksheet.getRow(1).font = { bold: true, color: { argb: 'FF6424A8' } }
    worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2E7FF' } }
    subjects.forEach((subject) => {
        const values: Record<string, unknown> = {
            student_id: subject.student_id ?? '',
            full_name: subject.full_name ?? '',
            grade_level: subject.grade_level ?? '',
            section: subject.section ?? subject.extra_data?.section ?? subject.extra_data?.['Section / Position'] ?? subject.extra_data?.['Section/Position'] ?? '',
        }
        for (const key of extraKeys) values[`extra:${key}`] = subject.extra_data?.[key] ?? ''
        worksheet.addRow(values)
    })
    const buffer = await workbook.xlsx.writeBuffer()
    saveWorkbook(buffer as ArrayBuffer, `order-${order.id}-subjects.xlsx`)
}
