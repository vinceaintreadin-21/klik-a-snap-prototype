import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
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
    if (order.status === 'PRINTING') return { pct: 100, label: 'Printing at KAS', color: '#8735d0' }
    if (order.status === 'APPROVED') return { pct: 100, label: 'Approved and ready for print', color: '#18a34a' }
    if (order.status === 'PROOFING') return { pct: totalRows ? Math.round(processed * 100 / totalRows) : 100, label: 'ID cards ready for review', color: '#8735d0' }
    if (order.status === 'PROCESSING') return { pct: totalRows ? Math.round(processed * 100 / totalRows) : 0, label: `${processed} of ${totalRows} subjects processed`, color: '#8735d0' }
    if (order.status === 'CANCELLED') return { pct: 0, label: 'Order cancelled', color: '#c53030' }
    if (order.status === 'FAILED') return { pct: 0, label: 'Processing needs attention', color: '#c53030' }
    return { pct: totalRows ? Math.round(ready * 100 / totalRows) : 0, label: ready ? `${ready} QR codes ready` : 'Subject list not sent yet', color: '#8735d0' }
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
            <form onSubmit={handleSave} className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#dfc7f5] bg-white shadow-2xl">
                <header className="flex items-center justify-between border-b border-[#eee6f5] px-5 py-4">
                    <div><h3 className="text-[15px] font-semibold text-[#27243a]">Fix row {row.row_number}</h3><p className="mt-1 text-[11px] text-[#777286]">A QR code is created after this row is corrected.</p></div>
                    <button type="button" aria-label="Close editor" onClick={onClose} className="rounded-md p-2 text-[#777286] hover:bg-[#f7f2fb]"><X size={16} /></button>
                </header>
                <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
                    {!hasNameColumn && <label className="grid gap-1 text-[11px] font-medium text-[#514d60] sm:col-span-2">Subject name<input value={manualName} onChange={(event) => setManualName(event.target.value)} className="rounded-md border border-[#ded4e9] px-3 py-2 text-[12px] outline-none focus:border-[#9637e8]" /></label>}
                    {Object.entries(values).map(([key, value]) => (
                        <label key={key} className="grid gap-1 text-[11px] font-medium text-[#514d60]">{key}<input value={value} onChange={(event) => setValues((previous) => ({ ...previous, [key]: event.target.value }))} className="rounded-md border border-[#ded4e9] px-3 py-2 text-[12px] outline-none focus:border-[#9637e8]" /></label>
                    ))}
                </div>
                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eee6f5] bg-[#fcfaff] px-5 py-3">
                    <p role="alert" className="text-[11px] text-red-700">{error}</p>
                    <div className="ml-auto flex gap-2">
                        <button type="button" onClick={onClose} className="rounded-md border border-[#ded4e9] px-3 py-2 text-[11px] font-semibold text-[#615b70]">Cancel</button>
                        <button type="submit" disabled={saving || !mapped.name} className="rounded-md bg-[#9637e8] px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save and generate QR'}</button>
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
            <main className="flex flex-1 flex-col gap-4 bg-[#f6f3ff] p-4 sm:p-6 lg:p-7">
                <section className="flex flex-col gap-3 rounded-xl border border-[#eadcf9] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        {(['All', 'Pending actions', 'In progress', 'Completed', 'Cancelled'] as const).map((tab) => (
                            <button key={tab} onClick={() => setActiveTab(tab)} className={cn(
                                'rounded-full px-3 py-1.5 text-[10px] font-semibold transition-colors',
                                activeTab === tab ? 'bg-[#9637e8] text-white' : 'border border-[#e9dff3] bg-white text-[#565166] hover:bg-[#faf6ff]',
                            )}>{tab} <span className="ml-1 opacity-80">{counts[tab]}</span></button>
                        ))}
                    </div>
                    <div className="relative w-full sm:max-w-[290px]">
                        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9690a5]" />
                        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order ID or batch name"
                            className="w-full rounded-md border border-[#e6dcef] bg-white py-2 pl-9 pr-3 text-[11px] text-[#3e3a4d] outline-none placeholder:text-[#aaa5b5] focus:border-[#9637e8]" />
                    </div>
                </section>

                <section className="overflow-visible rounded-xl border border-[#dfc5f6] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.05)]">
                    <div className="overflow-x-auto rounded-t-xl">
                        <table className="w-full min-w-[930px] border-collapse">
                            <thead>
                                <tr className="bg-[#f1e9fa]">
                                    {['Order', 'Batch', 'Status', 'Progress', 'Created', 'Deadline', 'Next step', ''].map((label, index) => <th key={`${label}-${index}`} className="px-3 py-2.5 text-left text-[9px] font-bold uppercase tracking-[0.45px] text-[#684a86]">{label}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {pageData.map((order) => {
                                    const colors = STATUS_CFG[order.status] ?? STATUS_CFG.PENDING
                                    const progress = getProgress(order)
                                    const nextAction = order.deferred_count > 0
                                        ? { label: 'Fix Records', action: () => void loadOrderDetails(order, 'deferred'), primary: true }
                                        : order.status === 'PROOFING' && order.submitted_for_client_at
                                            ? { label: 'Review and Approve', action: () => navigate(`/client/proofing?order=${order.id}`), primary: true }
                                            : { label: 'View', action: () => void loadOrderDetails(order), primary: false }
                                    return (
                                        <tr key={order.id} className="border-t border-[#f0eaf5] hover:bg-[#fdfbff]">
                                            <td className="whitespace-nowrap px-3 py-3 text-[10px] font-bold text-[#8735d0]">#{order.id}</td>
                                            <td className="max-w-[220px] px-3 py-3">
                                                <div className="truncate text-[10px] font-semibold text-[#302d40]">{order.batch_name}</div>
                                                <div className="truncate text-[9px] text-[#827e90]">{order.school_name} · {Number(order.student_count ?? 0).toLocaleString()} subjects{order.deferred_count ? ` · ${order.deferred_count} deferred` : ''}</div>
                                            </td>
                                            <td className="px-3 py-3"><span className="inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[8px] font-semibold" style={{ background: order.deferred_count > 0 ? '#fff0cb' : colors.bg, color: order.deferred_count > 0 ? '#9a5c00' : colors.text }}>{orderStatusLabel(order)}</span></td>
                                            <td className="min-w-[200px] px-3 py-3">
                                                <div className="mb-1.5 h-1 overflow-hidden rounded-full bg-[#eee7f8]"><div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(progress.pct, 100))}%`, background: progress.color }} /></div>
                                                <p className="max-w-[220px] truncate text-[9px] text-[#777286]">{progress.label}</p>
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-3 text-[9px] text-[#777286]">{dateLabel(order.created_at)}</td>
                                            <td className="whitespace-nowrap px-3 py-3 text-[9px] text-[#777286]">{dateLabel(order.deadline)}</td>
                                            <td className="px-3 py-3"><button onClick={nextAction.action} className={cn('whitespace-nowrap rounded-md px-2.5 py-1.5 text-[9px] font-semibold', nextAction.primary ? 'bg-[#9637e8] text-white hover:bg-[#8025ce]' : 'border border-[#dfc5f6] text-[#7834b5] hover:bg-[#faf5ff]')}>{nextAction.label}</button></td>
                                            <td className="relative px-3 py-3 text-right">
                                                <button aria-label={`Actions for order ${order.id}`} onClick={() => setMenuOrderId((active) => active === order.id ? null : order.id)} className="rounded-md border border-transparent p-1.5 text-[#787387] hover:border-[#e9def3] hover:bg-[#faf7fd]"><MoreVertical size={15} /></button>
                                                {menuOrderId === order.id && (
                                                    <div className="absolute right-3 top-10 z-30 w-48 overflow-hidden rounded-lg border border-[#e7d9f3] bg-white py-1 text-left shadow-lg">
                                                        <button onClick={() => void loadOrderDetails(order)} className="flex w-full items-center gap-2 px-3 py-2 text-[10px] text-[#514c61] hover:bg-[#faf5ff]"><Eye size={12} />View details</button>
                                                        <button onClick={() => void exportSubjects(order)} disabled={exportingOrderId === order.id} className="flex w-full items-center gap-2 px-3 py-2 text-[10px] text-[#514c61] hover:bg-[#faf5ff] disabled:opacity-50"><FileSpreadsheet size={12} />{exportingOrderId === order.id ? 'Preparing XLSX…' : 'Download subject list'}</button>
                                                        <button onClick={() => void downloadQRs(order)} className="flex w-full items-center gap-2 px-3 py-2 text-[10px] text-[#514c61] hover:bg-[#faf5ff]"><QrCode size={12} />Download QR cards</button>
                                                        <div className="my-1 border-t border-[#f0eaf5]" />
                                                        <button disabled title="Order cancellation is disabled. See the UI revamp checkpoint for the proposed cancellation rule." className="flex w-full cursor-not-allowed items-center gap-2 px-3 py-2 text-[10px] text-[#bd7777] opacity-60"><X size={12} />Cancel order</button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    )
                                })}
                                {pageData.length === 0 && <tr><td colSpan={8} className="px-4 py-12 text-center text-[11px] text-[#777286]">No orders match this view.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eee8f4] px-3 py-2.5 text-[9px] text-[#777286] sm:px-4">
                        <span>Showing {filtered.length === 0 ? 0 : (page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, filtered.length)} of {filtered.length} orders</span>
                        <div className="flex items-center gap-2">
                            <button aria-label="Previous page" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronLeft size={13} /></button>
                            <span>Page {page} of {totalPages}</span>
                            <button aria-label="Next page" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronRight size={13} /></button>
                        </div>
                    </footer>
                </section>
            </main>

            {selectedOrder && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedOrder(null) }}>
                    <section role="dialog" aria-modal="true" aria-label={`Order ${selectedOrder.id} details`} className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#dfc5f6] bg-white shadow-2xl">
                        <header className="flex items-start justify-between gap-4 border-b border-[#eee8f4] px-5 py-4">
                            <div><h2 className="text-[15px] font-bold text-[#29263b]">Order #{selectedOrder.id} · {selectedOrder.batch_name}</h2><p className="mt-1 text-[10px] text-[#777286]">{selectedOrder.school_name} · {Number(selectedOrder.student_count ?? 0).toLocaleString()} subjects · {Number(selectedOrder.deferred_count ?? 0)} deferred · Deadline {dateLabel(selectedOrder.deadline)}</p></div>
                            <button aria-label="Close order details" onClick={() => setSelectedOrder(null)} className="rounded-md p-2 text-[#777286] hover:bg-[#f7f2fb]"><X size={16} /></button>
                        </header>
                        <div className="flex items-center gap-2 border-b border-[#eee8f4] px-5 py-3">
                            <button onClick={() => { setModalTab('subjects'); setModalPage(1) }} className={cn('rounded-full px-3 py-1.5 text-[10px] font-semibold', modalTab === 'subjects' ? 'bg-[#9637e8] text-white' : 'bg-[#f4eef9] text-[#60596c]')}>Subjects ({subjects.length})</button>
                            <button onClick={() => { setModalTab('deferred'); setModalPage(1) }} className={cn('rounded-full px-3 py-1.5 text-[10px] font-semibold', modalTab === 'deferred' ? 'bg-[#9637e8] text-white' : 'bg-[#f4eef9] text-[#60596c]')}>Deferred ({deferredRows.length})</button>
                        </div>
                        {detailsError ? <p role="alert" className="px-5 py-10 text-center text-[11px] text-red-700">{detailsError}</p> : loadingDetails ? <p className="px-5 py-12 text-center text-[11px] text-[#777286]">Loading order details…</p> : (
                            <div className="min-h-0 flex-1 overflow-auto">
                                {modalTab === 'subjects' ? (
                                    <table className="w-full min-w-[570px] text-left text-[10px]">
                                        <thead className="sticky top-0 bg-[#f5effb] text-[9px] uppercase text-[#684a86]"><tr><th className="px-4 py-3">ID number</th><th className="px-4 py-3">Subject name</th><th className="px-4 py-3">Group</th><th className="px-4 py-3">Section / position</th><th className="px-4 py-3">Status</th></tr></thead>
                                        <tbody>{modalPageRows.map((subject) => <tr key={subject.id} className="border-t border-[#f0eaf5]"><td className="px-4 py-2.5 font-medium text-[#8735d0]">{subject.student_id}</td><td className="px-4 py-2.5 text-[#393548]">{subject.full_name}</td><td className="px-4 py-2.5 text-[#696578]">{subject.grade_level || '—'}</td><td className="px-4 py-2.5 text-[#696578]">{subject.section || subject.extra_data?.section || subject.extra_data?.['Section / Position'] || subject.extra_data?.['Section/Position'] || '—'}</td><td className="px-4 py-2.5 text-[#696578]">{subject.photo_status}</td></tr>)}</tbody>
                                    </table>
                                ) : (
                                    <div className="divide-y divide-[#f0eaf5]">
                                        {modalPageRows.map((row) => (
                                            <div key={row.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                                                <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold text-[#393548]">Spreadsheet row {row.row_number}</p><p className="mt-1 text-[9px] text-[#ab6800]">{(row.errors ?? []).map((error: any) => error.message).join(' · ') || (row.resolved_subject_id ? 'QR code needs retry' : 'Needs correction')}</p><p className="mt-1 truncate text-[9px] text-[#888397]">{Object.entries(row.raw_data ?? {}).map(([key, value]) => `${key}: ${value}`).join(' · ')}</p></div>
                                                <button onClick={() => setEditingDeferredRow({ ...row, order_id: selectedOrder.id })} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#9637e8] px-3 py-2 text-[10px] font-semibold text-white hover:bg-[#8025ce]"><AlertTriangle size={12} />{row.resolved_subject_id ? 'Retry QR' : 'Fix row'}</button>
                                            </div>
                                        ))}
                                        {deferredRows.length === 0 && <p className="px-4 py-10 text-center text-[11px] text-[#777286]">No deferred rows need correction.</p>}
                                    </div>
                                )}
                            </div>
                        )}
                        <footer className="flex items-center justify-between border-t border-[#eee8f4] px-5 py-3 text-[10px] text-[#777286]">
                            <span>{modalRows.length ? `Showing ${(modalPage - 1) * MODAL_PAGE_SIZE + 1}–${Math.min(modalPage * MODAL_PAGE_SIZE, modalRows.length)} of ${modalRows.length}` : 'No rows'}</span>
                            <div className="flex items-center gap-2"><button aria-label="Previous detail page" onClick={() => setModalPage((current) => Math.max(1, current - 1))} disabled={modalPage === 1} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronLeft size={13} /></button><span>Page {modalPage} of {modalTotalPages}</span><button aria-label="Next detail page" onClick={() => setModalPage((current) => Math.min(modalTotalPages, current + 1))} disabled={modalPage === modalTotalPages} className="rounded border border-[#e7deef] p-1 disabled:opacity-40"><ChevronRight size={13} /></button></div>
                        </footer>
                    </section>
                </div>
            )}

            {editingDeferredRow && <DeferredRowEditor row={editingDeferredRow} onClose={() => setEditingDeferredRow(null)} onSaved={() => handleDeferredSaved(editingDeferredRow.id)} />}
        </div>
    )
}
