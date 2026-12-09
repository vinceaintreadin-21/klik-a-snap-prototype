import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, Check, Clock3, Link2, Plus, RefreshCw, Search, Users, X } from 'lucide-react'
import GenerateCoordinatorModal, { type CoordinatorInviteOrder } from '../../components/institutions/GenerateCoordinatorModal'
import { useOrders } from '../../context/OrderContext'
import api from '../../utils/api'

type LinkStatus = 'Active' | 'Expired' | 'Pending'
type CoordinatorTab = 'All' | 'Active' | 'Invitations'

type AssignedOrder = {
    id: number
    batch_name: string
    school_name: string
    status: string
    student_count: number
    deadline: string | null
}

type Coordinator = {
    id: number
    name: string
    email: string
    link_status: LinkStatus
    photos_captured: number
    photo_limit: number
    last_active: string | null
    assigned_orders: AssignedOrder[]
    invite_expires_at: string | null
    invite_url: string | null
}

type CoordinatorApiRecord = {
    user__id: number
    user__first_name: string
    user__email: string
    user__is_active: boolean
    user__invite__is_used: boolean | null
    user__invite__expires_at: string | null
    link_status: LinkStatus
    photos_captured: number
    photo_limit: number
    last_active: string | null
    assigned_orders: AssignedOrder[]
    invite_url: string | null
}

type ClientOrder = {
    id: number
    batch_name: string
    school_name?: string
    status: string
    student_count?: number
    deadline?: string | null
}

const PAGE_SIZE = 8

function formatDate(value: string | null, includeTime = false) {
    if (!value) return '—'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '—'
    return date.toLocaleString(undefined, includeTime
        ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
        : { month: 'short', day: 'numeric', year: 'numeric' })
}

function getInitials(name: string) {
    return name.trim().split(/\s+/).map((part) => part[0] ?? '').join('').slice(0, 2).toUpperCase() || 'CO'
}

function statusClasses(status: LinkStatus) {
    if (status === 'Active') return 'bg-[#dcfce7] text-[#15803d]'
    if (status === 'Expired') return 'bg-[#fee2e2] text-[#b91c1c]'
    return 'bg-[#f3e8ff] text-[#7e22ce]'
}

export default function InstitutionCoordinatorsPage() {
    const { orders: rawOrders } = useOrders()
    const orders = rawOrders as ClientOrder[]
    const [coordinators, setCoordinators] = useState<Coordinator[]>([])
    const [loading, setLoading] = useState(true)
    const [search, setSearch] = useState('')
    const [tab, setTab] = useState<CoordinatorTab>('All')
    const [showInviteModal, setShowInviteModal] = useState(false)
    const [selectedCoordinator, setSelectedCoordinator] = useState<Coordinator | null>(null)
    const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([])
    const [savingAssignments, setSavingAssignments] = useState(false)
    const [resendingId, setResendingId] = useState<number | null>(null)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [activePage, setActivePage] = useState(1)
    const [invitePage, setInvitePage] = useState(1)

    const fetchCoordinators = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const response = await api.get<CoordinatorApiRecord[]>('/institution/coordinators/')
            const rows = Array.isArray(response.data) ? response.data : []
            setCoordinators(rows.map((row) => ({
                id: row.user__id,
                name: row.user__first_name || row.user__email,
                email: row.user__email,
                link_status: row.link_status,
                photos_captured: row.photos_captured ?? 0,
                photo_limit: row.photo_limit ?? 0,
                last_active: row.last_active,
                assigned_orders: row.assigned_orders ?? [],
                invite_expires_at: row.user__invite__expires_at,
                invite_url: row.invite_url ?? null,
            })))
        } catch {
            setError('Could not load coordinator details.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { void fetchCoordinators() }, [fetchCoordinators])

    const matchesSearch = useCallback((coordinator: Coordinator) => {
        const query = search.trim().toLowerCase()
        return !query || `${coordinator.name} ${coordinator.email} ${coordinator.assigned_orders.map((order) => `${order.id} ${order.batch_name}`).join(' ')}`.toLowerCase().includes(query)
    }, [search])

    const activeCoordinators = useMemo(() => coordinators.filter((coordinator) => coordinator.link_status === 'Active' && matchesSearch(coordinator)), [coordinators, matchesSearch])
    const invitations = useMemo(() => coordinators.filter((coordinator) => coordinator.link_status !== 'Active' && matchesSearch(coordinator)), [coordinators, matchesSearch])
    const shownActive = tab === 'Invitations' ? [] : activeCoordinators
    const shownInvitations = tab === 'Active' ? [] : invitations
    const activePages = Math.max(1, Math.ceil(shownActive.length / PAGE_SIZE))
    const invitePages = Math.max(1, Math.ceil(shownInvitations.length / PAGE_SIZE))
    const activeRows = shownActive.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE)
    const invitationRows = shownInvitations.slice((invitePage - 1) * PAGE_SIZE, invitePage * PAGE_SIZE)

    useEffect(() => {
        setActivePage(1)
        setInvitePage(1)
    }, [search, tab])

    const openAssignments = (coordinator: Coordinator) => {
        setSelectedCoordinator(coordinator)
        setSelectedOrderIds(coordinator.assigned_orders.map((order) => order.id))
        setError('')
    }

    const toggleOrder = (orderId: number) => {
        setSelectedOrderIds((current) => current.includes(orderId)
            ? current.filter((id) => id !== orderId)
            : [...current, orderId])
    }

    const saveAssignments = async () => {
        if (!selectedCoordinator) return
        setSavingAssignments(true)
        setError('')
        try {
            await api.put(`/institution/coordinators/${selectedCoordinator.id}/assign-orders/`, { order_ids: selectedOrderIds })
            setNotice(`Order assignments updated for ${selectedCoordinator.name}.`)
            setSelectedCoordinator(null)
            await fetchCoordinators()
        } catch (requestError: unknown) {
            const responseError = requestError as { response?: { data?: { error?: string } } }
            setError(responseError.response?.data?.error || 'Could not save order assignments.')
        } finally {
            setSavingAssignments(false)
        }
    }

    const resendInvite = async (coordinator: Coordinator) => {
        setResendingId(coordinator.id)
        setError('')
        setNotice('')
        try {
            await api.post(`/institution/coordinators/${coordinator.id}/resend-invite/`)
            setNotice(`Invitation resent to ${coordinator.email}.`)
            await fetchCoordinators()
        } catch (requestError: unknown) {
            const responseError = requestError as { response?: { data?: { error?: string } } }
            setError(responseError.response?.data?.error || 'Could not resend the invitation.')
        } finally {
            setResendingId(null)
        }
    }

    const copyInvite = async (coordinator: Coordinator) => {
        if (!coordinator.invite_url) return
        try {
            await navigator.clipboard.writeText(coordinator.invite_url)
            setNotice(`Invitation link copied for ${coordinator.name}.`)
            setError('')
        } catch {
            setError('Could not copy the invitation link.')
        }
    }

    const orderOptions = orders.map((order) => ({
        ...order,
        student_count: order.student_count ?? 0,
    }))

    return (
        <div className="min-h-full bg-[#f5f3ff] p-4 sm:p-6 lg:p-8">
            {showInviteModal && (
                <GenerateCoordinatorModal
                    orders={orderOptions as CoordinatorInviteOrder[]}
                    onClose={() => setShowInviteModal(false)}
                    onSuccess={() => { setNotice('Coordinator invitation sent.'); void fetchCoordinators() }}
                />
            )}

            {selectedCoordinator && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingAssignments) setSelectedCoordinator(null) }}>
                    <section role="dialog" aria-modal="true" aria-labelledby="assign-orders-title" className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#e9d5ff] bg-white shadow-2xl">
                        <header className="flex items-center justify-between border-b border-[#f1e8fa] px-5 py-4">
                            <div className="flex items-center gap-3">
                                <span className="flex size-10 items-center justify-center rounded-xl bg-[#f3e8ff] text-[#7e22ce]"><Users size={18} /></span>
                                <div><h2 id="assign-orders-title" className="text-[16px] font-bold text-[#26243a]">Assign Orders</h2><p className="text-[12px] text-[#777487]">Choose orders for {selectedCoordinator.name}.</p></div>
                            </div>
                            <button type="button" aria-label="Close" disabled={savingAssignments} onClick={() => setSelectedCoordinator(null)} className="rounded-lg p-2 text-[#6b7280] hover:bg-[#f8f5fc] disabled:opacity-50"><X size={18} /></button>
                        </header>
                        <div className="overflow-y-auto p-5">
                            {orderOptions.length ? (
                                <div className="space-y-2">
                                    {orderOptions.map((order) => {
                                        const checked = selectedOrderIds.includes(order.id)
                                        return (
                                            <label key={order.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${checked ? 'border-[#c084fc] bg-[#faf5ff]' : 'border-[#e5e7eb] hover:bg-[#fafafa]'}`}>
                                                <input type="checkbox" checked={checked} onChange={() => toggleOrder(order.id)} className="mt-1 size-4 accent-[#9333ea]" />
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-[#242238]"><span className="text-[#7e22ce]">#{order.id}</span>{order.batch_name}</span>
                                                    <span className="mt-1 block text-[11px] text-[#737184]">{order.student_count.toLocaleString()} subjects · {order.status.replaceAll('_', ' ')}</span>
                                                </span>
                                                {checked && <Check size={16} className="mt-0.5 shrink-0 text-[#7e22ce]" />}
                                            </label>
                                        )
                                    })}
                                </div>
                            ) : <p className="py-10 text-center text-[13px] text-[#737184]">No orders are available to assign.</p>}
                            {error && <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-[#fff1f2] p-3 text-[12px] text-[#b42318]"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
                        </div>
                        <footer className="flex items-center justify-between gap-3 border-t border-[#f1e8fa] px-5 py-4">
                            <span className="text-[11px] text-[#777487]">{selectedOrderIds.length} orders selected</span>
                            <div className="flex gap-2"><button type="button" disabled={savingAssignments} onClick={() => setSelectedCoordinator(null)} className="min-h-9 rounded-lg border border-[#e5e7eb] px-4 text-[12px] font-semibold text-[#4b5563] hover:bg-[#f9fafb] disabled:opacity-50">Cancel</button><button type="button" disabled={savingAssignments} onClick={() => void saveAssignments()} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#9333ea] px-4 text-[12px] font-semibold text-white hover:bg-[#7e22ce] disabled:cursor-wait disabled:opacity-60">{savingAssignments && <RefreshCw size={13} className="animate-spin" />}Save assignments</button></div>
                        </footer>
                    </section>
                </div>
            )}

            <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        {([
                            ['All', coordinators.length],
                            ['Active', coordinators.filter((coordinator) => coordinator.link_status === 'Active').length],
                            ['Invitations', coordinators.filter((coordinator) => coordinator.link_status !== 'Active').length],
                        ] as const).map(([label, count]) => (
                            <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)} className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-[12px] font-semibold transition-colors ${tab === label ? 'border-[#9333ea] bg-[#9333ea] text-white' : 'border-[#e5e7eb] bg-white text-[#5b5567] hover:bg-[#faf5ff]'}`}>
                                {label}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${tab === label ? 'bg-white/20' : 'bg-[#f3f0f8]'}`}>{count}</span>
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <label className="relative block"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af]" /><input type="search" aria-label="Search coordinators" placeholder="Search name or email..." value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 w-full rounded-lg border border-[#ddd6fe] bg-white pl-9 pr-3 text-[12px] outline-none focus:border-[#9333ea] sm:w-60" /></label>
                        <button type="button" onClick={() => setShowInviteModal(true)} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#9333ea] px-4 text-[12px] font-semibold text-white shadow-sm hover:bg-[#7e22ce]"><Plus size={14} />Invite Coordinator</button>
                    </div>
                </div>

                {error && !selectedCoordinator && <p role="alert" className="flex items-start gap-2 rounded-lg border border-[#fecaca] bg-white p-3 text-[12px] text-[#b42318]"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
                {notice && <p role="status" className="flex items-center gap-2 rounded-lg border border-[#bbf7d0] bg-white p-3 text-[12px] text-[#15803d]"><Check size={15} />{notice}</p>}

                {tab !== 'Active' && (
                    <section className="overflow-hidden rounded-xl border border-[#d9c1f5] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.05)]">
                        <div className="flex items-center justify-between border-b border-[#eee8f5] px-4 py-3 sm:px-5"><h2 className="text-[14px] font-semibold text-[#252438]">Invitations <span className="ml-1 text-[11px] font-medium text-[#7e22ce]">({invitations.length})</span></h2></div>
                        {loading ? <div className="py-12 text-center text-[12px] text-[#777487]">Loading invitations…</div> : invitationRows.length ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] border-collapse">
                                    <thead className="bg-[#ede9fe]"><tr>{['Invited person', 'Will be assigned to', 'Invite status', 'Action'].map((heading) => <th key={heading} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wide text-[#4c1d95] first:pl-5">{heading}</th>)}</tr></thead>
                                    <tbody>{invitationRows.map((coordinator) => (
                                        <tr key={coordinator.id} className="border-t border-[#f3f0ff] hover:bg-[#fdfbff]">
                                            <td className="px-4 py-3 first:pl-5"><div className="flex items-center gap-2.5"><span className="flex size-9 items-center justify-center rounded-full bg-[#f3e8ff] text-[11px] font-bold text-[#7e22ce]">{getInitials(coordinator.name)}</span><span><span className="block text-[12px] font-semibold text-[#202033]">{coordinator.name}</span><span className="block text-[11px] text-[#777487]">{coordinator.email}</span></span></div></td>
                                            <td className="px-4 py-3 text-[11px] text-[#514b60]">{coordinator.assigned_orders.length ? coordinator.assigned_orders.map((order) => <span key={order.id} className="mr-1 inline-block rounded bg-[#f5f3ff] px-1.5 py-1 text-[10px] text-[#6b21a8]">#{order.id} · {order.batch_name}</span>) : <span className="text-[#8b8797]">No orders assigned</span>}</td>
                                            <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusClasses(coordinator.link_status)}`}>{coordinator.link_status === 'Expired' ? 'Link expired' : 'Invitation sent'}</span><span className="mt-1 block text-[10px] text-[#777487]">{coordinator.link_status === 'Expired' ? `Expired ${formatDate(coordinator.invite_expires_at)}` : `Expires ${formatDate(coordinator.invite_expires_at)}`}</span></td>
                                            <td className="px-4 py-3 pr-5"><div className="flex justify-end">{coordinator.link_status === 'Expired' ? <button type="button" disabled={resendingId === coordinator.id} onClick={() => void resendInvite(coordinator)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d8b4fe] px-3 text-[10px] font-semibold text-[#7e22ce] hover:bg-[#faf5ff] disabled:cursor-wait disabled:opacity-50"><RefreshCw size={12} className={resendingId === coordinator.id ? 'animate-spin' : ''} />{resendingId === coordinator.id ? 'Sending…' : 'Resend Invite'}</button> : <button type="button" onClick={() => void copyInvite(coordinator)} disabled={!coordinator.invite_url} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d8b4fe] px-3 text-[10px] font-semibold text-[#7e22ce] hover:bg-[#faf5ff] disabled:opacity-50"><Link2 size={12} />Copy Link</button>}</div></td>
                                        </tr>
                                    ))}</tbody>
                                </table>
                            </div>
                        ) : <div className="px-5 py-10 text-center text-[12px] text-[#777487]">{invitations.length ? 'No invitations match your search.' : 'No pending coordinator invitations.'}</div>}
                        {!loading && shownInvitations.length > PAGE_SIZE && <PageControls page={invitePage} pages={invitePages} total={shownInvitations.length} pageSize={PAGE_SIZE} onChange={setInvitePage} />}
                    </section>
                )}

                {tab !== 'Invitations' && (
                    <section className="overflow-hidden rounded-xl border border-[#d9c1f5] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.05)]">
                        <div className="flex items-center justify-between border-b border-[#eee8f5] px-4 py-3 sm:px-5"><h2 className="text-[14px] font-semibold text-[#252438]">Active coordinators <span className="ml-1 text-[11px] font-medium text-[#7e22ce]">({activeCoordinators.length})</span></h2></div>
                        {loading ? <div className="py-12 text-center text-[12px] text-[#777487]">Loading coordinators…</div> : activeRows.length ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[860px] border-collapse">
                                    <thead className="bg-[#ede9fe]"><tr>{['Coordinator', 'Assigned orders', 'Photos captured', 'Last active', 'Action'].map((heading) => <th key={heading} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-wide text-[#4c1d95] first:pl-5">{heading}</th>)}</tr></thead>
                                    <tbody>{activeRows.map((coordinator) => {
                                        const photoPercent = coordinator.photo_limit ? Math.min(100, Math.round(coordinator.photos_captured * 100 / coordinator.photo_limit)) : 0
                                        return (
                                            <tr key={coordinator.id} className="border-t border-[#f3f0ff] hover:bg-[#fdfbff]">
                                                <td className="px-4 py-3 first:pl-5"><div className="flex items-center gap-2.5"><span className="flex size-9 items-center justify-center rounded-full bg-[#f3e8ff] text-[11px] font-bold text-[#7e22ce]">{getInitials(coordinator.name)}</span><span><span className="block text-[12px] font-semibold text-[#202033]">{coordinator.name}</span><span className="block text-[11px] text-[#777487]">{coordinator.email}</span></span></div></td>
                                                <td className="max-w-[300px] px-4 py-3 text-[11px] text-[#514b60]">{coordinator.assigned_orders.length ? coordinator.assigned_orders.map((order) => <span key={order.id} className="mb-1 mr-1 inline-block rounded bg-[#f5f3ff] px-1.5 py-1 text-[10px] text-[#6b21a8]">#{order.id} · {order.batch_name}</span>) : <span className="text-[#8b8797]">No order assigned</span>}</td>
                                                <td className="px-4 py-3"><div className="min-w-[140px]"><div className="mb-1 flex items-center justify-between gap-3 text-[10px] text-[#514b60]"><span>{coordinator.photos_captured.toLocaleString()} / {coordinator.photo_limit.toLocaleString()}</span><span>{photoPercent}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[#f3e8ff]"><div className="h-full rounded-full bg-[#9333ea]" style={{ width: `${photoPercent}%` }} /></div></div></td>
                                                <td className="whitespace-nowrap px-4 py-3 text-[11px] text-[#514b60]"><span className="inline-flex items-center gap-1.5"><Clock3 size={12} className="text-[#8b8797]" />{formatDate(coordinator.last_active, true) === '—' ? 'No activity recorded' : formatDate(coordinator.last_active, true)}</span></td>
                                                <td className="px-4 py-3 pr-5"><div className="flex justify-end"><button type="button" onClick={() => openAssignments(coordinator)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#d8b4fe] px-3 text-[10px] font-semibold text-[#7e22ce] hover:bg-[#faf5ff]"><Link2 size={12} />Assign Orders</button></div></td>
                                            </tr>
                                        )
                                    })}</tbody>
                                </table>
                            </div>
                        ) : <div className="px-5 py-10 text-center text-[12px] text-[#777487]">{activeCoordinators.length ? 'No coordinators match your search.' : 'No active coordinators yet.'}</div>}
                        {!loading && shownActive.length > PAGE_SIZE && <PageControls page={activePage} pages={activePages} total={shownActive.length} pageSize={PAGE_SIZE} onChange={setActivePage} />}
                    </section>
                )}
            </div>
        </div>
    )
}

function PageControls({ page, pages, total, pageSize, onChange }: { page: number; pages: number; total: number; pageSize: number; onChange: (page: number) => void }) {
    const first = (page - 1) * pageSize + 1
    const last = Math.min(page * pageSize, total)
    return (
        <div className="flex items-center justify-between border-t border-[#f3f0ff] px-4 py-3 text-[11px] text-[#777487] sm:px-5">
            <span>Showing {first}–{last} of {total}</span>
            <nav aria-label="Coordinator list pages" className="flex items-center gap-1">
                <button type="button" disabled={page <= 1} onClick={() => onChange(Math.max(1, page - 1))} className="min-h-8 rounded-lg border border-[#e5e7eb] px-3 disabled:opacity-40">‹ Prev</button>
                <span className="px-2">{page} / {pages}</span>
                <button type="button" disabled={page >= pages} onClick={() => onChange(Math.min(pages, page + 1))} className="min-h-8 rounded-lg border border-[#e5e7eb] px-3 disabled:opacity-40">Next ›</button>
            </nav>
        </div>
    )
}
