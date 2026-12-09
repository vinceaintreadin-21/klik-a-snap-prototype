import { useState, useCallback, useRef, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isAxiosError } from 'axios'
import {
    ChevronRight, ChevronLeft, CreditCard, CheckCircle2,
    ArrowLeft, LayoutGrid, List, Search,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { STATUS_CFG } from '../../components/institutions/institutionTypes'
import type { CardReviewStatus } from '../../components/institutions/institutionTypes'
import IDPreviewModal from '../../components/institutions/IDPreviewModal'
import api from '../../utils/api'
import { useOrders } from '../../context/OrderContext'

interface ProofStudent {
    id: number
    name: string
    student_id: string
    department?: string
    role?: string
    is_approved: boolean
    processed_photo?: string | null
    processed_photo_back?: string | null
    processed_photo_back_url?: string | null
    photo_status: string
    fail_reason?: string
    client_revision_active?: boolean
}

export default function InstitutionProofingPage() {
    const { orders, updateStatus } = useOrders()
    const [searchParams, setSearchParams] = useSearchParams()

    // Proofing orders = those in PROOFING status
    const proofingOrders = orders.filter((o) => o.status === 'PROOFING' && Boolean(o.submitted_for_client_at))

    const [stage, setStage] = useState<'orders' | 'detail'>('orders')
    const [ordersView, setOrdersView] = useState<'list' | 'grid'>('list')
    const [ordersFilter, setOrdersFilter] = useState<'All' | 'Waiting for you' | 'Other'>('All')
    const [ordersSearch, setOrdersSearch] = useState('')
    const [ordersPage, setOrdersPage] = useState(1)
    const [cardsView, setCardsView] = useState<'grid' | 'list'>('grid')
    const [cardsFilter, setCardsFilter] = useState<'All' | 'Not checked' | 'Revision requested' | 'Checked'>('All')
    const [cardsSearch, setCardsSearch] = useState('')
    const [cardsPage, setCardsPage] = useState(1)
    const [cardSide, setCardSide] = useState<'front' | 'back'>('front')
    const [selectedOrder, setSelectedOrder] = useState<any | null>(null)
    const [students, setStudents] = useState<ProofStudent[]>([])
    const [loadingStudents, setLoadingStudents] = useState(false)
    const [previewStudent, setPreviewStudent] = useState<ProofStudent | null>(null)
    const [cardStatuses, setCardStatuses] = useState<Record<number, CardReviewStatus>>({})
    const [batchApproved, setBatchApproved] = useState(false)
    const [approvingBatch, setApprovingBatch] = useState(false)
    const [approvingPage, setApprovingPage] = useState(false)
    const [layoutConfirmed, setLayoutConfirmed] = useState(false)
    const [approvalNotes, setApprovalNotes] = useState('')
    const [requiresBack, setRequiresBack] = useState(false)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [batchError, setBatchError] = useState<string | null>(null)
    const rosterRequest = useRef(0)

    const visibleOrders = orders.filter((order) => {
        const waiting = order.status === 'PROOFING' && Boolean(order.submitted_for_client_at)
        const tabMatches = ordersFilter === 'All' || (ordersFilter === 'Waiting for you' ? waiting : !waiting)
        const query = ordersSearch.trim().toLowerCase()
        const searchMatches = !query || String(order.id).includes(query) ||
            `${order.batch_name ?? ''} ${order.school_name ?? ''}`.toLowerCase().includes(query)
        return tabMatches && searchMatches
    })
    const ordersPageSize = 8
    const ordersPageCount = Math.max(1, Math.ceil(visibleOrders.length / ordersPageSize))
    const pagedOrders = visibleOrders.slice((ordersPage - 1) * ordersPageSize, ordersPage * ordersPageSize)
    const filteredStudents = students.filter((student) => {
        const status = cardStatuses[student.id] ?? 'pending'
        const filterMatches = cardsFilter === 'All' ||
            (cardsFilter === 'Not checked' && status === 'pending') ||
            (cardsFilter === 'Revision requested' && status === 'revision') ||
            (cardsFilter === 'Checked' && status === 'approved')
        const query = cardsSearch.trim().toLowerCase()
        const searchMatches = !query || `${student.name} ${student.student_id}`.toLowerCase().includes(query)
        return filterMatches && searchMatches
    })
    const cardsPageSize = 20
    const cardsPageCount = Math.max(1, Math.ceil(filteredStudents.length / cardsPageSize))
    const pageStudents = filteredStudents.slice((cardsPage - 1) * cardsPageSize, cardsPage * cardsPageSize)

    useEffect(() => {
        setOrdersPage((current) => Math.min(current, ordersPageCount))
    }, [ordersPageCount])

    useEffect(() => {
        setCardsPage((current) => Math.min(current, cardsPageCount))
    }, [cardsPageCount])

    const fetchStudents = useCallback(async (orderId: number) => {
        const request = ++rosterRequest.current
        setLoadingStudents(true)
        setLoadError(null)
        try {
            const [subjects, layout] = await Promise.all([
                api.get<(Omit<ProofStudent, 'name'> & { full_name: string; processed_photo_url?: string | null })[]>(`/orders/${orderId}/students/`),
                api.get<{ BACK?: unknown }>(`/orders/${orderId}/layout/`).catch((error: unknown) => {
                    if (isAxiosError(error) && error.response?.status === 404) return null
                    throw error
                }),
            ])
            if (request !== rosterRequest.current) return

            const data = subjects.data.filter((row) => !('processing_attempt_id' in row)).map((row) => ({
                ...row,
                name: row.full_name,
                processed_photo: row.processed_photo_url ?? row.processed_photo,
                processed_photo_back: row.processed_photo_back_url ?? row.processed_photo_back,
            }))
            setStudents(data)
            setRequiresBack(Boolean(layout?.data.BACK))
            setCardStatuses(Object.fromEntries(data.map((student) => [
                student.id,
                student.client_revision_active ? 'revision'
                    : student.photo_status === 'PROCESSED' && student.is_approved ? 'approved'
                        : 'pending',
            ])))
        } catch {
            if (request === rosterRequest.current) setLoadError('Could not load cards and layout. Try refreshing.')
        } finally {
            if (request === rosterRequest.current) setLoadingStudents(false)
        }
    }, [])

    const openOrder = useCallback((order: any) => {
        setSelectedOrder(order)
        setStage('detail')
        setBatchApproved(false)
        setBatchError(null)
        setLayoutConfirmed(false)
        setApprovalNotes('')
        setStudents([])
        setCardStatuses({})
        setCardsFilter('All')
        setCardsSearch('')
        setCardsPage(1)
        setCardSide('front')
        void fetchStudents(order.id)
    }, [fetchStudents])

    useEffect(() => {
        const requestedOrderId = Number(searchParams.get('order'))
        if (stage !== 'orders' || !requestedOrderId) return
        const order = proofingOrders.find((candidate) => candidate.id === requestedOrderId)
        if (!order) return
        openOrder(order)
        setSearchParams({}, { replace: true })
    }, [openOrder, proofingOrders, searchParams, setSearchParams, stage])

    const handleApprove = (studentId: number) => {
        setCardStatuses((prev) => ({ ...prev, [studentId]: 'approved' }))
        setStudents((prev) => prev.map((student) => student.id === studentId ? { ...student, is_approved: true } : student))
        setPreviewStudent(null)
    }

    const handleRevise = (studentId: number, reason: string, note: string) => {
        setCardStatuses((prev) => ({ ...prev, [studentId]: 'revision' }))
        setStudents((prev) => prev.map((student) => student.id === studentId
            ? { ...student, is_approved: false, photo_status: 'MANUAL_REVIEW', client_revision_active: true, fail_reason: [reason, note].filter(Boolean).join(': ') }
            : student))
        setPreviewStudent(null)
    }

    const hasRequiredRenders = (student: ProofStudent) =>
        Boolean(student.processed_photo?.trim() &&
            (!requiresBack || student.processed_photo_back?.trim()))

    const approvedCount = Object.values(cardStatuses).filter((s) => s === 'approved').length
    const revisionCount = Object.values(cardStatuses).filter((s) => s === 'revision').length
    const pendingCount = Object.values(cardStatuses).filter((s) => s === 'pending').length

    const blockedCount = students.filter((student) =>
        student.photo_status !== 'PROCESSED' || !hasRequiredRenders(student)
    ).length
    const canApproveBatch = selectedOrder?.status === 'PROOFING' && students.length > 0 &&
        blockedCount === 0 && pendingCount === 0 && revisionCount === 0 &&
        layoutConfirmed && !loadingStudents && !loadError && !batchApproved && !approvingBatch

    const handleApproveBatch = async () => {
        if (!selectedOrder || !canApproveBatch) return
        setApprovingBatch(true)
        setBatchError(null)
        try {
            await api.post(`/orders/${selectedOrder.id}/approve/`, {
                notes: [
                    'Client confirmed the card layout and school details.',
                    approvalNotes.trim(),
                ].filter(Boolean).join('\n'),
            })
            setBatchApproved(true)
            setSelectedOrder({ ...selectedOrder, status: 'APPROVED' })
            setCardStatuses(Object.fromEntries(students.map((student) => [student.id, 'approved'])))
            updateStatus(selectedOrder.id, 'APPROVED')
        } catch (error) {
            const data = isAxiosError(error) ? error.response?.data : undefined
            if (data?.error === 'Batch is incomplete') {
                setBatchError(data.total === 0
                    ? 'The batch has no subjects to approve.'
                    : `Batch is incomplete. Unresolved subjects: ${data.unresolved}. Missing required renders: ${data.missing_rendered_output}.`)
                await fetchStudents(selectedOrder.id)
            } else {
                setBatchError(data?.error || 'Failed to approve batch.')
            }
        } finally {
            setApprovingBatch(false)
        }
    }

    const handleApproveVisibleCards = async () => {
        if (approvingPage) return
        const eligible = pageStudents.filter((student) =>
            (cardStatuses[student.id] ?? 'pending') === 'pending' &&
            student.photo_status === 'PROCESSED' && hasRequiredRenders(student)
        )
        if (!eligible.length) return
        setApprovingPage(true)
        setBatchError(null)
        const results = await Promise.allSettled(eligible.map((student) => api.post(`/students/${student.id}/approve/`)))
        const approvedIds = eligible.filter((_, index) => results[index].status === 'fulfilled').map((student) => student.id)
        if (approvedIds.length) {
            setCardStatuses((previous) => ({ ...previous, ...Object.fromEntries(approvedIds.map((id) => [id, 'approved' as const])) }))
            setStudents((previous) => previous.map((student) => approvedIds.includes(student.id) ? { ...student, is_approved: true } : student))
        }
        if (approvedIds.length !== eligible.length) setBatchError('Some cards could not be marked correct. Refresh the cards and try again.')
        setApprovingPage(false)
    }

    const getInitials = (name: string) => name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
    const getHue = (id: number) => (id * 47) % 360

    // ── Orders list ──────────────────────────────────────────────────────────────

    if (stage === 'orders') {
        return (
            <main className="flex min-h-full flex-col gap-4 bg-[#f5f3ff] p-4 sm:p-6">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-[15px] font-bold text-[#27243a]">Proofing &amp; Approvals</h2>
                        <p className="mt-1 text-[10px] text-[#777286]">{orders.length} orders · {proofingOrders.length} waiting for your approval</p>
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[10px] text-[#696578]">
                        <span className="size-2 rounded-full bg-[#9637e8]" /> {proofingOrders.length} waiting for you
                    </div>
                </header>

                <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7daf4] bg-white p-3">
                    <div className="flex flex-wrap gap-1.5">
                        {(['All', 'Waiting for you', 'Other'] as const).map((filter) => {
                            const count = filter === 'All' ? orders.length : filter === 'Waiting for you' ? proofingOrders.length : orders.length - proofingOrders.length
                            return <button key={filter} onClick={() => { setOrdersFilter(filter); setOrdersPage(1) }} className={cn('rounded-full px-3 py-1.5 text-[10px] font-semibold', ordersFilter === filter ? 'bg-[#9637e8] text-white' : 'border border-[#e9dff3] text-[#565166] hover:bg-[#faf6ff]')}>
                                {filter} <span className="ml-1 opacity-80">{count}</span>
                            </button>
                        })}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none">
                        <label className="relative w-full sm:w-[230px]">
                            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9690a5]" />
                            <input value={ordersSearch} onChange={(event) => { setOrdersSearch(event.target.value); setOrdersPage(1) }} placeholder="Search order ID or batch" className="w-full rounded-md border border-[#e6dcef] bg-white py-2 pl-9 pr-3 text-[10px] text-[#3e3a4d] outline-none placeholder:text-[#aaa5b5] focus:border-[#9637e8]" />
                        </label>
                        <div className="flex rounded-md border border-[#e6dcef] bg-[#faf7fd] p-0.5">
                            <button type="button" aria-label="List view" aria-pressed={ordersView === 'list'} onClick={() => setOrdersView('list')} className={cn('rounded p-1.5', ordersView === 'list' ? 'bg-white text-[#8735d0] shadow-sm' : 'text-[#9690a5]')}><List size={14} /></button>
                            <button type="button" aria-label="Grid view" aria-pressed={ordersView === 'grid'} onClick={() => setOrdersView('grid')} className={cn('rounded p-1.5', ordersView === 'grid' ? 'bg-white text-[#8735d0] shadow-sm' : 'text-[#9690a5]')}><LayoutGrid size={14} /></button>
                        </div>
                    </div>
                </section>

                {pagedOrders.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-[#e7daf4] bg-white py-16 text-center">
                        <CheckCircle2 size={28} className="text-[#c8b6d9]" />
                        <p className="text-[12px] font-semibold text-[#696578]">{orders.length ? 'No orders match these filters' : 'No orders to show'}</p>
                        <p className="text-[10px] text-[#9993a7]">Orders will appear here when they are available.</p>
                    </div>
                ) : ordersView === 'list' ? (
                    <section className="overflow-hidden rounded-xl border border-[#e7daf4] bg-white">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[760px] text-left text-[10px]">
                                <thead className="bg-[#efe7f9] text-[9px] uppercase tracking-wide text-[#684a86]"><tr>{['Order', 'Batch', 'Status', 'Cards', 'Date', 'Action'].map((heading) => <th key={heading} className="px-3 py-2.5">{heading}</th>)}</tr></thead>
                                <tbody>{pagedOrders.map((item) => {
                                    const itemConfig = STATUS_CFG[item.status] ?? STATUS_CFG.PROCESSING
                                    const waiting = item.status === 'PROOFING' && Boolean(item.submitted_for_client_at)
                                    return <tr key={item.id} className="border-t border-[#f0eaf5] hover:bg-[#fdfbff]">
                                        <td className="whitespace-nowrap px-3 py-3 font-bold text-[#8735d0]">#{item.id}</td>
                                        <td className="max-w-[260px] px-3 py-3"><p className="truncate font-semibold text-[#302d40]">{item.batch_name}</p><p className="mt-0.5 truncate text-[9px] text-[#827e90]">{item.school_name}</p></td>
                                        <td className="px-3 py-3"><span className="whitespace-nowrap rounded-full px-2 py-1 text-[8px] font-semibold" style={{ background: waiting ? '#f3e8ff' : itemConfig.bg, color: waiting ? '#7834b5' : itemConfig.text }}>{waiting ? 'Waiting for your approval' : item.status === 'PROOFING' ? 'Operator review' : item.status}</span></td>
                                        <td className="whitespace-nowrap px-3 py-3 text-[#696578]">{Number(item.student_count ?? 0).toLocaleString()} {waiting ? 'ID cards' : 'subjects'}</td>
                                        <td className="whitespace-nowrap px-3 py-3 text-[#827e90]">{new Date(item.created_at).toLocaleDateString()}</td>
                                        <td className="px-3 py-3">{waiting ? <button onClick={() => openOrder(item)} className="rounded-md bg-[#9637e8] px-3 py-1.5 text-[9px] font-semibold text-white hover:bg-[#8025ce]">Review IDs <ChevronRight className="ml-1 inline" size={11} /></button> : <span className="text-[9px] text-[#9993a7]">Not ready for proofing</span>}</td>
                                    </tr>
                                })}</tbody>
                            </table>
                        </div>
                    </section>
                ) : (
                    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {pagedOrders.map((item) => {
                            const itemConfig = STATUS_CFG[item.status] ?? STATUS_CFG.PROCESSING
                            const waiting = item.status === 'PROOFING' && Boolean(item.submitted_for_client_at)
                            return <article key={item.id} className={cn('flex min-h-[170px] flex-col rounded-xl border bg-white p-4 shadow-sm', waiting ? 'border-[#d8b4fe]' : 'border-[#e7daf4]')}>
                                <div className="flex items-start justify-between gap-2"><span className="rounded bg-[#f4eaff] px-2 py-1 text-[9px] font-bold text-[#7834b5]">#{item.id}</span><span className="rounded-full px-2 py-1 text-[8px] font-semibold" style={{ background: waiting ? '#f3e8ff' : itemConfig.bg, color: waiting ? '#7834b5' : itemConfig.text }}>{waiting ? 'Waiting for your approval' : item.status === 'PROOFING' ? 'Operator review' : item.status}</span></div>
                                <h3 className="mt-3 truncate text-[12px] font-semibold text-[#302d40]">{item.batch_name}</h3><p className="mt-1 truncate text-[9px] text-[#827e90]">{item.school_name}</p>
                                <div className="mt-3 flex items-center justify-between text-[9px] text-[#777286]"><span>{Number(item.student_count ?? 0).toLocaleString()} {waiting ? 'ID cards' : 'subjects'}</span><span>{new Date(item.created_at).toLocaleDateString()}</span></div>
                                <div className="mt-auto pt-3">{waiting ? <button onClick={() => openOrder(item)} className="w-full rounded-md bg-[#9637e8] px-3 py-2 text-[9px] font-semibold text-white hover:bg-[#8025ce]">Review IDs <ChevronRight className="ml-1 inline" size={11} /></button> : <div className="rounded-md bg-[#faf7fd] px-3 py-2 text-center text-[9px] text-[#9690a5]">Not ready for proofing</div>}</div>
                            </article>
                        })}
                    </section>
                )}

                <footer className="flex items-center justify-between rounded-lg border border-[#e7daf4] bg-white px-3 py-2 text-[9px] text-[#777286]">
                    <span>Showing {visibleOrders.length ? (ordersPage - 1) * ordersPageSize + 1 : 0}–{Math.min(ordersPage * ordersPageSize, visibleOrders.length)} of {visibleOrders.length} orders</span>
                    <div className="flex items-center gap-2"><button aria-label="Previous order page" onClick={() => setOrdersPage((current) => Math.max(1, current - 1))} disabled={ordersPage === 1} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronLeft size={13} /></button><span>Page {ordersPage} of {ordersPageCount}</span><button aria-label="Next order page" onClick={() => setOrdersPage((current) => Math.min(ordersPageCount, current + 1))} disabled={ordersPage === ordersPageCount} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronRight size={13} /></button></div>
                </footer>
            </main>
        )
    }

    // ── Detail stage ─────────────────────────────────────────────────────────────

    const order = selectedOrder!
    const cfg = STATUS_CFG[order.status] ?? STATUS_CFG['PROCESSING']

    return (
        <div className="flex flex-col min-h-full">
            {previewStudent && (
                <IDPreviewModal
                    student={{
                        ...previewStudent,
                        processed_photo_back: previewStudent.processed_photo_back,
                        revisionReason: previewStudent.fail_reason,
                    }}
                    reviewStatus={cardStatuses[previewStudent.id] ?? 'pending'}
                    readOnly={order.status !== 'PROOFING' || !order.submitted_for_client_at}
                    canApprove={previewStudent.photo_status === 'PROCESSED' && hasRequiredRenders(previewStudent)}
                    onApprove={() => handleApprove(previewStudent.id)}
                    onRevise={handleRevise}
                    onClose={() => setPreviewStudent(null)}
                />
            )}

            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eadcf9] bg-white px-4 py-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                    <button onClick={() => setStage('orders')} disabled={approvingBatch} aria-label="Back to orders" className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[#eadcf9] text-[#777286] hover:bg-[#faf7fd] disabled:opacity-50"><ArrowLeft size={14} /></button>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><h1 className="truncate text-[13px] font-bold text-[#27243a]">#{order.id} · {order.batch_name}</h1><span className="rounded-full px-2 py-0.5 text-[8px] font-semibold" style={{ background: cfg.bg, color: cfg.text }}>{order.status}</span></div>
                        <p className="mt-0.5 truncate text-[9px] text-[#827e90]">{order.school_name} · {Number(order.student_count ?? students.length).toLocaleString()} ID cards{order.deadline ? ` · due ${new Date(order.deadline).toLocaleDateString()}` : ''}</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-3">
                    <div className="flex items-center gap-2 text-[9px] text-[#777286]"><span className="text-emerald-700">{approvedCount} checked</span><span>·</span><span className="text-red-700">{revisionCount} revisions</span><span>·</span><span>{pendingCount} not checked</span></div>
                    {students.length > 0 && <div className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-[#eee7f8] sm:block"><div className="h-full rounded-full bg-[#9637e8] transition-all" style={{ width: `${(approvedCount / students.length) * 100}%` }} /></div>}
                    <button onClick={handleApproveBatch} disabled={!canApproveBatch} className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-[9px] font-semibold', batchApproved ? 'border border-[#bbf7d0] bg-[#dcfce7] text-[#166534]' : canApproveBatch ? 'bg-[#9637e8] text-white hover:bg-[#8025ce]' : 'cursor-not-allowed bg-[#eee6f5] text-[#967cad]')}><CheckCircle2 size={12} />{batchApproved ? 'Approved' : approvingBatch ? 'Approving…' : 'Approve Order'}</button>
                </div>
            </header>

            {(loadError || batchError) && <p role="alert" className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[10px] text-red-700 sm:mx-6">{loadError || batchError}</p>}

            <main className="grid flex-1 gap-4 bg-[#f5f3ff] p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_280px]">
                <section className="flex min-w-0 flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7daf4] bg-white p-3">
                        <div className="flex flex-wrap gap-1.5">
                            {([
                                ['All', students.length], ['Not checked', pendingCount], ['Revision requested', revisionCount], ['Checked', approvedCount],
                            ] as const).map(([label, count]) => <button key={label} onClick={() => { setCardsFilter(label); setCardsPage(1) }} className={cn('rounded-full px-2.5 py-1.5 text-[9px] font-semibold', cardsFilter === label ? 'bg-[#9637e8] text-white' : 'border border-[#e9dff3] text-[#565166] hover:bg-[#faf6ff]')}>{label} <span className="ml-1 opacity-80">{count}</span></button>)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex rounded-md border border-[#e6dcef] p-0.5">
                                <button type="button" onClick={() => setCardSide('front')} aria-pressed={cardSide === 'front'} className={cn('rounded px-2 py-1 text-[9px] font-semibold', cardSide === 'front' ? 'bg-[#9637e8] text-white' : 'text-[#777286]')}>Front</button>
                                <button type="button" disabled={!requiresBack} onClick={() => setCardSide('back')} aria-pressed={cardSide === 'back'} className={cn('rounded px-2 py-1 text-[9px] font-semibold disabled:cursor-not-allowed disabled:opacity-40', cardSide === 'back' ? 'bg-[#9637e8] text-white' : 'text-[#777286]')}>Back</button>
                            </div>
                            <label className="relative w-full sm:w-[190px]"><Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9690a5]" /><input value={cardsSearch} onChange={(event) => { setCardsSearch(event.target.value); setCardsPage(1) }} placeholder="Search name or ID" className="w-full rounded-md border border-[#e6dcef] py-1.5 pl-8 pr-2 text-[9px] outline-none focus:border-[#9637e8]" /></label>
                            <div className="flex rounded-md border border-[#e6dcef] bg-[#faf7fd] p-0.5">
                                <button type="button" aria-label="Grid view" aria-pressed={cardsView === 'grid'} onClick={() => setCardsView('grid')} className={cn('rounded p-1.5', cardsView === 'grid' ? 'bg-white text-[#8735d0] shadow-sm' : 'text-[#9690a5]')}><LayoutGrid size={13} /></button>
                                <button type="button" aria-label="List view" aria-pressed={cardsView === 'list'} onClick={() => setCardsView('list')} className={cn('rounded p-1.5', cardsView === 'list' ? 'bg-white text-[#8735d0] shadow-sm' : 'text-[#9690a5]')}><List size={13} /></button>
                            </div>
                        </div>
                    </div>

                    {loadingStudents ? <div className="flex flex-1 items-center justify-center rounded-xl border border-[#e7daf4] bg-white py-16"><div className="size-7 animate-spin rounded-full border-2 border-[#9637e8] border-t-transparent" /></div>
                        : pageStudents.length === 0 ? <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-[#e7daf4] bg-white py-16"><CreditCard size={28} className="text-[#c8b6d9]" /><p className="text-[11px] text-[#777286]">{students.length ? 'No cards match this filter.' : 'No ID cards are available for this order.'}</p></div>
                            : cardsView === 'list' ? <div className="overflow-hidden rounded-xl border border-[#e7daf4] bg-white">
                                <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-left text-[10px]"><thead className="bg-[#efe7f9] text-[9px] uppercase tracking-wide text-[#684a86]"><tr>{['ID card', 'ID number', 'Status', 'Action'].map((heading) => <th key={heading} className="px-3 py-2.5">{heading}</th>)}</tr></thead><tbody>{pageStudents.map((student) => {
                                    const status = cardStatuses[student.id] ?? 'pending'
                                    const photo = cardSide === 'back' ? student.processed_photo_back : student.processed_photo
                                    return <tr key={student.id} className="border-t border-[#f0eaf5] hover:bg-[#fdfbff]"><td className="px-3 py-2"><button onClick={() => setPreviewStudent(student)} className="flex items-center gap-2 text-left"><span className="flex h-14 w-10 items-center justify-center overflow-hidden rounded border border-[#eadcf9] bg-[#faf7fd]">{photo ? <img src={photo} alt={`${student.name} ${cardSide} ID`} className="h-full w-full object-contain" /> : <CreditCard size={14} className="text-[#b6a2c6]" />}</span><span className="font-semibold text-[#302d40]">{student.name}</span></button></td><td className="px-3 py-2 font-mono text-[#777286]">{student.student_id}</td><td className="px-3 py-2"><span className={cn('rounded-full px-2 py-1 text-[8px] font-semibold', status === 'approved' ? 'bg-[#dcfce7] text-[#166534]' : status === 'revision' ? 'bg-[#ffdad6] text-[#b91c1c]' : 'bg-[#f1f5f9] text-[#64748b]')}>{status === 'approved' ? 'Checked' : status === 'revision' ? 'Revision requested' : 'Not checked'}</span></td><td className="px-3 py-2"><button onClick={() => setPreviewStudent(student)} className="rounded border border-[#dfc5f6] px-2.5 py-1 text-[9px] font-semibold text-[#7834b5]">Review</button></td></tr>
                                })}</tbody></table></div>
                            </div> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">{pageStudents.map((student) => {
                                const status = cardStatuses[student.id] ?? 'pending'
                                const hue = getHue(student.id)
                                const bgColor = `hsl(${hue}, 55%, 48%)`
                                const photo = cardSide === 'back' ? student.processed_photo_back : student.processed_photo
                                return <button type="button" key={student.id} onClick={() => { if (!approvingBatch) setPreviewStudent(student) }} className={cn('flex flex-col overflow-hidden rounded-lg border-2 bg-white p-1.5 text-left transition-shadow hover:shadow-md', status === 'approved' ? 'border-[#22c55e]' : status === 'revision' ? 'border-[#ef4444]' : 'border-[#d9d4e1]')}>
                                    <div className="relative aspect-[0.63/1] w-full overflow-hidden rounded bg-[#faf7fd]">{photo ? <img src={photo} alt={`${student.name} ${cardSide} ID`} className="h-full w-full object-contain" /> : <div className="flex h-full flex-col items-center justify-center gap-2 text-[#b6a2c6]"><div className="flex size-10 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: bgColor }}>{getInitials(student.name)}</div><span className="text-[8px]">ID preview unavailable</span></div>}<span className={cn('absolute left-1 top-1 rounded-full px-1.5 py-0.5 text-[7px] font-semibold', status === 'approved' ? 'bg-[#dcfce7] text-[#166534]' : status === 'revision' ? 'bg-[#ffdad6] text-[#b91c1c]' : 'bg-white/90 text-[#64748b]')}>{status === 'approved' ? '✓ Checked' : status === 'revision' ? '↻ Revision requested' : 'Not checked'}</span></div>
                                    <span className="mt-1.5 truncate text-[9px] font-semibold text-[#302d40]">{student.name}</span><span className="truncate text-[8px] text-[#777286]">{student.role ?? student.department ?? student.student_id}</span>{status === 'revision' && student.fail_reason && <span className="mt-1 line-clamp-2 rounded border border-red-100 bg-red-50 p-1 text-left text-[7px] leading-3 text-red-700">{student.fail_reason}</span>}
                                </button>
                            })}</div>}

                    <footer className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e7daf4] bg-white px-3 py-2 text-[9px] text-[#777286]">
                        <span>Showing {filteredStudents.length ? (cardsPage - 1) * cardsPageSize + 1 : 0}–{Math.min(cardsPage * cardsPageSize, filteredStudents.length)} of {filteredStudents.length} cards</span>
                        <div className="flex items-center gap-2"><button aria-label="Previous card page" onClick={() => setCardsPage((current) => Math.max(1, current - 1))} disabled={cardsPage === 1} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronLeft size={12} /></button><span>Page {cardsPage} of {cardsPageCount}</span><button aria-label="Next card page" onClick={() => setCardsPage((current) => Math.min(cardsPageCount, current + 1))} disabled={cardsPage === cardsPageCount} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronRight size={12} /></button></div>
                    </footer>
                    <button type="button" onClick={() => void handleApproveVisibleCards()} disabled={approvingPage || !pageStudents.some((student) => (cardStatuses[student.id] ?? 'pending') === 'pending' && student.photo_status === 'PROCESSED' && hasRequiredRenders(student))} className="self-start rounded-md border border-[#bbf7d0] bg-white px-3 py-2 text-[9px] font-semibold text-[#15803d] disabled:cursor-not-allowed disabled:opacity-50">{approvingPage ? 'Saving…' : `✓ Mark ready cards on this page correct`}</button>
                </section>

                <aside className="flex flex-col gap-3">
                    <section className="rounded-xl border border-[#d8b4fe] bg-white p-4 shadow-sm">
                        <h2 className="text-[12px] font-bold text-[#302d40]">Before you approve</h2>
                        <ul className="mt-3 space-y-3 text-[9px]">
                            {[
                                { label: 'All cards processed, front and back', done: blockedCount === 0, value: `${Math.max(0, students.length - blockedCount)} of ${students.length} ready` },
                                { label: 'Check every ID card', done: pendingCount === 0 && students.length > 0, value: `${approvedCount} of ${students.length} checked` },
                                { label: 'All revision requests fixed', done: revisionCount === 0, value: revisionCount ? `${revisionCount} still need review` : 'No open revision requests' },
                            ].map(({ label, done, value }) => <li key={label} className="flex items-start gap-2"><span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border text-[8px]', done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 text-transparent')}>{done ? '✓' : ' '}</span><span><strong className="block font-semibold text-[#393548]">{label}</strong><span className={cn(done ? 'text-emerald-700' : 'text-amber-700')}>{value}</span></span></li>)}
                            <li className="flex items-start gap-2"><input id="layout-confirmed" type="checkbox" checked={layoutConfirmed} onChange={(event) => setLayoutConfirmed(event.target.checked)} disabled={order.status !== 'PROOFING' || !order.submitted_for_client_at || batchApproved} className="mt-0.5 size-4 accent-[#9637e8]" /><label htmlFor="layout-confirmed" className="font-semibold text-[#393548]">Card layout and school details are correct</label></li>
                        </ul>
                    </section>
                    <section className="flex flex-col gap-2 rounded-xl border border-dashed border-[#cfc4dc] bg-white p-4">
                        <h2 className="text-[12px] font-bold text-[#302d40]">Final approval</h2>
                        <p className="text-[9px] leading-4 text-[#696578]">Approval changes the order to Approved. KAS will move it to Printing after exporting the cards.</p>
                        <label htmlFor="approval-notes" className="text-[9px] font-semibold text-[#393548]">Approval notes <span className="font-normal text-[#827e90]">(optional)</span></label>
                        <textarea id="approval-notes" rows={3} value={approvalNotes} onChange={(event) => setApprovalNotes(event.target.value)} placeholder="Add a note for the production team" className="w-full resize-y rounded-md border border-[#dfc5f6] px-2.5 py-2 text-[9px] outline-none focus:border-[#9637e8]" />
                        <button type="button" onClick={handleApproveBatch} disabled={!canApproveBatch} className={cn('mt-1 rounded-md px-3 py-2 text-[9px] font-semibold', canApproveBatch ? 'bg-[#9637e8] text-white hover:bg-[#8025ce]' : 'cursor-not-allowed bg-[#e9e2ef] text-[#827e90]')}>{batchApproved ? 'Order approved' : approvingBatch ? 'Approving…' : 'Approve Order'}</button>
                        {!canApproveBatch && !batchApproved && <p className="text-center text-[8px] text-[#8a8394]">Check all cards, resolve revisions, confirm layout, and ensure all renders are ready.</p>}
                    </section>
                </aside>
            </main>
        </div>
    )
}
