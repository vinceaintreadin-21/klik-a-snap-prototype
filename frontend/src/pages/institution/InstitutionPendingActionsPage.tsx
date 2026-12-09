import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    AlertTriangle, ArrowRight, BadgeCheck, CheckCircle2,
    RefreshCw, Users,
} from 'lucide-react'
import { useOrders } from '../../context/OrderContext'
import api from '../../utils/api'

type ClientOrder = {
    id: number
    status: string
    batch_name: string
    student_count?: number
    deferred_count?: number
    submitted_for_client_at?: string | null
    deadline?: string | null
    created_at?: string | null
}

type CoordinatorInvite = {
    user__id: number
    user__first_name: string
    user__email: string
    user__is_active: boolean
    user__invite__is_used: boolean | null
    user__invite__expires_at: string | null
    created_at: string
}

type ApprovalAction = {
    id: string
    kind: 'approval'
    title: string
    subject: string
    details: string
    deadline: string | null
    urgencyDate: string | null
    urgent: boolean
    orderId: number
}

type RecordsAction = {
    id: string
    kind: 'records'
    title: string
    subject: string
    details: string
    deadline: string | null
    urgencyDate: string | null
    urgent: true
    orderId: number
}

type InviteAction = {
    id: string
    kind: 'invite'
    title: string
    subject: string
    details: string
    deadline: string | null
    urgencyDate: string | null
    urgent: boolean
    coordinatorId: number
}

type PendingAction = ApprovalAction | RecordsAction | InviteAction
type UrgencyFilter = 'all' | 'urgent' | 'not-urgent'
type TypeFilter = 'all' | 'approval' | 'records' | 'invite'

const PAGE_SIZE = 10
const URGENCY_DAYS = 3

function isWithinUrgencyWindow(value: string | null) {
    if (!value) return false
    const deadline = new Date(value)
    if (Number.isNaN(deadline.getTime())) return false

    const endOfWindow = new Date()
    endOfWindow.setHours(23, 59, 59, 999)
    endOfWindow.setDate(endOfWindow.getDate() + URGENCY_DAYS)
    return deadline <= endOfWindow
}

function formatDate(value: string | null) {
    if (!value) return 'No deadline'
    const date = new Date(value)
    return Number.isNaN(date.getTime())
        ? 'No deadline'
        : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function actionKindLabel(kind: PendingAction['kind']) {
    if (kind === 'approval') return 'Cards need approval'
    if (kind === 'records') return 'Records need fixing'
    return 'Invitation not accepted'
}

function actionIcon(kind: PendingAction['kind']) {
    if (kind === 'approval') return <BadgeCheck size={19} />
    if (kind === 'records') return <AlertTriangle size={19} />
    return <Users size={19} />
}

function urgencyLabel(action: PendingAction) {
    if (action.kind === 'records') return 'Blocks processing'
    if (!action.urgencyDate) return 'No deadline'
    const date = new Date(action.urgencyDate)
    if (Number.isNaN(date.getTime())) return 'No deadline'
    if (date.getTime() < Date.now()) return 'Overdue'
    if (action.urgent) return 'Due soon'
    return 'Upcoming'
}

export default function InstitutionPendingActionsPage() {
    const navigate = useNavigate()
    const { orders: rawOrders } = useOrders()
    const orders = rawOrders as ClientOrder[]
    const [coordinators, setCoordinators] = useState<CoordinatorInvite[]>([])
    const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('all')
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [resendingId, setResendingId] = useState<number | null>(null)
    const [feedback, setFeedback] = useState('')

    useEffect(() => {
        let active = true
        api.get('/institution/coordinators/')
            .then((response) => {
                if (active) setCoordinators(Array.isArray(response.data) ? response.data as CoordinatorInvite[] : [])
            })
            .catch(() => {
                if (active) setFeedback('Could not load coordinator invitations.')
            })
        return () => { active = false }
    }, [])

    const actions = useMemo<PendingAction[]>(() => {
        const approvals: ApprovalAction[] = orders
            .filter((order) => order.status === 'PROOFING' && Boolean(order.submitted_for_client_at))
            .map((order) => {
                const urgencyDate = order.deadline || null
                return {
                    id: `approval-${order.id}`,
                    kind: 'approval',
                    title: `Cards need approval`,
                    subject: `#${order.id} · ${order.batch_name}`,
                    details: `${Number(order.student_count ?? 0).toLocaleString()} cards are waiting for your review.`,
                    deadline: order.deadline || null,
                    urgencyDate,
                    urgent: isWithinUrgencyWindow(urgencyDate),
                    orderId: order.id,
                }
            })

        const recordIssues: RecordsAction[] = orders
            .filter((order) => Number(order.deferred_count ?? 0) > 0)
            .map((order) => ({
                id: `records-${order.id}`,
                kind: 'records',
                title: 'Records need fixing',
                subject: `#${order.id} · ${order.batch_name}`,
                details: `${Number(order.deferred_count ?? 0).toLocaleString()} deferred records must be corrected before processing can continue.`,
                deadline: order.deadline || null,
                urgencyDate: order.deadline || order.created_at || null,
                urgent: true,
                orderId: order.id,
            }))

        const invitations: InviteAction[] = coordinators
            .filter((coordinator) => !coordinator.user__is_active && coordinator.user__invite__is_used === false)
            .map((coordinator) => {
                const urgencyDate = coordinator.user__invite__expires_at || null
                const name = coordinator.user__first_name || coordinator.user__email
                return {
                    id: `invite-${coordinator.user__id}`,
                    kind: 'invite',
                    title: 'Invitation not accepted',
                    subject: name,
                    details: `Invite sent ${formatDate(coordinator.created_at)}${coordinator.user__email ? ` · ${coordinator.user__email}` : ''}`,
                    deadline: urgencyDate,
                    urgencyDate,
                    urgent: isWithinUrgencyWindow(urgencyDate),
                    coordinatorId: coordinator.user__id,
                }
            })

        return [...approvals, ...recordIssues, ...invitations].sort((first, second) => {
            const urgencyDifference = Number(second.urgent) - Number(first.urgent)
            if (urgencyDifference) return urgencyDifference
            const firstDate = first.urgencyDate ? new Date(first.urgencyDate).getTime() : Number.POSITIVE_INFINITY
            const secondDate = second.urgencyDate ? new Date(second.urgencyDate).getTime() : Number.POSITIVE_INFINITY
            return firstDate - secondDate || first.title.localeCompare(second.title)
        })
    }, [orders, coordinators])

    const counts = useMemo(() => ({
        all: actions.length,
        urgent: actions.filter((action) => action.urgent).length,
        notUrgent: actions.filter((action) => !action.urgent).length,
    }), [actions])

    const filteredActions = useMemo(() => {
        const query = search.trim().toLowerCase()
        return actions.filter((action) => {
            const matchesUrgency = urgencyFilter === 'all' || (urgencyFilter === 'urgent' ? action.urgent : !action.urgent)
            const matchesType = typeFilter === 'all' || action.kind === typeFilter
            const haystack = `${action.title} ${action.subject} ${action.details}`.toLowerCase()
            return matchesUrgency && matchesType && (!query || haystack.includes(query))
        })
    }, [actions, urgencyFilter, typeFilter, search])

    useEffect(() => { setPage(1) }, [urgencyFilter, typeFilter, search])

    const totalPages = Math.max(1, Math.ceil(filteredActions.length / PAGE_SIZE))
    const pageActions = filteredActions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

    const resendInvite = async (coordinatorId: number) => {
        setResendingId(coordinatorId)
        setFeedback('')
        try {
            await api.post(`/institution/coordinators/${coordinatorId}/resend-invite/`)
            setFeedback('Invitation resent.')
        } catch (error: unknown) {
            const responseError = error as { response?: { data?: { error?: string } } }
            setFeedback(responseError.response?.data?.error || 'Could not resend the invitation.')
        } finally {
            setResendingId(null)
        }
    }

    const nextStep = (action: PendingAction) => {
        if (action.kind === 'approval') {
            navigate(`/client/proofing?order=${action.orderId}`)
        } else if (action.kind === 'records') {
            navigate(`/client/orders?order=${action.orderId}&tab=deferred`)
        } else {
            void resendInvite(action.coordinatorId)
        }
    }

    const firstVisible = filteredActions.length ? (page - 1) * PAGE_SIZE + 1 : 0
    const lastVisible = Math.min(page * PAGE_SIZE, filteredActions.length)

    return (
        <div className="min-h-full bg-[#f5f3ff] p-4 sm:p-6 lg:p-8">
            <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
                <section aria-label="Pending action filters" className="flex flex-col gap-3 rounded-xl border border-[#ede9fe] bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <div role="tablist" aria-label="Urgency" className="flex flex-wrap gap-2">
                        {([
                            ['all', 'All', counts.all],
                            ['urgent', 'Urgent', counts.urgent],
                            ['not-urgent', 'Not urgent', counts.notUrgent],
                        ] as const).map(([value, label, count]) => (
                            <button key={value} type="button" role="tab" aria-selected={urgencyFilter === value}
                                onClick={() => setUrgencyFilter(value)}
                                className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[12px] font-semibold transition-colors ${urgencyFilter === value ? 'border-[#9333ea] bg-[#9333ea] text-white' : 'border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#faf7ff]'}`}>
                                {label}<span className={`rounded-full px-1.5 py-0.5 text-[10px] ${urgencyFilter === value ? 'bg-white/20' : 'bg-[#f3f4f6]'}`}>{count}</span>
                            </button>
                        ))}
                    </div>
                    <label className="flex items-center gap-2 text-[12px] text-[#4b5563]">
                        Type
                        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
                            className="h-9 rounded-lg border border-[#ddd6fe] bg-white px-3 text-[12px] text-[#111827] outline-none focus:border-[#9333ea]">
                            <option value="all">All types</option>
                            <option value="approval">Cards need approval</option>
                            <option value="records">Records need fixing</option>
                            <option value="invite">Invitation not accepted</option>
                        </select>
                    </label>
                    <input type="search" aria-label="Search pending actions" value={search} onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search order, batch or name..."
                        className="h-9 w-full rounded-lg border border-[#ddd6fe] bg-white px-3 text-[12px] text-[#111827] outline-none placeholder:text-[#9ca3af] focus:border-[#9333ea] sm:ml-auto sm:w-64" />
                </section>

                <section aria-label="Pending actions list" className="overflow-hidden rounded-xl border border-[#ede9fe] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.05)]">
                    {pageActions.length > 0 ? (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[900px] border-collapse">
                                    <thead className="bg-[#ede9fe]">
                                        <tr>
                                            {['Action', 'Order / Person', 'Details', 'Deadline', 'Urgency', 'Next Step'].map((heading) => (
                                                <th key={heading} className="border-b border-[#ddd6fe] px-3 py-3 text-left text-[10px] font-bold uppercase tracking-wide text-[#4c1d95] first:pl-5">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pageActions.map((action) => (
                                            <tr key={action.id} className="border-t border-[#f3f0ff] hover:bg-[#fdfbff]">
                                                <td className="px-3 py-3 first:pl-5">
                                                    <div className="flex items-center gap-2.5">
                                                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${action.kind === 'approval' ? 'bg-[#f3e8ff] text-[#7e22ce]' : action.kind === 'records' ? 'bg-[#fef3c7] text-[#b45309]' : 'bg-[#eff6ff] text-[#2563eb]'}`}>
                                                            {actionIcon(action.kind)}
                                                        </span>
                                                        <span className="text-[12px] font-bold text-[#111827]">{actionKindLabel(action.kind)}</span>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-3">
                                                    <span className="block max-w-[220px] text-[12px] font-semibold text-[#7e22ce]">{action.subject}</span>
                                                </td>
                                                <td className="max-w-[320px] px-3 py-3 text-[12px] text-[#374151]">{action.details}</td>
                                                <td className="whitespace-nowrap px-3 py-3 text-[12px] text-[#374151]">{formatDate(action.deadline)}</td>
                                                <td className="px-3 py-3">
                                                    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold ${action.urgent ? 'bg-[#fee2e2] text-[#991b1b]' : 'bg-[#f3f4f6] text-[#4b5563]'}`}>
                                                        <span className={`size-1.5 rounded-full ${action.urgent ? 'bg-[#dc2626]' : 'bg-[#9ca3af]'}`} />{urgencyLabel(action)}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-3 pr-5">
                                                    <button type="button" onClick={() => nextStep(action)} disabled={action.kind === 'invite' && resendingId === action.coordinatorId}
                                                        className={`inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11px] font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 ${action.kind === 'approval' ? 'bg-[#9333ea] text-white hover:bg-[#7e22ce]' : 'border border-[#c084fc] bg-white text-[#6b21a8] hover:bg-[#faf5ff]'}`}>
                                                        {action.kind === 'approval' ? 'Review and Approve' : action.kind === 'records' ? 'Fix Records' : resendingId === action.coordinatorId ? 'Sending…' : 'Resend Invite'}
                                                        {action.kind !== 'invite' && <ArrowRight size={13} />}
                                                        {action.kind === 'invite' && <RefreshCw size={12} className={resendingId === action.coordinatorId ? 'animate-spin' : ''} />}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex flex-col gap-3 border-t border-[#f3f0ff] px-4 py-3 text-[11px] text-[#4b5563] sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                <div>
                                    <span>Showing {firstVisible}–{lastVisible} of {filteredActions.length} actions</span>
                                    {feedback && <p role="status" className="mt-1 text-[11px] text-[#6b21a8]">{feedback}</p>}
                                </div>
                                <nav aria-label="Pending action pages" className="flex items-center gap-1">
                                    <button type="button" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="min-h-8 rounded-lg border border-[#e5e7eb] px-3 disabled:opacity-40">‹ Prev</button>
                                    {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
                                        <button key={pageNumber} type="button" aria-current={page === pageNumber ? 'page' : undefined} onClick={() => setPage(pageNumber)} className={`min-h-8 min-w-8 rounded-lg border px-2 ${page === pageNumber ? 'border-[#9333ea] bg-[#9333ea] text-white' : 'border-[#e5e7eb] bg-white hover:bg-[#faf7ff]'}`}>{pageNumber}</button>
                                    ))}
                                    <button type="button" disabled={page === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="min-h-8 rounded-lg border border-[#e5e7eb] px-3 disabled:opacity-40">Next ›</button>
                                </nav>
                            </div>
                        </>
                    ) : actions.length === 0 ? (
                        <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                            <span className="flex size-14 items-center justify-center rounded-full bg-[#dcfce7] text-[#16a34a]"><CheckCircle2 size={28} /></span>
                            <h2 className="text-[18px] font-bold text-[#111827]">You’re all caught up</h2>
                            <p className="max-w-md text-[13px] leading-5 text-[#4b5563]">No cards to approve, records to fix, or coordinator invitations waiting. New actions will appear here when they need your attention.</p>
                            <button type="button" onClick={() => navigate('/client/dashboard')} className="mt-1 min-h-9 rounded-lg border border-[#c084fc] px-4 text-[12px] font-semibold text-[#6b21a8] hover:bg-[#faf5ff]">Back to Dashboard</button>
                        </div>
                    ) : (
                        <div className="px-5 py-12 text-center text-[12px] text-[#6b7280]">No actions match these filters.</div>
                    )}
                </section>
                {feedback && pageActions.length === 0 && actions.length > 0 && <p role="status" className="text-[11px] text-[#6b21a8]">{feedback}</p>}
            </div>
        </div>
    )
}
