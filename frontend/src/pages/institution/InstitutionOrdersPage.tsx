import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import {
    AlertTriangle, ChevronLeft, ChevronRight, Eye, FileSpreadsheet,
    MoreVertical, QrCode, Search, X,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOrders } from '../../context/OrderContext'
import { STATUS_CFG } from '../../components/institutions/institutionTypes'
import { downloadSubjectListXlsx } from '../../utils/excelExports'
import { mapRosterValues } from '../../utils/rosterMapping'
import api from '../../utils/api'
import { InstitutionHeaderActionContext } from '../../components/layout/InstitutionHeaderActionContext'

const PER_PAGE = 10
const MODAL_PAGE_SIZE = 10
type OrdersTab = 'All' | 'Pending actions' | 'In progress' | 'Completed' | 'Cancelled'
type ModalTab = 'subjects' | 'deferred'

function orderNeedsAction(order: any) {
    return Number(order.deferred_count ?? 0) > 0 || order.status === 'FAILED' ||
        (order.status === 'PROOFING' && Boolean(order.submitted_for_client_at))
}

function orderIsInProgress(order: any) {
    return (['PENDING', 'PROCESSING', 'APPROVED', 'PRINTING'].includes(order.status) ||
        (order.status === 'PROOFING' && !order.submitted_for_client_at)) && !orderNeedsAction(order)
}

function orderStatusLabel(order: any) {
    if (order.deferred_count > 0) return 'Record issues'
    if (order.status === 'PROOFING' && order.submitted_for_client_at) return 'Waiting for your approval'
    if (order.status === 'PROOFING') return 'Proofing'
    if (order.status === 'FAILED') return 'Needs attention'
    return order.status
}

function dateLabel(value?: string | null) {
    if (!value) return '—'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function getProgress(order: any) {
    const totalRows = Number(order.student_count ?? 0) + Number(order.deferred_count ?? 0)
    const ready = Number(order.qr_ready_count ?? order.student_count ?? 0)
    const processed = Number(order.processed_count ?? 0)
    if (order.deferred_count > 0) return { pct: totalRows ? Math.round(ready * 100 / totalRows) : 0, label: `${order.deferred_count} record${order.deferred_count === 1 ? '' : 's'} need correction`, color: '#cb8200' }
    if (order.status === 'COMPLETED') return { pct: 100, label: `Delivered ${dateLabel(order.completed_at)}`, color: '#18a34a' }
    if (order.status === 'PRINTING') return { pct: 100, label: 'Printing at KAS', color: 'var(--accent)' }
    if (order.status === 'APPROVED') return { pct: 100, label: 'Approved and ready for print', color: '#18a34a' }
    if (order.status === 'PROOFING') return { pct: totalRows ? Math.round(processed * 100 / totalRows) : 100, label: 'ID cards ready for review', color: 'var(--accent)' }
    if (order.status === 'PROCESSING') return { pct: totalRows ? Math.round(processed * 100 / totalRows) : 0, label: `${processed} of ${totalRows} subjects processed`, color: 'var(--accent)' }
    if (order.status === 'CANCELLED') return { pct: 0, label: 'Order cancelled', color: '#c53030' }
    if (order.status === 'FAILED') return { pct: 0, label: 'Processing needs attention', color: '#c53030' }
    return { pct: totalRows ? Math.round(ready * 100 / totalRows) : 0, label: ready ? `${ready} QR codes ready` : 'Subject list not sent yet', color: 'var(--accent)' }
}

function DeferredRowEditor({ row, onClose, onSaved }: {
    row: any
    onClose: () => void
    onSaved: () => Promise<void>
}) {
    const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(
        Object.entries(row.raw_data ?? {}).map(([key, value]) => [key, String(value ?? '')]),
    ))
    const [manualName, setManualName] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const mapped = mapRosterValues(values, manualName)
    const hasNameColumn = Object.keys(values).some((key) => {
        const normalized = key.replace(/__column_\d+$/i, '').toLowerCase().replace(/[_.-]+/g, ' ').replace(/\s+/g, ' ').trim()
        return ['name', 'full name', 'fullname', 'first name', 'last name', 'surname', 'middle name', 'middle initial', 'm i', 'mi'].includes(normalized)
    })

    const handleSave = async (event: FormEvent) => {
        event.preventDefault()
        setSaving(true)
        setError('')
        try {
            await api.patch(`/orders/${row.order_id}/deferred-rows/${row.id}/resolve/`, {
                name: mapped.name,
                student_id: mapped.student_id,
                grade: mapped.grade,
                section: mapped.section,
                extra_data: values,
            })
            await onSaved()
        } catch (requestError: any) {
            setError(requestError.response?.data?.error || 'Could not save this record.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
            <form onSubmit={handleSave} className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-blue-200 bg-white shadow-2xl">
                <header className="flex items-center justify-between border-b border-blue-100 px-5 py-4">
                    <div><h3 className="text-base font-semibold text-[var(--text-h)]">Fix row {row.row_number}</h3><p className="mt-1 text-xs text-[var(--text)]">A QR code is created after this row is corrected.</p></div>
                    <button type="button" aria-label="Close editor" onClick={onClose} className="rounded-md p-2 text-[var(--text)] hover:bg-blue-50"><X size={16} /></button>
                </header>
                <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
                    {!hasNameColumn && <label className="grid gap-1 text-xs font-medium text-[var(--text)] sm:col-span-2">Subject name<input value={manualName} onChange={(event) => setManualName(event.target.value)} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-blue-400" /></label>}
                    {Object.entries(values).map(([key, value]) => (
                        <label key={key} className="grid gap-1 text-xs font-medium text-[var(--text)]">{key}<input value={value} onChange={(event) => setValues((previous) => ({ ...previous, [key]: event.target.value }))} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-blue-400" /></label>
                    ))}
                </div>
                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-100 bg-blue-50 px-5 py-3">
                    <p role="alert" className="text-xs text-red-700">{error}</p>
                    <div className="ml-auto flex gap-2">
                        <button type="button" onClick={onClose} className="rounded-md border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text)]">Cancel</button>
                        <button type="submit" disabled={saving || !mapped.name} className="rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save and generate QR'}</button>
                    </div>
                </footer>
            </form>
        </div>
    )
}

export default function InstitutionOrdersPage() {
    const navigate = useNavigate()
    const setHeaderAction = useContext(InstitutionHeaderActionContext)
    const [searchParams, setSearchParams] = useSearchParams()
    const { orders, refreshOrders } = useOrders()
    const [activeTab, setActiveTab] = useState<OrdersTab>('All')
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [menuOrderId, setMenuOrderId] = useState<number | null>(null)
    const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null)
    const [selectedOrder, setSelectedOrder] = useState<any | null>(null)
    const [modalTab, setModalTab] = useState<ModalTab>('subjects')
    const [subjects, setSubjects] = useState<any[]>([])
    const [deferredRows, setDeferredRows] = useState<any[]>([])
    const [modalPage, setModalPage] = useState(1)
    const [loadingDetails, setLoadingDetails] = useState(false)
    const [detailsError, setDetailsError] = useState('')
    const [editingDeferredRow, setEditingDeferredRow] = useState<any | null>(null)
    const [exportingOrderId, setExportingOrderId] = useState<number | null>(null)
    const queryOrderHandled = useRef(false)

    const counts = useMemo(() => ({
        All: orders.length,
        'Pending actions': orders.filter(orderNeedsAction).length,
        'In progress': orders.filter(orderIsInProgress).length,
        Completed: orders.filter((order) => order.status === 'COMPLETED').length,
        Cancelled: orders.filter((order) => order.status === 'CANCELLED').length,
    }), [orders])

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase()
        return orders.filter((order) => {
            const tabMatch = activeTab === 'All' ||
                (activeTab === 'Pending actions' && orderNeedsAction(order)) ||
                (activeTab === 'In progress' && orderIsInProgress(order)) ||
                (activeTab === 'Completed' && order.status === 'COMPLETED') ||
                (activeTab === 'Cancelled' && order.status === 'CANCELLED')
            const searchMatch = !query || String(order.id).includes(query) ||
                `${order.batch_name ?? ''} ${order.school_name ?? ''}`.toLowerCase().includes(query)
            return tabMatch && searchMatch
        })
    }, [orders, activeTab, search])

    const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE))
    const pageData = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)
    const modalRows = modalTab === 'subjects' ? subjects : deferredRows
    const modalTotalPages = Math.max(1, Math.ceil(modalRows.length / MODAL_PAGE_SIZE))
    const modalPageRows = modalRows.slice((modalPage - 1) * MODAL_PAGE_SIZE, modalPage * MODAL_PAGE_SIZE)

    useEffect(() => { setPage(1) }, [activeTab, search])

    useEffect(() => {
        setHeaderAction({ label: 'New Order', onClick: () => navigate('/client/orders/new') })
        return () => setHeaderAction(null)
    }, [navigate, setHeaderAction])

    const loadOrderDetails = useCallback(async (order: any, tab: ModalTab = 'subjects') => {
        setSelectedOrder(order)
        setModalTab(tab)
        setModalPage(1)
        setLoadingDetails(true)
        setDetailsError('')
        setMenuOrderId(null)
        setMenuPosition(null)
        try {
            const [subjectResponse, deferredResponse] = await Promise.all([
                api.get(`/orders/${order.id}/students/`),
                api.get(`/orders/${order.id}/deferred-rows/`),
            ])
            setSubjects(Array.isArray(subjectResponse.data) ? subjectResponse.data : [])
            setDeferredRows(Array.isArray(deferredResponse.data) ? deferredResponse.data.map((row: any) => ({ ...row, order_id: order.id })) : [])
        } catch (error: any) {
            setDetailsError(error.response?.data?.error || 'Could not load order details.')
        } finally {
            setLoadingDetails(false)
        }
    }, [])

    useEffect(() => {
        if (queryOrderHandled.current) return
        const id = Number(searchParams.get('order'))
        if (!id) return
        const order = orders.find((candidate) => candidate.id === id)
        if (!order) return
        queryOrderHandled.current = true
        const tab = searchParams.get('tab') === 'deferred' ? 'deferred' : 'subjects'
        void loadOrderDetails(order, tab)
        setSearchParams({}, { replace: true })
    }, [loadOrderDetails, orders, searchParams, setSearchParams])

    const downloadQRs = async (order: any) => {
        setMenuOrderId(null)
        setMenuPosition(null)
        try {
            const response = await api.get(`/orders/${order.id}/qr-codes/download/`, { responseType: 'blob' })
            const url = URL.createObjectURL(response.data)
            const anchor = document.createElement('a')
            anchor.href = url
            anchor.download = `qr-codes-order-${order.id}.zip`
            anchor.click()
            URL.revokeObjectURL(url)
        } catch (error: any) {
            alert(error.response?.data?.error || 'Failed to download QR codes.')
        }
    }

    const exportSubjects = async (order: any) => {
        setExportingOrderId(order.id)
        setMenuOrderId(null)
        setMenuPosition(null)
        try {
            const response = await api.get(`/orders/${order.id}/students/`)
            await downloadSubjectListXlsx(order, response.data ?? [])
        } catch (error: any) {
            alert(error.response?.data?.error || 'Failed to export the subject list.')
        } finally {
            setExportingOrderId(null)
        }
    }

    const handleDeferredSaved = async (rowId: number) => {
        setDeferredRows((previous) => previous.filter((row) => row.id !== rowId))
        setSelectedOrder((previous: any) => previous ? { ...previous, deferred_count: Math.max(0, Number(previous.deferred_count ?? 0) - 1), student_count: Number(previous.student_count ?? 0) + 1 } : previous)
        setEditingDeferredRow(null)
        if (selectedOrder) {
            try {
                const [subjectResponse, deferredResponse] = await Promise.all([
                    api.get(`/orders/${selectedOrder.id}/students/`),
                    api.get(`/orders/${selectedOrder.id}/deferred-rows/`),
                ])
                setSubjects(Array.isArray(subjectResponse.data) ? subjectResponse.data : [])
                setDeferredRows(Array.isArray(deferredResponse.data) ? deferredResponse.data.map((row: any) => ({ ...row, order_id: selectedOrder.id })) : [])
            } catch {
                // The row is already resolved on the server; the next modal refresh can reload its lists.
            }
        }
        await refreshOrders()
    }

    return (
        <div className="flex min-h-full flex-col">
            <main className="flex flex-1 flex-col gap-5 bg-blue-50 p-4 sm:p-6 lg:p-8">
                <section className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-[var(--bg)] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        {(['All', 'Pending actions', 'In progress', 'Completed', 'Cancelled'] as const).map((tab) => (
                            <button key={tab} onClick={() => setActiveTab(tab)} className={cn(
                                'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                                activeTab === tab ? 'bg-blue-600 text-white' : 'border border-blue-100 bg-[var(--bg)] text-[var(--text)] hover:bg-blue-50',
                            )}>{tab} <span className="ml-1 opacity-80">{counts[tab]}</span></button>
                        ))}
                    </div>
                    <div className="relative w-full sm:max-w-[290px]">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text)]" />
                        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order ID or batch name"
                            className="h-10 w-full rounded-lg border border-blue-100 bg-[var(--bg)] py-2 pl-9 pr-3 text-sm text-[var(--text)] outline-none placeholder:opacity-60 focus:border-blue-400" />
                    </div>
                </section>

                <section className="overflow-visible rounded-xl border border-blue-200 bg-[var(--bg)] shadow-sm">
                    <div className="overflow-x-auto rounded-t-xl">
                        <table className="w-full min-w-[930px] border-collapse">
                            <thead>
                                <tr className="bg-blue-50">
                                    {['Order', 'Batch', 'Status', 'Progress', 'Created', 'Next step', ''].map((label, index) => <th key={`${label}-${index}`} className="px-3 py-3 text-left text-[10px] font-bold uppercase tracking-wide text-blue-800">{label}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {pageData.map((order) => {
                                    const colors = STATUS_CFG[order.status] ?? STATUS_CFG.PENDING
                                    const progress = getProgress(order)
                                    const nextAction = order.deferred_count > 0
                                        ? { label: 'Fix Records', action: () => void loadOrderDetails(order, 'deferred'), primary: true }
                                        : order.status === 'PROOFING' && order.submitted_for_client_at
                                            ? { label: 'Approve Cards', action: () => navigate(`/client/proofing?order=${order.id}`), primary: true }
                                            : { label: 'View', action: () => void loadOrderDetails(order), primary: false }
                                    return (
                                        <tr key={order.id} className="border-t border-blue-50 hover:bg-blue-50/40">
                                            <td className="whitespace-nowrap px-3 py-3 text-xs font-bold text-blue-700">#{order.id}</td>
                                            <td className="max-w-[220px] px-3 py-3">
                                                <div className="truncate text-xs font-semibold text-[var(--text-h)]">{order.batch_name}</div>
                                                <div className="truncate text-xs text-[var(--text)]">{order.school_name} · {Number(order.student_count ?? 0).toLocaleString()} subjects{order.deferred_count ? ` · ${order.deferred_count} deferred` : ''}</div>
                                            </td>
                                            <td className="px-3 py-3"><span className="inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[8px] font-semibold" style={{ background: order.deferred_count > 0 ? '#fff0cb' : colors.bg, color: order.deferred_count > 0 ? '#9a5c00' : colors.text }}>{orderStatusLabel(order)}</span></td>
                                            <td className="min-w-[200px] px-3 py-3">
                                                <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-blue-100"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(progress.pct, 100))}%`, background: progress.color }} /></div>
                                                <p className="max-w-[220px] truncate text-xs text-[var(--text)]">{progress.label}</p>
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--text)]">{dateLabel(order.created_at)}</td>
                                            <td className="px-3 py-3"><button onClick={nextAction.action} className={cn('whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold', nextAction.primary ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-blue-200 text-blue-700 hover:bg-blue-50')}>{nextAction.label}</button></td>
                                            <td className="relative px-3 py-3 text-right">
                                                <button aria-label={`Actions for order ${order.id}`} onClick={(event) => {
                                                    if (menuOrderId === order.id) {
                                                        setMenuOrderId(null)
                                                        setMenuPosition(null)
                                                        return
                                                    }
                                                    const rect = event.currentTarget.getBoundingClientRect()
                                                    const menuHeight = 172
                                                    setMenuPosition({
                                                        top: rect.bottom + menuHeight > window.innerHeight ? Math.max(8, rect.top - menuHeight) : rect.bottom + 4,
                                                        left: Math.max(8, Math.min(rect.right - 192, window.innerWidth - 200)),
                                                    })
                                                    setMenuOrderId(order.id)
                                                }} className="rounded-md border border-transparent p-1.5 text-[var(--text)] hover:border-blue-100 hover:bg-blue-50"><MoreVertical size={15} /></button>
                                            </td>
                                        </tr>
                                    )
                                })}
                                {pageData.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-[var(--text)]">No orders match this view.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-100 px-4 py-3 text-xs text-[var(--text)]">
                        <span>Showing {filtered.length === 0 ? 0 : (page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, filtered.length)} of {filtered.length} orders</span>
                        <div className="flex items-center gap-2">
                            <button aria-label="Previous page" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronLeft size={14} /></button>
                            <span>Page {page} of {totalPages}</span>
                            <button aria-label="Next page" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronRight size={14} /></button>
                        </div>
                    </footer>
                </section>
            </main>

            {menuOrderId !== null && menuPosition && (() => {
                const menuOrder = orders.find((order) => order.id === menuOrderId)
                if (!menuOrder) return null
                return createPortal(
                    <>
                        <button type="button" aria-label="Close order actions" onClick={() => { setMenuOrderId(null); setMenuPosition(null) }} className="fixed inset-0 z-40 cursor-default" />
                        <div className="fixed z-50 w-48 overflow-hidden rounded-lg border border-blue-200 bg-white py-1 text-left shadow-lg" style={{ top: menuPosition.top, left: menuPosition.left }}>
                            <button onClick={() => void loadOrderDetails(menuOrder)} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[var(--text)] hover:bg-blue-50"><Eye size={14} />View details</button>
                            <button onClick={() => void exportSubjects(menuOrder)} disabled={exportingOrderId === menuOrder.id} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[var(--text)] hover:bg-blue-50 disabled:opacity-50"><FileSpreadsheet size={14} />{exportingOrderId === menuOrder.id ? 'Preparing XLSX…' : 'Download subject list'}</button>
                            <button onClick={() => void downloadQRs(menuOrder)} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[var(--text)] hover:bg-blue-50"><QrCode size={14} />Download QR cards</button>
                            <div className="my-1 border-t border-blue-100" />
                            <button disabled title="Order cancellation is disabled. See the UI revamp checkpoint for the proposed cancellation rule." className="flex w-full cursor-not-allowed items-center gap-2 px-3 py-2 text-xs text-red-700 opacity-60"><X size={14} />Cancel order</button>
                        </div>
                    </>,
                    document.body,
                )
            })()}

            {selectedOrder && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedOrder(null) }}>
                    <section role="dialog" aria-modal="true" aria-label={`Order ${selectedOrder.id} details`} className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-blue-200 bg-white shadow-2xl">
                        <header className="flex items-start justify-between gap-4 border-b border-blue-100 px-5 py-4">
                            <div><h2 className="text-base font-bold text-[var(--text-h)]">Order #{selectedOrder.id} · {selectedOrder.batch_name}</h2><p className="mt-1 text-xs text-[var(--text)]">{selectedOrder.school_name} · {Number(selectedOrder.student_count ?? 0).toLocaleString()} subjects · {Number(selectedOrder.deferred_count ?? 0)} deferred · Deadline {dateLabel(selectedOrder.deadline)}</p></div>
                            <button aria-label="Close order details" onClick={() => setSelectedOrder(null)} className="rounded-md p-2 text-[var(--text)] hover:bg-blue-50"><X size={16} /></button>
                        </header>
                        <div className="flex items-center gap-2 border-b border-blue-100 px-5 py-3">
                            <button onClick={() => { setModalTab('subjects'); setModalPage(1) }} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', modalTab === 'subjects' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-[var(--text)]')}>Subjects ({subjects.length})</button>
                            <button onClick={() => { setModalTab('deferred'); setModalPage(1) }} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', modalTab === 'deferred' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-[var(--text)]')}>Deferred ({deferredRows.length})</button>
                        </div>
                        {detailsError ? <p role="alert" className="px-5 py-10 text-center text-xs text-red-700">{detailsError}</p> : loadingDetails ? <p className="px-5 py-12 text-center text-xs text-[var(--text)]">Loading order details…</p> : (
                            <div className="min-h-0 flex-1 overflow-auto">
                                {modalTab === 'subjects' ? (
                                    <table className="w-full min-w-[570px] text-left text-xs">
                                        <thead className="sticky top-0 bg-blue-50 text-[10px] font-semibold uppercase text-blue-800"><tr><th className="px-4 py-3">ID number</th><th className="px-4 py-3">Subject name</th><th className="px-4 py-3">Group</th><th className="px-4 py-3">Section / position</th><th className="px-4 py-3">Status</th></tr></thead>
                                        <tbody>{modalPageRows.map((subject) => <tr key={subject.id} className="border-t border-blue-50"><td className="px-4 py-2.5 font-medium text-blue-700">{subject.student_id}</td><td className="px-4 py-2.5 text-[var(--text-h)]">{subject.full_name}</td><td className="px-4 py-2.5 text-[var(--text)]">{subject.grade_level || '—'}</td><td className="px-4 py-2.5 text-[var(--text)]">{subject.section || subject.extra_data?.section || subject.extra_data?.['Section / Position'] || subject.extra_data?.['Section/Position'] || '—'}</td><td className="px-4 py-2.5 text-[var(--text)]">{subject.photo_status}</td></tr>)}</tbody>
                                    </table>
                                ) : (
                                    <div className="divide-y divide-blue-50">
                                        {modalPageRows.map((row) => (
                                            <div key={row.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                                                <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[var(--text-h)]">Spreadsheet row {row.row_number}</p><p className="mt-1 text-xs text-amber-700">{(row.errors ?? []).map((error: any) => error.message).join(' · ') || (row.resolved_subject_id ? 'QR code needs retry' : 'Needs correction')}</p><p className="mt-1 truncate text-xs text-[var(--text)]">{Object.entries(row.raw_data ?? {}).map(([key, value]) => `${key}: ${value}`).join(' · ')}</p></div>
                                                <button onClick={() => setEditingDeferredRow({ ...row, order_id: selectedOrder.id })} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"><AlertTriangle size={14} />{row.resolved_subject_id ? 'Retry QR' : 'Fix row'}</button>
                                            </div>
                                        ))}
                                        {deferredRows.length === 0 && <p className="px-4 py-10 text-center text-xs text-[var(--text)]">No deferred rows need correction.</p>}
                                    </div>
                                )}
                            </div>
                        )}
                        <footer className="flex items-center justify-between border-t border-blue-100 px-5 py-3 text-xs text-[var(--text)]">
                            <span>{modalRows.length ? `Showing ${(modalPage - 1) * MODAL_PAGE_SIZE + 1}–${Math.min(modalPage * MODAL_PAGE_SIZE, modalRows.length)} of ${modalRows.length}` : 'No rows'}</span>
                            <div className="flex items-center gap-2"><button aria-label="Previous detail page" onClick={() => setModalPage((current) => Math.max(1, current - 1))} disabled={modalPage === 1} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronLeft size={14} /></button><span>Page {modalPage} of {modalTotalPages}</span><button aria-label="Next detail page" onClick={() => setModalPage((current) => Math.min(modalTotalPages, current + 1))} disabled={modalPage === modalTotalPages} className="rounded-md border border-[var(--border)] p-1.5 disabled:opacity-40"><ChevronRight size={14} /></button></div>
                        </footer>
                    </section>
                </div>
            )}

            {editingDeferredRow && <DeferredRowEditor row={editingDeferredRow} onClose={() => setEditingDeferredRow(null)} onSaved={() => handleDeferredSaved(editingDeferredRow.id)} />}
        </div>
    )
}
