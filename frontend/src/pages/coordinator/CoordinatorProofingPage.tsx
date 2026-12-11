import { useState, useEffect, useCallback } from 'react'
import {
    CheckCircle2, RotateCcw, AlertTriangle, CreditCard,
    X, ArrowLeft, Check, Search, ChevronLeft, ChevronRight,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import api from '../../utils/api'
import toast from 'react-hot-toast'
import type { CoordinatorOrder } from '../../context/CoordinatorOrderContext'
import { useCoordinatorOrders } from '../../context/CoordinatorOrderContext'
import { REVISION_REASONS, getInitials, getHue } from '../../components/coordinator/coordinatorTypes'

// ── Types ─────────────────────────────────────────────────────────────────────

type CardReviewStatus = 'pending' | 'checked' | 'approved' | 'revision'
type CardSide = 'front' | 'back'

interface ProofSubject {
    id: number
    full_name: string
    student_id: string
    grade_level: string
    section?: string
    photo_status: string
    is_approved: boolean
    processed_photo?: string
    qr_code_url?: string
    client_revision_active?: boolean
    review_status?: string
}

// ── Avatar ────────────────────────────────────────────────────────────────────

function Avatar({ name, id, size = 36 }: { name: string; id: number; size?: number }) {
    const hue = getHue(id)
    return (
        <div
            className="rounded-full flex items-center justify-center text-white font-bold shrink-0"
            style={{ width: size, height: size, fontSize: size * 0.33, background: `hsl(${hue}, 55%, 48%)` }}>
            {getInitials(name)}
        </div>
    )
}

function ProofIDCard({ subject, schoolName, side }: { subject: ProofSubject; schoolName: string; side: CardSide }) {
    if (side === 'back') {
        return (
            <div className="flex aspect-[2/3] flex-col items-center justify-between overflow-hidden rounded-lg border border-blue-100 bg-white p-4 text-[var(--text-h)]">
                <p className="text-center text-[10px] font-bold uppercase tracking-wide text-blue-800">{schoolName}</p>
                {subject.qr_code_url ? <img src={subject.qr_code_url} alt={`QR code for ${subject.full_name}`} className="my-3 size-2/5 object-contain" /> : <div className="my-3 flex size-2/5 items-center justify-center rounded border border-dashed border-blue-200 bg-blue-50 text-[9px] text-[var(--text)]">QR unavailable</div>}
                <div className="w-full rounded-lg bg-blue-50 p-3 text-center">
                    <p className="truncate text-xs font-bold">{subject.full_name}</p>
                    <p className="mt-1 text-[10px] text-[var(--text)]">{subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}</p>
                    <p className="mt-2 font-mono text-[9px] text-[var(--text)]">{subject.student_id}</p>
                </div>
            </div>
        )
    }

    return (
        <div className="flex aspect-[2/3] flex-col items-center overflow-hidden rounded-lg border border-blue-100 bg-white p-3 text-center">
            <div className="w-full rounded-t-md bg-blue-800 px-2 py-2 text-[9px] font-bold uppercase tracking-wide text-white">{schoolName}</div>
            <div className="mt-3 flex w-3/5 flex-1 items-center justify-center overflow-hidden rounded-md bg-blue-50">
                {subject.processed_photo ? <img src={subject.processed_photo} alt={subject.full_name} className="size-full object-cover" /> : <Avatar name={subject.full_name} id={subject.id} size={44} />}
            </div>
            <p className="mt-2 w-full truncate text-xs font-bold text-[var(--text-h)]">{subject.full_name}</p>
            <p className="text-[10px] text-[var(--text)]">{subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}</p>
            <p className="mb-1 mt-auto font-mono text-[9px] text-[var(--text)]">{subject.student_id}</p>
        </div>
    )
}

// ── Status badge icon ─────────────────────────────────────────────────────────

function StatusBadge({ status, size = 14 }: { status: CardReviewStatus; size?: number }) {
    if (status === 'approved') {
        return (
            <div className="flex size-8 items-center justify-center rounded-full bg-emerald-100">
                <Check size={size} className="text-emerald-800" />
            </div>
        )
    }
    if (status === 'checked') {
        return (
            <div className="flex size-8 items-center justify-center rounded-full bg-blue-100">
                <Check size={size} className="text-blue-800" />
            </div>
        )
    }
    if (status === 'revision') {
        return (
            <div className="w-8 h-8 rounded-full bg-[#ffdad6] flex items-center justify-center">
                <RotateCcw size={size} className="text-[#b91c1c]" />
            </div>
        )
    }
    return (
        <div className="w-8 h-8 rounded-full bg-[#f1f5f9] flex items-center justify-center">
            <CreditCard size={size} className="text-[#9ba3af]" />
        </div>
    )
}

// ── Revision reason picker ────────────────────────────────────────────────────

function RevisionReasonPicker({
    selected,
    onChange,
}: {
    selected: string
    onChange: (r: string) => void
}) {
    return (
        <div className="flex flex-col gap-2">
            {REVISION_REASONS.map((r) => (
                <label
                    key={r}
                    className={cn(
                        'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all',
                        selected === r
                            ? 'border-[#d97706] bg-[#fffbeb]'
                            : 'border-[#e2e8f0] hover:border-[#fde68a]'
                    )}>
                    <div
                        className={cn(
                            'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0',
                            selected === r ? 'border-[#d97706] bg-[#d97706]' : 'border-[#c8cbd9]'
                        )}>
                        {selected === r && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                    <span className="text-[13px] text-[#374151]">{r}</span>
                    <input
                        type="radio"
                        name="rev-reason"
                        className="hidden"
                        value={r}
                        checked={selected === r}
                        onChange={() => onChange(r)}
                    />
                </label>
            ))}
        </div>
    )
}

// ── ID Preview Modal ──────────────────────────────────────────────────────────

function IDPreviewModal({
    subject,
    schoolName,
    side,
    reviewStatus,
    onRevise,
    onClose,
}: {
    subject: ProofSubject
    schoolName: string
    side: CardSide
    reviewStatus: CardReviewStatus
    onRevise: (reason: string, note: string) => void
    onClose: () => void
}) {
    const [mode, setMode] = useState<'preview' | 'revise'>('preview')
    const [selectedReason, setSelectedReason] = useState('')
    const [note, setNote] = useState('')
    const [loading, setLoading] = useState(false)

    const handleSubmitRevision = async () => {
        if (!selectedReason) return
        setLoading(true)
        try {
            await api.post(`/students/${subject.id}/request-revision/`, {
                reason: selectedReason,
                note,
            })
            onRevise(selectedReason, note)
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'Failed to request revision')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
            <div
                className="absolute inset-0 bg-[rgba(15,23,42,0.4)] backdrop-blur-[2px]"
                onClick={onClose}
            />
            <div className="relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl border border-blue-200 bg-white shadow-xl sm:w-[480px] sm:rounded-2xl">

                {/* Modal header */}
                <div className="flex shrink-0 items-center justify-between border-b border-blue-100 px-5 py-4">
                    <div className="flex items-center gap-2">
                        {mode === 'revise' && (
                            <button
                                onClick={() => setMode('preview')}
                                className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-blue-50">
                                <ArrowLeft size={14} className="text-[var(--text)]" />
                            </button>
                        )}
                        <div className="flex size-8 items-center justify-center rounded-lg bg-blue-100">
                            <CreditCard size={15} className="text-blue-700" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-[var(--text-h)]">
                                {mode === 'preview' ? 'ID Preview' : 'Request Revision'}
                            </h2>
                            <p className="text-xs text-[var(--text)]">{subject.student_id}</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-blue-50">
                        <X size={16} className="text-[var(--text)]" />
                    </button>
                </div>

                <div className="overflow-y-auto flex-1">
                    {mode === 'preview' ? (
                        <div className="flex flex-col gap-5 px-5 py-5">
                            <div className="mx-auto w-full max-w-[250px]"><ProofIDCard subject={subject} schoolName={schoolName} side={side} /></div>

                            {/* Status banner */}
                            {reviewStatus !== 'pending' && (
                                <div className={cn(
                                    'flex items-center gap-2 px-3.5 py-2.5 rounded-lg border text-[13px] font-medium',
                                    reviewStatus === 'approved'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : reviewStatus === 'checked' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-red-200 bg-red-50 text-red-800'
                                )}>
                                    {reviewStatus === 'approved' ? <><CheckCircle2 size={15} /> Approved</> : reviewStatus === 'checked' ? <><CheckCircle2 size={15} /> Reviewed by operator</> : <><AlertTriangle size={15} /> Revision requested</>}
                                </div>
                            )}

                            {/* Action buttons */}
                            <div className="flex gap-2.5">
                                <button
                                    onClick={() => setMode('revise')}
                                    disabled={loading}
                                    className={cn(
                                        'flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-[14px] font-semibold border transition-all',
                                        reviewStatus === 'revision'
                                            ? 'cursor-default border-red-200 bg-red-50 text-red-800'
                                            : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50'
                                    )}>
                                    <RotateCcw size={16} />
                                    {reviewStatus === 'revision' ? 'Revision requested' : 'Request Revision'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        /* Revision form */
                        <div className="px-5 py-5 flex flex-col gap-4">
                            <div className="bg-[#fff8ed] border border-[#fde68a] rounded-xl px-4 py-3 flex items-start gap-2.5">
                                <AlertTriangle size={14} className="text-[#d97706] mt-0.5 shrink-0" />
                                <p className="text-[13px] text-[#92400e] leading-5">
                                    Select a reason for revision. The operator will be notified.
                                </p>
                            </div>

                            <RevisionReasonPicker
                                selected={selectedReason}
                                onChange={setSelectedReason}
                            />

                            <textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="Additional notes (optional)..."
                                rows={3}
                                className="border border-[#e2e8f0] rounded-xl px-3 py-2.5 text-[13px] text-[#374151] placeholder-[#c8cbd9] focus:outline-none focus:ring-2 focus:ring-[#fde68a] focus:border-[#d97706] transition-colors resize-none"
                            />

                            <div className="flex gap-2.5 pb-1">
                                <button
                                    onClick={() => setMode('preview')}
                                    className="px-4 py-3 rounded-xl border border-[#e2e8f0] text-[13px] text-[#64748b] hover:bg-[#f8fafc] transition-colors">
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSubmitRevision}
                                    disabled={!selectedReason || loading}
                                    className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-[#dc2626] text-white text-[13px] font-semibold hover:bg-[#b91c1c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                                    <RotateCcw size={15} />
                                    {loading ? 'Submitting…' : 'Submit Revision'}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

// ── Order list card ───────────────────────────────────────────────────────────

function ProofingOrderCard({
    order,
    onOpen,
}: {
    order: CoordinatorOrder
    onOpen: (o: CoordinatorOrder) => void
}) {
    return (
        <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
            <div className="flex flex-wrap items-center gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-blue-100">
                    <CreditCard size={21} className="text-blue-700" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="truncate text-sm font-bold text-[var(--text-h)]">{order.school_name}</div>
                    <div className="text-xs text-[var(--text)]">
                        {order.batch_name} · {order.student_count} subjects
                    </div>
                </div>
                <button
                    onClick={() => onOpen(order)}
                    className="shrink-0 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800">
                    Review proofs
                </button>
            </div>
        </div>
    )
}

// ── Mobile subject card (proofing list) ───────────────────────────────────────

function ProofMobileCard({
    subject,
    schoolName,
    status,
    side,
    onClick,
}: {
    subject: ProofSubject
    schoolName: string
    status: CardReviewStatus
    side: CardSide
    onClick: () => void
}) {
    return (
        <button type="button"
            onClick={onClick}
            className={cn(
                'flex w-full items-center gap-3 rounded-xl border-2 bg-white p-3 text-left shadow-sm transition-all active:scale-[0.99]',
                status === 'approved' ? 'border-emerald-500' : status === 'checked' ? 'border-blue-500' :
                    status === 'revision' ? 'border-red-500' : 'border-blue-200'
            )}>
            <div className="w-14 shrink-0"><ProofIDCard subject={subject} schoolName={schoolName} side={side} /></div>
            <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[var(--text-h)]">{subject.full_name}</div>
                <div className="truncate text-xs text-[var(--text)]">{subject.grade_level}{subject.section ? ` · ${subject.section}` : ''} · {subject.student_id}</div>
                <StatusBadge status={status} size={12} />
            </div>
        </button>
    )
}

// ── Desktop grid card (proofing grid) ─────────────────────────────────────────

function ProofGridCard({
    subject,
    schoolName,
    status,
    side,
    revisionNote,
    onClick,
}: {
    subject: ProofSubject
    schoolName: string
    status: CardReviewStatus
    side: CardSide
    revisionNote?: string
    onClick: () => void
}) {
    const borderClass =
        status === 'approved' ? 'border-emerald-500' : status === 'checked' ? 'border-blue-500' :
            status === 'revision' ? 'border-red-500' :
                'border-blue-200 hover:border-blue-400'

    const statusClasses = status === 'approved'
        ? 'bg-emerald-100 text-emerald-800'
        : status === 'checked'
            ? 'bg-blue-100 text-blue-800'
        : status === 'revision'
            ? 'bg-red-100 text-red-800'
            : 'bg-gray-100 text-gray-700'
    const statusLabel = status === 'approved' ? 'Approved' : status === 'checked' ? 'Reviewed by operator' : status === 'revision' ? 'Revision requested' : 'Awaiting review'

    return (
        <div
            onClick={onClick}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick() } }}
            role="button"
            tabIndex={0}
            aria-label={`Open ${subject.full_name} card`}
            className={cn(
                'flex cursor-pointer flex-col gap-2 rounded-xl border-2 bg-white p-3 shadow-sm transition-all hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600',
                borderClass
            )}>
            <div className="mx-auto w-full max-w-[150px]"><ProofIDCard subject={subject} schoolName={schoolName} side={side} /></div>
            <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--text-h)]">{subject.full_name}</div>
                <div className="truncate text-xs text-[var(--text)]">{subject.student_id} · {subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}</div>
            </div>
            <span className={cn('self-start rounded-full px-2.5 py-1 text-[11px] font-semibold', statusClasses)}>{statusLabel}</span>
            {status === 'revision' && revisionNote && <p className="line-clamp-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">{revisionNote}</p>}
        </div>
    )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoordinatorProofingPage() {
    const { activeOrderId, setActiveOrderId } = useCoordinatorOrders()
    const [proofingOrders, setProofingOrders] = useState<CoordinatorOrder[]>([])
    const [selectedOrder, setSelectedOrder] = useState<CoordinatorOrder | null>(null)
    const [subjects, setSubjects] = useState<ProofSubject[]>([])
    const [cardStatuses, setCardStatuses] = useState<Record<number, CardReviewStatus>>({})
    const [previewSubject, setPreviewSubject] = useState<ProofSubject | null>(null)
    const [cardSide, setCardSide] = useState<CardSide>('front')
    const [statusFilter, setStatusFilter] = useState<'all' | CardReviewStatus>('all')
    const [search, setSearch] = useState('')
    const [groupFilter, setGroupFilter] = useState('all')
    const [cardsPage, setCardsPage] = useState(1)
    const [revisionNotes, setRevisionNotes] = useState<Record<number, string>>({})
    const [loadingOrders, setLoadingOrders] = useState(true)
    const [loadingSubjects, setLoadingSubjects] = useState(false)
    const cardsPageSize = 8

    // Fetch orders in PROOFING status
    useEffect(() => {
        setLoadingOrders(true)
        api.get('/coordinator/proofing-orders/')
            .then((res) => setProofingOrders(res.data))
            .catch(() => toast.error('Failed to load proofing orders'))
            .finally(() => setLoadingOrders(false))
    }, [])

    const openOrder = useCallback(async (order: CoordinatorOrder) => {
        setSelectedOrder(order)
        setActiveOrderId(order.id)
        setLoadingSubjects(true)
        try {
            const res = await api.get(`/orders/${order.id}/students/`)
            const data: ProofSubject[] = res.data
            setSubjects(data)
            const init: Record<number, CardReviewStatus> = {}
            data.forEach((s) => {
                if (s.review_status === 'revision_requested' || s.client_revision_active) init[s.id] = 'revision'
                else if (s.is_approved || s.review_status === 'approved') init[s.id] = 'approved'
                else if (s.review_status === 'reviewed') init[s.id] = 'checked'
                else init[s.id] = 'pending'
            })
            setCardStatuses(init)
            setCardsPage(1)
        } catch {
            toast.error('Failed to load subjects')
        } finally {
            setLoadingSubjects(false)
        }
    }, [setActiveOrderId])

    useEffect(() => {
        if (!selectedOrder || selectedOrder.id === activeOrderId) return
        const nextOrder = proofingOrders.find((order) => order.id === activeOrderId)
        if (nextOrder) {
            void openOrder(nextOrder)
        } else {
            setSelectedOrder(null)
            setSubjects([])
            setCardStatuses({})
        }
    }, [activeOrderId, openOrder, proofingOrders, selectedOrder])

    const handleRevise = (subjectId: number, reason: string, note: string) => {
        setCardStatuses((prev) => ({ ...prev, [subjectId]: 'revision' }))
        setRevisionNotes((prev) => ({ ...prev, [subjectId]: [reason, note].filter(Boolean).join(': ') }))
        setPreviewSubject(null)
    }

    const approvedCount = Object.values(cardStatuses).filter((s) => s === 'approved').length
    const checkedCount = Object.values(cardStatuses).filter((s) => s === 'checked').length
    const revisionCount = Object.values(cardStatuses).filter((s) => s === 'revision').length
    const pendingCount = Object.values(cardStatuses).filter((s) => s === 'pending').length
    const groups = Array.from(new Set(subjects.map((subject) => subject.grade_level).filter(Boolean))).sort((a, b) => a.localeCompare(b))
    const filteredSubjects = subjects.filter((subject) => {
        const query = search.trim().toLowerCase()
        const matchesSearch = !query || `${subject.full_name} ${subject.student_id} ${subject.grade_level} ${subject.section ?? ''}`.toLowerCase().includes(query)
        const matchesGroup = groupFilter === 'all' || subject.grade_level === groupFilter
        const status = cardStatuses[subject.id] ?? 'pending'
        return matchesSearch && matchesGroup && (statusFilter === 'all' || status === statusFilter)
    })
    const pagesCount = Math.max(1, Math.ceil(filteredSubjects.length / cardsPageSize))
    const pageSubjects = filteredSubjects.slice((cardsPage - 1) * cardsPageSize, cardsPage * cardsPageSize)
    const changeFilter = (filter: typeof statusFilter) => { setStatusFilter(filter); setCardsPage(1) }

    // ── Order list view ────────────────────────────────────────────────────────

    if (!selectedOrder) {
        return (
            <div className="flex flex-col gap-0">
                {/* Header */}
                <div className="border-b border-blue-100 bg-white px-5 py-5 sm:px-7">
                    <div className="flex items-center gap-3">
                        <h1 className="text-xl font-bold tracking-tight text-[var(--text-h)]">
                            Proofing
                        </h1>
                        {proofingOrders.length > 0 && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                {proofingOrders.length} pending
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex flex-col gap-3 bg-blue-50 px-5 py-5 pb-[100px] md:pb-6 sm:px-7">
                    {loadingOrders ? (
                        <div className="flex items-center justify-center py-16">
                            <div className="size-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
                        </div>
                    ) : proofingOrders.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-blue-200 bg-white py-16 shadow-sm">
                            <CheckCircle2 size={28} className="text-blue-300" />
                            <p className="text-sm font-semibold text-[var(--text-h)]">No orders pending review</p>
                            <p className="max-w-[220px] text-center text-xs text-[var(--text)]">
                                Orders will appear here once ID cards are ready for proofing.
                            </p>
                        </div>
                    ) : (
                        proofingOrders.map((order) => (
                            <ProofingOrderCard key={order.id} order={order} onOpen={openOrder} />
                        ))
                    )}
                </div>
            </div>
        )
    }

    // ── Card grid / review view ────────────────────────────────────────────────

    return (
        <div className="flex flex-col gap-0">
            {previewSubject && (
                <IDPreviewModal
                    subject={previewSubject}
                    schoolName={selectedOrder.school_name}
                    side={cardSide}
                    reviewStatus={cardStatuses[previewSubject.id] ?? 'pending'}
                    onRevise={(reason, note) => handleRevise(previewSubject.id, reason, note)}
                    onClose={() => setPreviewSubject(null)}
                />
            )}

            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-blue-100 bg-white px-5 py-4 sm:px-7">
                <div className="flex min-w-0 items-center gap-3">
                    <button
                        aria-label="Back to proofing orders"
                        onClick={() => { setSelectedOrder(null); setSubjects([]); setCardStatuses({}); setActiveOrderId(selectedOrder.id) }}
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-blue-200 text-[var(--text)] hover:bg-blue-50">
                        <ArrowLeft size={16} />
                    </button>
                    <div className="min-w-0">
                        <h1 className="truncate text-lg font-bold text-[var(--text-h)]">Proofs for #{selectedOrder.id} · {selectedOrder.school_name}</h1>
                        <p className="truncate text-xs text-[var(--text)]">{selectedOrder.batch_name} · {subjects.length} subjects</p>
                    </div>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800">Waiting for Admin approval</span>
            </div>

            <div className="flex flex-col gap-3 bg-blue-50 px-5 py-4 sm:px-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-sm font-semibold text-[var(--text-h)]">Review ID proofs</h2>
                        <p className="text-xs text-[var(--text)]">Check each card and request a revision if something needs correction.</p>
                    </div>
                    <div className="flex rounded-lg border border-blue-200 bg-white p-1 text-xs">
                        {(['front', 'back'] as CardSide[]).map((side) => (
                            <button key={side} type="button" onClick={() => setCardSide(side)} className={cn('rounded-md px-3 py-1.5 capitalize', cardSide === side ? 'bg-blue-700 font-semibold text-white' : 'text-[var(--text)] hover:bg-blue-50')}>{side}</button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white p-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="mr-1 font-semibold text-[var(--text-h)]">{subjects.length} cards</span>
                        {([
                            ['all', 'All', subjects.length],
                            ['pending', 'Awaiting review', pendingCount],
                            ['revision', 'Revision requested', revisionCount],
                            ['checked', 'Reviewed', checkedCount],
                            ['approved', 'Approved', approvedCount],
                        ] as const).map(([filter, label, count]) => (
                            <button key={filter} type="button" onClick={() => changeFilter(filter)} className={cn('rounded-full border px-3 py-1.5 font-medium transition-colors', statusFilter === filter ? 'border-blue-700 bg-blue-700 text-white' : 'border-blue-200 bg-white text-[var(--text)] hover:bg-blue-50')}>
                                {label} <span className="ml-1 opacity-75">{count}</span>
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <select aria-label="Filter by grade" value={groupFilter} onChange={(event) => { setGroupFilter(event.target.value); setCardsPage(1) }} className="h-9 rounded-lg border border-blue-200 bg-white px-3 text-xs text-[var(--text-h)] outline-none focus:border-blue-500">
                            <option value="all">All groups</option>
                            {groups.map((group) => <option key={group} value={group}>{group}</option>)}
                        </select>
                        <label className="flex h-9 items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 text-[var(--text)] focus-within:border-blue-500">
                            <Search size={14} />
                            <input value={search} onChange={(event) => { setSearch(event.target.value); setCardsPage(1) }} placeholder="Search name or ID" className="w-40 bg-transparent text-xs text-[var(--text-h)] outline-none placeholder:text-[var(--text)]" />
                        </label>
                    </div>
                </div>
            </div>

            {loadingSubjects ? (
                <div className="flex items-center justify-center py-16">
                    <div className="size-8 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
                </div>
            ) : (
                <>
                    {/* Mobile list */}
                    <div className="flex flex-col gap-3 bg-blue-50 px-5 py-4 pb-[100px] md:hidden">
                        {pageSubjects.map((s) => (
                            <ProofMobileCard
                                key={s.id}
                                subject={s}
                                schoolName={selectedOrder.school_name}
                                status={cardStatuses[s.id] ?? 'pending'}
                                side={cardSide}
                                onClick={() => setPreviewSubject(s)}
                            />
                        ))}
                        {filteredSubjects.length === 0 && (
                            <div className="flex flex-col items-center gap-2 rounded-xl border border-blue-200 bg-white py-16">
                                <CreditCard size={24} className="text-blue-300" />
                                <p className="text-sm text-[var(--text)]">No proofs match these filters.</p>
                            </div>
                        )}
                    </div>

                    {/* Desktop grid */}
                    <div className="hidden bg-blue-50 px-5 py-4 md:block sm:px-7">
                        {filteredSubjects.length > 0 ? <div className="grid grid-cols-4 gap-4 xl:grid-cols-5 2xl:grid-cols-6">
                            {pageSubjects.map((s) => (
                                <ProofGridCard
                                    key={s.id}
                                    subject={s}
                                    schoolName={selectedOrder.school_name}
                                    status={cardStatuses[s.id] ?? 'pending'}
                                    side={cardSide}
                                    revisionNote={revisionNotes[s.id]}
                                    onClick={() => setPreviewSubject(s)}
                                />
                            ))}
                        </div> : (
                            <div className="flex flex-col items-center gap-2 rounded-xl border border-blue-200 bg-white py-16">
                                <CreditCard size={24} className="text-blue-300" />
                                <p className="text-sm text-[var(--text)]">No proofs match these filters.</p>
                            </div>
                        )}
                        <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs text-[var(--text)]">
                            <span>Showing {filteredSubjects.length ? (cardsPage - 1) * cardsPageSize + 1 : 0}–{Math.min(cardsPage * cardsPageSize, filteredSubjects.length)} of {filteredSubjects.length} cards</span>
                            <div className="flex items-center gap-2">
                                <button aria-label="Previous page" onClick={() => setCardsPage((page) => Math.max(1, page - 1))} disabled={cardsPage === 1} className="rounded border border-blue-200 p-1.5 disabled:opacity-40"><ChevronLeft size={14} /></button>
                                <span>Page {cardsPage} of {pagesCount}</span>
                                <button aria-label="Next page" onClick={() => setCardsPage((page) => Math.min(pagesCount, page + 1))} disabled={cardsPage === pagesCount} className="rounded border border-blue-200 p-1.5 disabled:opacity-40"><ChevronRight size={14} /></button>
                            </div>
                        </footer>
                    </div>
                </>
            )}
        </div>
    )
}
