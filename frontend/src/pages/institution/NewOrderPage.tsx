import { useState, useRef, useCallback, useEffect, useMemo, useContext, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import {
    ChevronRight, ArrowLeft, Upload, CheckCircle2,
    FileText, Info, AlertCircle, Check, QrCode, Download,
    Loader2, X, ChevronLeft, Pencil, Search,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import api from '../../utils/api'
import { useOrders } from '../../context/OrderContext'
import { mapRosterValues } from '../../utils/rosterMapping'
import { downloadRosterTemplate } from '../../utils/excelExports'
import { InstitutionHeaderActionContext } from '../../components/layout/InstitutionHeaderActionContext'

type OrderStep = 1 | 2 | 3

type PreviewColumn = {
    key: string
    label: string
}

type ImportedRow = {
    row: number
    name: string
    values: Record<string, string>
}

type PreviewRow = ImportedRow & {
    errors: string[]
}

type DuplicateFieldGroup = {
    key: string
    label: string
    value: string
    rowNumbers: number[]
}

const NAME_KEYS = ['full_name', 'name', 'fullname', 'first_name', 'middle_name', 'middle_initial', 'm_i', 'mi', 'last_name']

function isNameColumn(key: string) {
    return NAME_KEYS.includes(key.replace(/__column_\d+$/i, '').toLowerCase().replace(/[.\s-]+/g, '_'))
}

function normalizeFieldKey(key: string) {
    return key.replace(/__column_\d+$/i, '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .replace(/[_.\-/]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function isPrimaryIdColumn(key: string) {
    return ['student id', 'id number', 'id no', 'student number'].includes(normalizeFieldKey(key))
}

const NON_UNIQUE_FIELD_KEYWORDS = ['grade', 'section', 'department', 'office', 'position', 'level', 'year', 'strand', 'course']

function isNonUniqueCategoryColumn(key: string) {
    const normalized = normalizeFieldKey(key)
    return NON_UNIQUE_FIELD_KEYWORDS.some((keyword) => normalized.includes(keyword))
}

function isGuardianColumn(key: string) {
    const normalized = normalizeFieldKey(key)
    return normalized.includes('parent') || normalized.includes('guardian')
        || normalized.includes('emergency contact')
        || (normalized.includes('contact') && ['person', 'name', 'number', 'phone', ' no'].some((label) => normalized.includes(label)))
}

function rowLastName(row: PreviewRow, columns: PreviewColumn[]) {
    const explicitLastName = columns.find(({ key }) => ['last name', 'surname', 'family name'].includes(normalizeFieldKey(key)))
    const explicitValue = explicitLastName ? String(row.values[explicitLastName.key] ?? '').trim() : ''
    if (explicitValue) return explicitValue.toLowerCase()

    const mapped = mapRosterValues(row.values).name.trim().split(/\s+/).filter(Boolean)
    return mapped.length > 1 ? mapped[mapped.length - 1].toLowerCase() : ''
}

function findDuplicateFieldValues(rows: PreviewRow[], columns: PreviewColumn[]): DuplicateFieldGroup[] {
    const groups: DuplicateFieldGroup[] = []
    for (const column of columns) {
        if (isPrimaryIdColumn(column.key) || isNonUniqueCategoryColumn(column.key)) continue
        const values = new Map<string, { displayValue: string; rows: number[] }>()
        for (const row of rows) {
            const value = String(row.values[column.key] ?? '').trim().replace(/\s+/g, ' ')
            if (!value) continue
            const normalizedValue = value.toLowerCase()
            const group = values.get(normalizedValue) ?? { displayValue: value, rows: [] }
            group.rows.push(row.row)
            values.set(normalizedValue, group)
        }
        for (const group of values.values()) {
            if (group.rows.length <= 1) continue

            const duplicatedRows = isGuardianColumn(column.key)
                ? group.rows.filter((rowNumber) => {
                    const row = rows.find((candidate) => candidate.row === rowNumber)
                    if (!row) return false
                    const lastName = rowLastName(row, columns)
                    return !lastName || group.rows.some((otherRowNumber) => {
                        if (otherRowNumber === rowNumber) return false
                        const otherRow = rows.find((candidate) => candidate.row === otherRowNumber)
                        return !otherRow || rowLastName(otherRow, columns) !== lastName
                    })
                })
                : group.rows

            if (duplicatedRows.length > 1) groups.push({ key: column.key, label: column.label, value: group.displayValue, rowNumbers: duplicatedRows })
        }
    }
    return groups
}

function validateRows(rows: ImportedRow[]): PreviewRow[] {
    const mapped = rows.map((row) => ({ row, roster: mapRosterValues(row.values) }))
    const idCounts = new Map<string, number>()
    for (const { roster } of mapped) {
        const id = roster.student_id.trim()
        if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1)
    }
    return mapped.map(({ row, roster }) => {
        const errors: string[] = []
        if (!roster.name.trim()) errors.push('Missing name')
        if (roster.student_id && (idCounts.get(roster.student_id) ?? 0) > 1) errors.push(`Duplicate ID number: ${roster.student_id}`)
        return { ...row, name: roster.name, errors }
    })
}

function StepIndicator({ step, current }: { step: OrderStep; current: OrderStep }) {
    const isDone = step < current
    const isActive = step === current
    return (
        <div className="flex items-center gap-2">
            <div className={cn(
                'size-7 rounded-full flex shrink-0 items-center justify-center text-xs font-bold transition-all',
                isDone ? 'bg-emerald-100 text-emerald-700' : isActive ? 'bg-blue-700 text-white' : 'bg-blue-50 text-[var(--text)]'
            )}>
                {isDone ? <Check size={16} /> : step}
            </div>
            <span className={cn('whitespace-nowrap text-xs font-medium sm:text-xs',
                isActive ? 'text-blue-700' : isDone ? 'text-emerald-700' : 'text-[var(--text)]')}>
                {step === 1 ? 'Upload List' : step === 2 ? 'Review & Confirm' : 'Generate QR Codes'}
            </span>
        </div>
    )
}

function StepDivider({ done }: { done: boolean }) {
    return <div className={cn('mx-1.5 h-px w-5 shrink-0 sm:w-7', done ? 'bg-emerald-500' : 'bg-[var(--border)]')} />
}

export default function NewOrderPage() {
    const navigate = useNavigate()
    const { addOrder } = useOrders()
    const setHeaderAction = useContext(InstitutionHeaderActionContext)

    const [step, setStep] = useState<OrderStep>(1)
    const [batchName, setBatchName] = useState('')
    const [file, setFile] = useState<File | null>(null)
    const [isDragOver, setIsDragOver] = useState(false)
    const [parsing, setParsing] = useState(false)
    const [parsedRows, setParsedRows] = useState<PreviewRow[]>([])
    const [columns, setColumns] = useState<PreviewColumn[]>([])
    const [page, setPage] = useState(1)
    const [showIssuesOnly, setShowIssuesOnly] = useState(false)
    const [rowSearch, setRowSearch] = useState('')
    const [editingRow, setEditingRow] = useState<PreviewRow | null>(null)
    const [editingName, setEditingName] = useState('')
    const [showDuplicateModal, setShowDuplicateModal] = useState(false)
    const [parseError, setParseError] = useState<string | null>(null)
    const [creatingOrder, setCreatingOrder] = useState(false)
    const [createdOrder, setCreatedOrder] = useState<any | null>(null)
    const [downloadingQR, setDownloadingQR] = useState(false)
    const [downloadedQR, setDownloadedQR] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const errorRows = parsedRows.filter((r) => r.errors.length > 0)
    const duplicateGroups = useMemo(() => findDuplicateFieldValues(parsedRows, columns), [parsedRows, columns])
    const duplicateInfoByRow = useMemo(() => {
        const byRow = new Map<number, { labels: Set<string>; keys: Set<string> }>()
        for (const group of duplicateGroups) {
            for (const rowNumber of group.rowNumbers) {
                const info = byRow.get(rowNumber) ?? { labels: new Set<string>(), keys: new Set<string>() }
                info.labels.add(group.label)
                info.keys.add(group.key)
                byRow.set(rowNumber, info)
            }
        }
        return byRow
    }, [duplicateGroups])
    const validRows = parsedRows.filter((row) => row.errors.length === 0 && !duplicateInfoByRow.has(row.row))
    const incompleteRows = useMemo(() => parsedRows.filter((row) =>
        row.errors.length > 0 || duplicateInfoByRow.has(row.row) || columns.some(({ key }) => !row.values[key]?.trim()),
    ), [parsedRows, duplicateInfoByRow, columns])
    const deferredRowCount = useMemo(() => new Set([
        ...errorRows.map((row) => row.row),
        ...duplicateInfoByRow.keys(),
    ]).size, [errorRows, duplicateInfoByRow])
    const issueSummary = useMemo(() => {
        const issueCount = parsedRows.reduce((total, row) => {
            const missingCount = columns.filter(({ key }) => !row.values[key]?.trim()).length
            const otherErrors = row.errors.filter((error) => error !== 'Missing name').length
            const duplicateCount = duplicateInfoByRow.get(row.row)?.labels.size ?? 0
            return total + missingCount + otherErrors + duplicateCount
        }, 0)
        return { issueCount, rowCount: incompleteRows.length }
    }, [parsedRows, columns, duplicateInfoByRow, incompleteRows.length])

    const pageSize = 20
    const filteredRows = showIssuesOnly ? incompleteRows : parsedRows
    const normalizedSearch = rowSearch.trim().toLowerCase()
    const previewRows = normalizedSearch
        ? filteredRows.filter((row) => {
            const roster = mapRosterValues(row.values)
            return `${row.name} ${roster.student_id} ${Object.values(row.values).join(' ')}`.toLowerCase().includes(normalizedSearch)
        })
        : filteredRows
    const pageCount = Math.max(1, Math.ceil(previewRows.length / pageSize))
    const currentPage = Math.min(page, pageCount)
    const start = (currentPage - 1) * pageSize
    const visibleRows = previewRows.slice(start, start + pageSize)

    const handleSaveRow = () => {
        if (!editingRow) return
        const hasNameColumn = columns.some(({ key }) => isNameColumn(key))
        const updatedRow = hasNameColumn
            ? editingRow
            : { ...editingRow, values: { ...editingRow.values, 'Full Name': editingName.trim() } }
        setParsedRows((rows) => validateRows(rows.map((row) => row.row === updatedRow.row ? updatedRow : row)))
        setPage(currentPage)
        setEditingRow(null)
        setEditingName('')
        setShowDuplicateModal(false)
    }
    const editingNameIsValid = editingRow
        ? Boolean(mapRosterValues(editingRow.values, editingName).name.trim())
        : false

    const handleAddRow = () => {
        if (editingRow || creatingOrder) return
        const nextRowNumber = parsedRows.reduce((maxRow, row) => Math.max(maxRow, row.row), 0) + 1
        const newRow: PreviewRow = {
            row: nextRowNumber,
            name: '',
            values: Object.fromEntries(columns.map(({ key }) => [key, ''])),
            errors: ['Missing name'],
        }
        setParsedRows((rows) => [...rows, newRow])
        setEditingRow(newRow)
        setEditingName('')
        setRowSearch('')
        setShowIssuesOnly(true)
        setPage(Math.ceil((incompleteRows.length + 1) / pageSize))
    }

    // ── Step 1: file selection ────────────────────────────────────────────────

    const handleFileChange = (f: File) => {
        setFile(f)
        setParseError(null)
        setParsedRows([])
        setRowSearch('')
        setShowIssuesOnly(false)
        setEditingRow(null)
        setEditingName('')
    }

    const startNewOrder = useCallback(() => {
        setStep(1)
        setBatchName('')
        setFile(null)
        setParsedRows([])
        setColumns([])
        setPage(1)
        setShowIssuesOnly(false)
        setRowSearch('')
        setEditingRow(null)
        setEditingName('')
        setParseError(null)
        setCreatedOrder(null)
        setDownloadedQR(false)
        if (fileInputRef.current) fileInputRef.current.value = ''
    }, [])

    useEffect(() => {
        setHeaderAction(step === 1 ? { label: 'New Order', onClick: startNewOrder } : null)
        return () => setHeaderAction(null)
    }, [setHeaderAction, startNewOrder, step])

    const handleDrop = useCallback((e: DragEvent) => {
        e.preventDefault()
        setIsDragOver(false)
        const f = e.dataTransfer.files[0]
        if (f) handleFileChange(f)
    }, [])

    const handleParseAndContinue = async () => {
        if (!file || !batchName.trim()) return
        setParsing(true)
        setParseError(null)
        try {
            const formData = new FormData()
            formData.append('file', file)
            const res = await api.post('/orders/parse-file/', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            })

            const importedRows: ImportedRow[] | undefined = res.data.preview_rows
            const importedColumns: PreviewColumn[] | undefined = res.data.columns

          if (!importedRows || !importedColumns) {
            setParseError(
              res.data.sheets?.length > 1
                  ? 'Select a worksheet before previewing this workbook.'
                  : 'This file format does not provide a flexible preview yet.',
            )
            return
          }
            setColumns(importedColumns)
            setParsedRows(validateRows(importedRows))
            setPage(1)
            setShowIssuesOnly(false)
            setRowSearch('')
            setStep(2)
        } catch (err) {
            const message = isAxiosError(err) ? err.response?.data?.error : undefined
            setParseError(message || 'Failed to parse file. Please check the format.')
        } finally {
            setParsing(false)
        }
    }
    // ── Step 2: create order ──────────────────────────────────────────────────

    const handleCreateOrder = async (confirmDuplicateValues = false) => {
        if (!batchName.trim() || parsedRows.length === 0) return
        if (duplicateGroups.length > 0 && !confirmDuplicateValues) {
            setShowDuplicateModal(true)
            return
        }
        setShowDuplicateModal(false)
        setCreatingOrder(true)
        try {
            const res = await api.post('/orders/', {
                batch_name: batchName.trim(),
                school_name: batchName.trim(),
                source_columns: columns.map(({ key, label }) => ({ key, label })),
                students: parsedRows.map((row) => {
                    const mapped = mapRosterValues(row.values)
                    return {
                        name: mapped.name,
                        student_id: mapped.student_id,
                        grade: mapped.grade,
                        section: mapped.section,
                        extra_fields: row.values,
                        source_data: row.values,
                        source_row_number: row.row,
                    }
                }),
            })
            const order = res.data?.order ?? res.data
            setCreatedOrder({ ...order, client_total_rows: parsedRows.length })
            addOrder(order)
            setStep(3)
        } catch (err) {
            const message = isAxiosError(err) ? err.response?.data?.error : undefined
            alert(message || 'Failed to create order.')
        } finally {
            setCreatingOrder(false)
        }
    }

    // ── Step 3: download QR ───────────────────────────────────────────────────

    const handleDownloadQR = async () => {
        if (!createdOrder?.id) return
        setDownloadingQR(true)
        try {
            const res = await api.get(`/orders/${createdOrder.id}/qr-codes/download/`, { responseType: 'blob' })
            const url = URL.createObjectURL(res.data)
            const a = document.createElement('a')
            a.href = url
            a.download = `qr-codes-order-${createdOrder.id}.zip`
            a.click()
            URL.revokeObjectURL(url)
            setDownloadedQR(true)
        } catch (err: any) {
            alert(err.response?.data?.error || 'Failed to download QR codes.')
        } finally {
            setDownloadingQR(false)
        }
    }

    return (
        <div className="flex flex-col min-h-full">
            <div className="flex flex-1 flex-col gap-5 bg-blue-50">
                {/* Compact workflow strip; the page title lives in the shared top bar. */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-white px-4 py-2 sm:gap-3 sm:px-6">
                    <div className="shrink-0">
                        <p className="text-xs font-bold uppercase tracking-[0.7px] text-blue-700">
                            New Order · Step {step} of 3
                        </p>
                        <h2 className="text-base font-semibold leading-tight text-[var(--text-h)]">
                            {step === 1 ? 'Upload list' : step === 2 ? 'Review data' : 'Generate QR codes'}
                        </h2>
                    </div>
                    <div className="ml-auto flex min-w-0 items-center justify-end overflow-x-auto">
                        <StepIndicator step={1} current={step} />
                        <StepDivider done={step > 1} />
                        <StepIndicator step={2} current={step} />
                        <StepDivider done={step > 2} />
                        <StepIndicator step={3} current={step} />
                    </div>
                </div>
                {/* ── STEP 1 ── */}
                {step === 1 && (
                    <div className="flex flex-col gap-4 px-4 pb-4 sm:px-6 sm:pb-6">
                        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
                            <div className="flex min-w-0 flex-col gap-4">
                                {/* Batch name */}
                                <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
                                    <label className="text-sm font-semibold text-[var(--text)] uppercase tracking-[0.4px] block mb-2">
                                        Batch Name <span className="text-red-700">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. 2024 Undergraduate Batch"
                                        value={batchName}
                                        onChange={(e) => setBatchName(e.target.value)}
                                        className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2.5 text-sm text-[var(--text)] placeholder:opacity-60 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 transition-colors"
                                    />
                                </div>

                                {/* Drop zone */}
                                <div
                                    onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
                                    onDragLeave={() => setIsDragOver(false)}
                                    onDrop={handleDrop}
                                    onClick={() => !file && fileInputRef.current?.click()}
                                    className={cn(
                                        'min-h-[260px] border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer',
                                        isDragOver ? 'border-blue-500 bg-blue-50' :
                                            file ? 'border-emerald-500 bg-emerald-50 cursor-default' :
                                                'border-blue-200 bg-white hover:border-blue-400 hover:bg-blue-50 shadow-sm'
                                    )}>
                                    <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" onChange={(e) => {
                                        const f = e.target.files?.[0]
                                        if (f) handleFileChange(f)
                                    }} className="hidden" />
                                    {file ? (
                                        <>
                                            <div className="mb-3 flex size-14 items-center justify-center rounded-xl bg-emerald-100">
                                                <CheckCircle2 size={28} className="text-emerald-600" />
                                            </div>
                                            <p className="text-base font-semibold text-emerald-800">{file.name}</p>
                                            <p className="text-sm text-[var(--text)] mt-1">
                                                {(file.size / 1024).toFixed(1)} KB · Ready to process
                                            </p>
                                            <button onClick={(e) => { e.stopPropagation(); setFile(null) }}
                                                className="mt-3 flex items-center gap-1 text-sm text-[var(--text)] hover:text-[var(--text)]">
                                                <X size={12} /> Replace file
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <div className="w-14 h-14 rounded-2xl bg-blue-100 flex items-center justify-center mb-3">
                                                <Upload size={24} className="text-blue-700" />
                                            </div>
                                            <p className="text-base font-semibold text-[var(--text-h)]">Drag and drop your subject list</p>
                                            <p className="text-sm text-[var(--text)] mt-1">or click to browse from your computer</p>
                                            <button onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click() }}
                                                className="mt-4 bg-blue-700 text-white text-sm font-medium px-5 py-2.5 rounded-lg hover:bg-blue-800 transition-colors">
                                                Select File
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>

                            <aside className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text-h)]">Your file needs these columns</h2>
                                    <p className="mt-1 text-xs leading-4 text-[var(--text)]">Suggested fields only. Other spreadsheet columns are accepted.</p>
                                </div>
                                <ul className="space-y-2 text-xs text-[var(--text)]">
                                    {[
                                        { label: 'ID number', optional: false },
                                        { label: 'Last name', optional: false },
                                        { label: 'First name', optional: false },
                                        { label: 'Group (grade, department or office)', optional: false },
                                        { label: 'Middle initial', optional: true },
                                        { label: 'Section or position', optional: true },
                                        { label: 'Emergency contact', optional: true },
                                    ].map(({ label, optional }) => (
                                        <li key={String(label)} className="flex items-start gap-2">
                                            <span className="mt-0.5 inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border border-blue-200 text-xs text-blue-700">·</span>
                                            <span>{label}{optional && <span className="text-[var(--text)]"> (optional)</span>}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="flex items-center gap-2 border-t border-blue-100 pt-3 text-xs text-[var(--text)]">
                                    <Info size={12} className="shrink-0 text-blue-700" /> Max 25 MB · .csv, .xlsx, .xls
                                </div>
                                <button type="button" onClick={() => void downloadRosterTemplate()} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                                    <FileText size={12} /> Download template (.xlsx)
                                </button>
                            </aside>
                        </div>

                        {parseError && (
                            <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                                <AlertCircle size={15} className="shrink-0 text-red-700" />
                                <p className="text-sm text-red-700">{parseError}</p>
                            </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-blue-100">
                            <button onClick={() => navigate('/client/orders')}
                                className="flex items-center gap-2 rounded-lg border border-blue-200 px-4 py-2 text-sm text-[var(--text)] transition-colors hover:bg-blue-50">
                                <ArrowLeft size={14} /> Cancel
                            </button>
                            <button
                                onClick={handleParseAndContinue}
                                disabled={!file || !batchName.trim() || parsing}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
                                {parsing ? <><Loader2 size={14} className="animate-spin" /> Parsing…</> : <>Continue to Review <ChevronRight size={14} /></>}
                            </button>
                        </div>
                    </div>
                )}

                {/* ── STEP 2 ── */}
                {step === 2 && (
                    <div className="flex min-w-0 flex-col gap-4 px-4 pb-4 sm:px-6 sm:pb-6">
                        <section aria-label="Review row filters" className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-white px-4 py-3 shadow-sm xl:flex-row xl:items-center xl:justify-between">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                                <span className="font-semibold text-[var(--text-h)]">{parsedRows.length} rows</span>
                                {issueSummary.issueCount > 0 && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                                        <AlertCircle size={13} /> {issueSummary.issueCount} issues in {issueSummary.rowCount} rows
                                    </span>
                                )}
                            </div>
                            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                                <div role="group" aria-label="Filter rows by status" className="flex items-center gap-1.5">
                                    <button type="button" aria-pressed={!showIssuesOnly}
                                        onClick={() => { setShowIssuesOnly(false); setPage(1) }}
                                        className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors', !showIssuesOnly ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-100 bg-white text-[var(--text)] hover:bg-blue-50')}>
                                        All rows <span className="opacity-80">{parsedRows.length}</span>
                                    </button>
                                    <button type="button" aria-pressed={showIssuesOnly}
                                        onClick={() => { setShowIssuesOnly(true); setPage(1) }}
                                        className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors', showIssuesOnly ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-100 bg-white text-[var(--text)] hover:bg-blue-50')}>
                                        Rows with issues <span className="opacity-80">{issueSummary.rowCount}</span>
                                    </button>
                                </div>
                                <label className="relative block w-full sm:w-56">
                                    <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text)]" />
                                    <input type="search" value={rowSearch} onChange={(event) => { setRowSearch(event.target.value); setPage(1) }}
                                        placeholder="Search name or ID" aria-label="Search rows by name or ID"
                                        className="h-9 w-full rounded-lg border border-blue-100 bg-white pl-9 pr-3 text-xs text-[var(--text)] outline-none placeholder:opacity-60 focus:border-blue-400" />
                                </label>
                            </div>
                        </section>
                        <section aria-labelledby="data-preview-title"
                            className="min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
                            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 px-5 py-3.5">
                                <div className="flex items-center gap-2.5">
                                    <h2 id="data-preview-title" className="text-sm font-semibold text-[var(--text-h)]">Data Preview</h2>
                                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-blue-700">
                                        Parsed results
                                    </span>
                                </div>
                                <div className="flex items-center gap-4 text-xs font-medium" aria-live="polite">
                                    <span className="flex items-center gap-1.5 text-emerald-700">
                                        <CheckCircle2 size={14} /> {validRows.length} valid
                                    </span>
                                    {incompleteRows.length > 0 && <span className="flex items-center gap-1.5 text-amber-700"><AlertCircle size={14} /> {incompleteRows.length} incomplete</span>}
                                    {errorRows.length > 0 && (
                                        <span className="flex items-center gap-1.5 text-red-700">
                                            <AlertCircle size={14} /> {errorRows.length} {errorRows.length === 1 ? 'error' : 'errors'}
                                        </span>
                                    )}
                                </div>
                            </header>
                            <div className="max-h-[55vh] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
                                role="region" aria-label="Spreadsheet rows" tabIndex={0}>
                                <table className="w-full border-separate border-spacing-0 text-sm">
                                    <thead className="sticky top-0 z-20 bg-blue-50 text-xs uppercase tracking-wide text-blue-800">
                                        <tr>
                                            <th scope="col" className="border-b border-blue-100 px-4 py-3 text-left">Row</th>
                                            {columns.map(({ key, label }) => (
                                                <th key={key} scope="col" className="whitespace-nowrap border-b border-blue-100 px-4 py-3 text-left">{label}</th>
                                            ))}
                                            <th scope="col" className="border-b border-blue-100 px-4 py-3 text-left">Status</th>
                                            <th scope="col" className="sticky right-0 border-b border-l border-blue-100 bg-blue-50 px-4 py-3 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {visibleRows.map((row) => {
                                            const hasError = row.errors.length > 0
                                            const missingFields = columns.filter(({ key }) => !row.values[key]?.trim())
                                            const missingFieldLabels = missingFields.map(({ label }) => label)
                                            const hasMissingName = row.errors.includes('Missing name')
                                            const otherErrors = row.errors.filter((error) => error !== 'Missing name')
                                            const duplicateInfo = duplicateInfoByRow.get(row.row)
                                            const repeatedFieldLabels = Array.from(duplicateInfo?.labels ?? [])
                                            const statusDetails = [
                                                ...(missingFieldLabels.length ? [`Missing fields: ${missingFieldLabels.join(', ')}`] : []),
                                                ...(repeatedFieldLabels.length ? [`Repeated values: ${repeatedFieldLabels.join(', ')}`] : []),
                                                ...otherErrors,
                                                ...(hasMissingName && !missingFields.some(({ key }) => isNameColumn(key)) ? ['Missing name'] : []),
                                            ]
                                            const hasMissingFields = missingFields.length > 0
                                            const hasDuplicateValues = repeatedFieldLabels.length > 0
                                            const isEditing = editingRow?.row === row.row
                                            const hasNameColumn = columns.some(({ key }) => isNameColumn(key))
                                            return (
                                                <tr key={row.row} className={cn('group', hasError
                                                    ? isEditing ? 'bg-red-50' : 'bg-red-50 hover:bg-red-100/70'
                                                    : hasMissingFields || hasDuplicateValues ? 'bg-amber-50/70 hover:bg-amber-100/70'
                                                    : 'odd:bg-white even:bg-blue-50 hover:bg-blue-50')}>
                                                    <th scope="row" className="border-b border-blue-50 px-4 py-2.5 text-left font-normal tabular-nums text-[var(--text)]">
                                                        {row.row}
                                                    </th>
                                                    {!hasNameColumn && (
                                                        <td className="min-w-[150px] whitespace-nowrap border-b border-blue-50 px-3 py-2">
                                                            {isEditing ? (
                                                                <input aria-label={`Subject name for row ${row.row}`} value={editingName}
                                                                    onChange={(event) => setEditingName(event.target.value)}
                                                                    className="w-full min-w-[130px] rounded-md border border-blue-300 bg-white px-2.5 py-1.5 text-sm text-[var(--text-h)] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
                                                            ) : <span className={row.name ? 'text-[var(--text)]' : 'font-medium text-amber-700'}>{row.name || 'Missing name'}</span>}
                                                        </td>
                                                    )}
                                                    {columns.map(({ key }) => {
                                                        const value = row.values[key]
                                                        const isMissing = !value?.trim()
                                                        const missingName = hasMissingName && isNameColumn(key) && isMissing
                                                        const hasDuplicate = duplicateInfo?.keys.has(key) ?? false
                                                        return (
                                                            <td key={key} className={cn(
                                                                'min-w-[120px] whitespace-nowrap border-b border-blue-50 px-3 py-2',
                                                                missingName ? 'font-medium text-red-700' : isMissing || hasDuplicate ? 'font-medium text-amber-700' : 'text-[var(--text)]',
                                                            )}>
                                                                {isEditing ? (
                                                                    <input aria-label={`${columns.find((column) => column.key === key)?.label ?? key} for row ${row.row}`}
                                                                        value={editingRow.values[key] ?? ''}
                                                                        onChange={(event) => setEditingRow((previous) => previous && previous.row === row.row
                                                                            ? { ...previous, values: { ...previous.values, [key]: event.target.value } }
                                                                            : previous)}
                                                                        className={cn('w-full min-w-[110px] rounded-md border bg-white px-2.5 py-1.5 text-sm text-[var(--text-h)] outline-none focus:ring-2', missingName ? 'border-red-300 focus:border-red-500 focus:ring-red-100' : isMissing || hasDuplicate ? 'border-amber-300 focus:border-amber-500 focus:ring-amber-100' : 'border-blue-300 focus:border-blue-600 focus:ring-blue-100')} />
                                                                ) : isMissing ? 'Missing' : <>{value}{hasDuplicate && <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-xs font-semibold text-amber-800">Duplicate</span>}</>}
                                                            </td>
                                                        )
                                                    })}
                                                    <td className="whitespace-nowrap border-b border-blue-50 px-4 py-2.5">
                                                        <span className={cn('inline-block max-w-[280px] truncate align-middle rounded-full px-2 py-0.5 text-xs font-medium',
                                                            hasError ? 'bg-red-100 text-red-700' : hasMissingFields || hasDuplicateValues ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')}
                                                            title={statusDetails.join(' · ')}>
                                                            {statusDetails.length ? statusDetails.join(' · ') : 'Complete'}
                                                        </span>
                                                    </td>
                                                    <td className={cn('sticky right-0 border-b border-l border-blue-100 px-3 py-2 text-right',
                                                        isEditing ? 'bg-blue-50' : hasError ? 'bg-red-50 group-hover:bg-red-100' : 'bg-white group-even:bg-blue-50 group-hover:bg-blue-50')}>
                                                        {isEditing ? (
                                                            <div className="flex items-center justify-end gap-1.5">
                                                                <button type="button" disabled={creatingOrder || !editingNameIsValid}
                                                                    onClick={handleSaveRow}
                                                                    className="rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50">Save</button>
                                                                <button type="button" disabled={creatingOrder}
                                                                    onClick={() => { setEditingRow(null); setEditingName('') }}
                                                                    className="rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-blue-50 disabled:opacity-50">Cancel</button>
                                                            </div>
                                                        ) : (
                                                            <button type="button" disabled={creatingOrder || Boolean(editingRow)}
                                                                aria-label={`${hasError ? 'Fix error in' : 'Edit'} row ${row.row}`}
                                                                onClick={() => { setEditingRow({ ...row, values: { ...row.values } }); setEditingName(row.name) }}
                                                                className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold disabled:opacity-50',
                                                                    hasError ? 'text-red-700 hover:bg-red-100' : 'text-blue-700 hover:bg-blue-100')}>
                                                                {hasError ? <AlertCircle size={13} /> : <Pencil size={13} />}
                                                                {hasError ? 'Fix error' : 'Edit'}
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                        {visibleRows.length === 0 && (
                                            <tr>
                                                <td colSpan={columns.length + 3 + (columns.some(({ key }) => isNameColumn(key)) ? 0 : 1)} className="px-5 py-8 text-center text-[var(--text)]">
                                                    {showIssuesOnly ? 'No incomplete rows.' : 'No rows found in this worksheet.'}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-100 bg-blue-50 px-5 py-3 text-xs">
                                <div className="flex flex-wrap items-center gap-3">
                                    <button type="button" onClick={handleAddRow} disabled={creatingOrder || Boolean(editingRow)}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        <span className="text-base leading-none">＋</span> Add Row
                                    </button>
                                    <span className="tabular-nums text-[var(--text)]" aria-live="polite">
                                        {previewRows.length
                                            ? `Showing ${start + 1}–${start + visibleRows.length} of ${previewRows.length} rows`
                                            : '0 rows'}
                                    </span>
                                    <button type="button" aria-label="Previous page" disabled={currentPage === 1}
                                        onClick={() => setPage(currentPage - 1)}
                                        className="rounded-md border border-blue-200 bg-white p-1.5 text-[var(--text)] hover:bg-blue-50 disabled:opacity-40">
                                        <ChevronLeft size={13} />
                                    </button>
                                    <span className="font-semibold tabular-nums text-blue-700">{currentPage} / {pageCount}</span>
                                    <button type="button" aria-label="Next page" disabled={currentPage === pageCount}
                                        onClick={() => setPage(currentPage + 1)}
                                        className="rounded-md border border-blue-200 bg-white p-1.5 text-[var(--text)] hover:bg-blue-50 disabled:opacity-40">
                                        <ChevronRight size={13} />
                                    </button>
                                </div>
                            </footer>
                        </section>

                        <div className="flex items-center justify-between pt-2 border-t border-blue-100">
                            <button onClick={() => setStep(1)}
                                className="flex items-center gap-2 rounded-lg border border-blue-200 px-4 py-2 text-sm text-[var(--text)] transition-colors hover:bg-blue-50">
                                <ArrowLeft size={14} /> Back
                            </button>
                            <div className="flex items-center gap-3">
                                {deferredRowCount > 0 && <p className="text-sm font-medium text-amber-700">{deferredRowCount} row{deferredRowCount === 1 ? '' : 's'} will be deferred for correction. Other rows can proceed now.</p>}
                                <button
                                    onClick={() => void handleCreateOrder()}
                                    disabled={creatingOrder || parsedRows.length === 0}
                                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
                                    {creatingOrder
                                        ? <><Loader2 size={14} className="animate-spin" /> Creating Order…</>
                                        : <>Create Order{deferredRowCount ? ` · defer ${deferredRowCount} rows` : ''} <ChevronRight size={14} /></>}
                                </button>
                            </div>
                        </div>
                        {showDuplicateModal && (
                            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowDuplicateModal(false) }}>
                                <section role="dialog" aria-modal="true" aria-labelledby="duplicate-review-title" className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-2xl">
                                    <header className="flex items-start gap-3 border-b border-blue-100 px-5 py-4">
                                        <div className="mt-0.5 rounded-lg bg-amber-100 p-2 text-amber-700"><AlertCircle size={17} /></div>
                                        <div className="min-w-0 flex-1">
                                            <h2 id="duplicate-review-title" className="text-base font-bold text-[var(--text-h)]">Review repeated field values</h2>
                                            <p className="mt-1 text-xs leading-5 text-[var(--text)]">Some non-ID values appear in more than one row. This can be intentional, such as shared grade, section, address, or guardian details.</p>
                                        </div>
                                        <button type="button" aria-label="Close duplicate review" onClick={() => setShowDuplicateModal(false)} className="rounded-md p-2 text-[var(--text)] hover:bg-blue-50"><X size={16} /></button>
                                    </header>
                                    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                                        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--text)]">{duplicateGroups.length} repeated field/value groups</p>
                                        <div className="space-y-2">
                                            {duplicateGroups.map((group, index) => (
                                                <div key={`${group.key}-${group.value}-${index}`} className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                                        <p className="text-xs font-semibold text-[var(--text)]">{group.label}: <span className="font-bold text-amber-800">{group.value}</span></p>
                                                        <span className="text-xs font-medium text-amber-800">Repeated {group.rowNumbers.length} times</span>
                                                    </div>
                                                    <p className="mt-1 break-words text-xs text-[var(--text)]">Spreadsheet rows: {group.rowNumbers.join(', ')}</p>
                                                </div>
                                            ))}
                                        </div>
                                        <p className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-[var(--text)]">Continuing submits the roster. Repeated values listed here will still be deferred for correction; repeated ID numbers are also deferred.</p>
                                    </div>
                                    <footer className="flex flex-wrap justify-end gap-2 border-t border-blue-100 bg-blue-50 px-5 py-3">
                                        <button type="button" onClick={() => {
                                            const firstDuplicateRow = duplicateGroups[0]?.rowNumbers[0]
                                            const targetIndex = incompleteRows.findIndex((row) => row.row === firstDuplicateRow)
                                            setShowIssuesOnly(true)
                                            setPage(targetIndex >= 0 ? Math.floor(targetIndex / pageSize) + 1 : 1)
                                            setShowDuplicateModal(false)
                                        }} className="rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:bg-blue-50">Review rows</button>
                                        <button type="button" disabled={creatingOrder} onClick={() => void handleCreateOrder(true)} className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50">Continue · defer repeated rows</button>
                                    </footer>
                                </section>
                            </div>
                        )}
                    </div>
                )}

                {/* ── STEP 3 ── */}
                {step === 3 && (
                    <div className="flex flex-1 justify-center px-4 py-6 sm:px-6 sm:py-8">
                        <section aria-labelledby="created-order-title" className="h-fit w-full max-w-[520px] overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
                            <header className="flex items-center justify-between gap-3 border-b border-blue-100 bg-blue-50 px-4 py-3 sm:px-5">
                                <div className="flex items-center gap-2">
                                    <QrCode size={15} className="text-blue-700" />
                                    <h3 id="created-order-title" className="text-sm font-semibold text-[var(--text)]">Order summary</h3>
                                </div>
                                <button onClick={() => navigate(`/client/orders?order=${createdOrder?.id ?? ''}`)} className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                                    Go to Order <ChevronRight size={12} />
                                </button>
                            </header>
                            <div className="flex flex-col items-center gap-4 p-4 sm:p-5">
                                <div className="flex flex-col items-center text-center">
                                    <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><CheckCircle2 size={22} /></div>
                                    <h4 className="text-base font-bold text-[var(--text-h)]">Order #{createdOrder?.id ?? '—'} created</h4>
                                    <p className="mt-1 text-xs text-[var(--text)]">{createdOrder?.ready_count ?? createdOrder?.student_count ?? 0} QR codes generated · sent to KAS</p>
                                </div>
                                <div className="w-full divide-y divide-blue-100 rounded-lg border border-blue-100 bg-white px-3.5">
                                    {[
                                        { label: 'Subjects', value: String(createdOrder?.client_total_rows ?? parsedRows.length) },
                                        { label: 'Ready', value: String(createdOrder?.ready_count ?? createdOrder?.student_count ?? 0) },
                                        { label: 'Deferred, fix before printing', value: String(createdOrder?.deferred_count ?? errorRows.length) },
                                    ].map(({ label, value }) => (
                                        <div key={label} className="flex items-center justify-between gap-3 py-2 text-xs">
                                            <span className="text-[var(--text)]">{label}</span>
                                            <strong className="tabular-nums text-[var(--text-h)]">{value}</strong>
                                        </div>
                                    ))}
                                </div>
                                <div className="grid w-full gap-2 sm:grid-cols-2">
                                    {(createdOrder?.ready_count ?? createdOrder?.student_count ?? 0) > 0 && <button
                                        onClick={handleDownloadQR}
                                        disabled={downloadingQR || downloadedQR}
                                        className={cn(
                                            'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors',
                                            downloadedQR ? 'border border-emerald-200 bg-emerald-100 text-emerald-800' :
                                                'bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60'
                                        )}>
                                        {downloadedQR ? <><CheckCircle2 size={13} /> Downloaded</> :
                                            downloadingQR ? <><Loader2 size={13} className="animate-spin" /> Preparing…</> :
                                                <><Download size={13} /> Download QR Cards</>}
                                    </button>}
                                    {(createdOrder?.deferred_count ?? 0) > 0 && <button onClick={() => navigate(`/client/orders?order=${createdOrder.id}&tab=deferred`)} className="inline-flex min-h-9 items-center justify-center rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">Fix {createdOrder.deferred_count} Deferred Rows</button>}
                                </div>
                            </div>
                        </section>
                    </div>
                )}
            </div>
        </div>
    )
}
