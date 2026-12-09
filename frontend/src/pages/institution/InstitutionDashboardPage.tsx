import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    AlertTriangle, ArrowRight, BadgeCheck, CheckCircle2, ChevronDown,
    ClipboardList, Eye, RefreshCw, Users,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOrders } from '../../context/OrderContext'
import { STATUS_CFG } from '../../components/institutions/institutionTypes'
import api from '../../utils/api'

type CoordinatorInvite = {
    user__id: number
    user__first_name: string
    user__email: string
    user__is_active: boolean
    user__invite__is_used: boolean | null
    user__invite__expires_at: string | null
    created_at: string
}

type PendingAction = {
    id: string
    priority: number
    title: string
    description: string
    urgencyDate: string | null
} & (
    | { kind: 'approval' | 'records'; orderId: number }
    | { kind: 'invite'; coordinatorId: number }
)

type DashboardOrder = {
    id: number
    status: string
    batch_name: string
    student_count?: number
    deferred_count?: number
    processed_count?: number
    created_at: string
    deadline?: string | null
    submitted_for_client_at?: string | null
}

function isUrgentAction(action: PendingAction) {
    if (action.kind === 'records') return true
    if (!action.urgencyDate) return false
    const endOfUrgencyWindow = new Date()
    endOfUrgencyWindow.setHours(23, 59, 59, 999)
    endOfUrgencyWindow.setDate(endOfUrgencyWindow.getDate() + 3)
    const deadline = new Date(action.urgencyDate)
    return !Number.isNaN(deadline.getTime()) && deadline <= endOfUrgencyWindow
}

function formatDate(value?: string | null) {
    if (!value) return 'No deadline'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? 'No deadline' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function ProgressBar({ processed, total }: { processed: number; total: number }) {
    const pct = total > 0 ? Math.min(Math.round(processed / total * 100), 100) : 0
    return (
        <div className="flex min-w-[130px] items-center gap-2">
            <div className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-blue-100">
                <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="shrink-0 text-xs font-semibold text-[var(--text)]">{pct}%</span>
        </div>
    )
}

export default function InstitutionDashboardPage() {
    const navigate = useNavigate()
    const { orders: rawOrders, progress } = useOrders()
    const orders = rawOrders as DashboardOrder[]
    const [statusFilter, setStatusFilter] = useState('All statuses')
    const [coordinatorInvites, setCoordinatorInvites] = useState<CoordinatorInvite[]>([])
    const [resendingInvite, setResendingInvite] = useState<number | null>(null)
    const [inviteMessage, setInviteMessage] = useState('')

    const loadDashboardDetails = useCallback(async () => {
        try {
            const coordinatorsResponse = await api.get('/institution/coordinators/')
            setCoordinatorInvites(Array.isArray(coordinatorsResponse.data) ? coordinatorsResponse.data : [])
        } catch (error) {
            console.error('Could not load client dashboard details', error)
        }
    }, [])

    useEffect(() => { void loadDashboardDetails() }, [loadDashboardDetails])

    const activeOrders = orders.filter((order) => !['COMPLETED', 'CANCELLED'].includes(order.status))
    const completedOrders = orders.filter((order) => order.status === 'COMPLETED')
    const totalSubjects = orders.reduce((sum, order) => sum + (order.student_count ?? 0), 0)
    const proofingOrders = orders.filter((order) =>
        order.status === 'PROOFING' && Boolean(order.submitted_for_client_at),
    )
    const recordIssueOrders = orders.filter((order) => Number(order.deferred_count ?? 0) > 0)
    const pendingInvites = coordinatorInvites.filter((coordinator) =>
        !coordinator.user__is_active && coordinator.user__invite__is_used === false,
    )

    const allPendingActions = useMemo<PendingAction[]>(() => [
        ...proofingOrders.map((order) => ({
            id: `order-${order.id}`,
            priority: 0,
            kind: 'approval' as const,
            title: `Review the ID cards for #${order.id}`,
            description: `${order.batch_name} · ${Number(order.student_count ?? 0).toLocaleString()} subjects are ready for your check${order.deadline ? ` · Due ${formatDate(order.deadline)}` : ''}`,
            orderId: order.id,
            urgencyDate: order.deadline || null,
        })),
        ...recordIssueOrders.map((order) => ({
            id: `records-${order.id}`,
            priority: 0,
            kind: 'records' as const,
            title: `Fix ${Number(order.deferred_count).toLocaleString()} subject records in #${order.id}`,
            description: `${order.batch_name} · Correct deferred records before processing can continue${order.deadline ? ` · Due ${formatDate(order.deadline)}` : ''}`,
            orderId: order.id,
            urgencyDate: order.deadline || order.created_at || null,
        })),
        ...pendingInvites.map((coordinator) => ({
            id: `invite-${coordinator.user__id}`,
            priority: 1,
            kind: 'invite' as const,
            title: `${coordinator.user__first_name || coordinator.user__email} hasn’t accepted the invitation`,
            description: `Coordinator invite sent ${formatDate(coordinator.created_at)}`,
            coordinatorId: coordinator.user__id,
            urgencyDate: coordinator.user__invite__expires_at || null,
        })),
    ].sort((a, b) => {
        const urgentDifference = Number(isUrgentAction(b)) - Number(isUrgentAction(a))
        if (urgentDifference) return urgentDifference
        const dateA = a.urgencyDate ? new Date(a.urgencyDate).getTime() : Number.POSITIVE_INFINITY
        const dateB = b.urgencyDate ? new Date(b.urgencyDate).getTime() : Number.POSITIVE_INFINITY
        return a.priority - b.priority || dateA - dateB
    }), [proofingOrders, recordIssueOrders, pendingInvites])
    const pendingActions = allPendingActions.slice(0, 5)

    const recentOrders = useMemo(() => [...orders]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .filter((order) => statusFilter === 'All statuses' || order.status === statusFilter)
        .slice(0, 5), [orders, statusFilter])

    const getProgress = (order: DashboardOrder) => {
        const orderProgress = progress[order.id]
        return {
            processed: orderProgress?.processed ?? order.processed_count ?? 0,
            total: orderProgress?.total ?? order.student_count ?? 0,
        }
    }

    const getStatusLabel = (order: DashboardOrder) => {
        if (order.status === 'PROOFING') return order.submitted_for_client_at ? 'Waiting for your approval' : 'Proofing'
        if (order.status === 'PENDING') return 'Pending'
        if (order.status === 'FAILED') return 'Needs attention'
        return order.status
    }

    const getNextStep = (order: DashboardOrder) => {
        if (Number(order.deferred_count ?? 0) > 0) {
            return { label: 'Fix Records', action: () => navigate(`/client/orders?order=${order.id}&tab=deferred`), disabled: false, style: 'primary' }
        }
        if (order.status === 'PROOFING' && order.submitted_for_client_at) {
            return { label: 'Review and Approve', action: () => navigate(`/client/proofing?order=${order.id}`), disabled: false, style: 'primary' }
        }
        return { label: 'View', action: () => navigate('/client/orders'), disabled: false, style: 'outline' }
    }

    const handleResendInvite = async (coordinatorId: number) => {
        setResendingInvite(coordinatorId)
        setInviteMessage('')
        try {
            await api.post(`/institution/coordinators/${coordinatorId}/resend-invite/`)
            setInviteMessage('Invitation resent.')
            await loadDashboardDetails()
        } catch (error: unknown) {
            const responseError = error as { response?: { data?: { error?: string } } }
            setInviteMessage(responseError.response?.data?.error || 'Could not resend the invitation.')
        } finally {
            setResendingInvite(null)
        }
    }

    return (
        <div className="flex min-h-full flex-col">
            <div className="flex flex-1 flex-col gap-5 bg-blue-50 p-4 sm:p-6 lg:p-8">
                {/* Pending actions are intentionally first, before the KPI cards. */}
                <section className="overflow-hidden rounded-xl border border-blue-200 bg-[var(--bg)] shadow-sm">
                    <div className="flex items-center justify-between border-b border-blue-100 px-4 py-3 sm:px-5">
                        <h2 className="text-sm font-semibold text-[var(--text-h)]">
                            Pending Actions <span className="text-blue-700">({allPendingActions.length})</span>
                        </h2>
                        {allPendingActions.length > pendingActions.length ? (
                            <button onClick={() => navigate('/client/pending-actions')} className="text-xs font-semibold text-blue-700 hover:underline">
                                View All Pending Actions ({allPendingActions.length}) →
                            </button>
                        ) : allPendingActions.length > 0 && (
                            <button onClick={() => navigate('/client/pending-actions')} className="text-xs font-semibold text-blue-700 hover:underline">
                                View All Pending Actions →
                            </button>
                        )}
                    </div>
                    {pendingActions.length ? (
                        <div className="divide-y divide-blue-50 px-3 py-1 sm:px-4">
                            {pendingActions.map((action) => (
                                <div key={action.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                                    <div className={cn(
                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                        action.kind === 'approval' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800',
                                    )}>
                                        {action.kind === 'approval' ? <BadgeCheck size={16} /> : action.kind === 'records' ? <AlertTriangle size={16} /> : <Users size={15} />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold leading-4 text-[var(--text-h)]">{action.title}</p>
                                        <p className="mt-0.5 text-xs leading-4 text-[var(--text)]">{action.description}</p>
                                    </div>
                                    {isUrgentAction(action) && <span className="rounded-full bg-rose-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-rose-700">Urgent</span>}
                                    {action.kind === 'approval' ? (
                                        <button onClick={() => navigate(`/client/proofing?order=${action.orderId}`)}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700">
                                            Review and Approve <ArrowRight size={13} />
                                        </button>
                                    ) : action.kind === 'records' ? (
                                        <button onClick={() => navigate(`/client/orders?order=${action.orderId}&tab=deferred`)}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50">
                                            Fix Records <ArrowRight size={13} />
                                        </button>
                                    ) : action.kind === 'invite' ? (
                                        <button onClick={() => handleResendInvite(action.coordinatorId)} disabled={resendingInvite === action.coordinatorId}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60">
                                            <RefreshCw size={12} className={resendingInvite === action.coordinatorId ? 'animate-spin' : ''} />
                                            {resendingInvite === action.coordinatorId ? 'Sending…' : 'Resend Invite'}
                                        </button>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 px-4 py-5 text-[var(--text)] sm:px-5">
                            <CheckCircle2 size={18} className="text-emerald-600" />
                            <p className="text-[12px]">You’re all caught up. New actions will appear here.</p>
                        </div>
                    )}
                    {inviteMessage && <p role="status" className="border-t border-blue-100 px-4 py-2 text-xs text-[var(--text)] sm:px-5">{inviteMessage}</p>}
                </section>

                {/* Summary cards sit immediately below pending actions, as requested. */}
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-[var(--bg)] px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700"><ClipboardList size={16} /></span>
                        <div><p className="text-lg font-bold leading-5 text-[var(--text-h)]">{activeOrders.length}</p><p className="text-xs text-[var(--text)]">Active orders</p></div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-[var(--bg)] px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700"><CheckCircle2 size={16} /></span>
                        <div><p className="text-lg font-bold leading-5 text-[var(--text-h)]">{completedOrders.length}</p><p className="text-xs text-[var(--text)]">Completed orders</p></div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-[var(--bg)] px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-800"><Users size={16} /></span>
                        <div><p className="text-lg font-bold leading-5 text-[var(--text-h)]">{totalSubjects.toLocaleString()}</p><p className="text-xs text-[var(--text)]">Subjects across all orders</p></div>
                    </div>
                </section>

                <section className="overflow-hidden rounded-xl border border-blue-200 bg-[var(--bg)] shadow-sm">
                    <div className="flex flex-col gap-3 border-b border-blue-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <h2 className="text-sm font-semibold text-[var(--text-h)]">Recent orders</h2>
                        <div className="flex items-center gap-3">
                            <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                                Status
                                <span className="relative">
                                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}
                                        className="appearance-none rounded-md border border-blue-100 bg-[var(--bg)] py-1.5 pl-2.5 pr-7 text-xs text-[var(--text)] outline-none focus:border-blue-400">
                                        <option>All statuses</option>
                                        {['PENDING', 'PROCESSING', 'PROOFING', 'APPROVED', 'PRINTING', 'COMPLETED', 'CANCELLED', 'FAILED'].map((status) => <option key={status}>{status}</option>)}
                                    </select>
                                    <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text)]" />
                                </span>
                            </label>
                            <button onClick={() => navigate('/client/orders')} className="text-xs font-semibold text-blue-700 hover:underline">View all orders →</button>
                        </div>
                    </div>

                    {orders.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                            <ClipboardList size={25} className="text-blue-300" />
                            <p className="text-sm font-medium text-[var(--text)]">No orders yet</p>
                            <button onClick={() => navigate('/client/orders/new')} className="text-xs font-semibold text-blue-700 hover:underline">Create your first order →</button>
                        </div>
                    ) : recentOrders.length === 0 ? (
                        <div className="px-4 py-10 text-center text-xs text-[var(--text)]">No orders match this status.</div>
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] border-collapse">
                                    <thead>
                                        <tr className="bg-blue-50">
                                            {['Order', 'Batch', 'Status', 'Subjects', 'Progress', 'Next step'].map((heading) => (
                                                <th key={heading} className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-wide text-blue-800">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentOrders.map((order) => {
                                            const config = STATUS_CFG[order.status] ?? STATUS_CFG.PENDING
                                            const { processed, total } = getProgress(order)
                                            const nextStep = getNextStep(order)
                                            return (
                                                <tr key={order.id} className="border-t border-blue-50 hover:bg-blue-50/40">
                                                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-bold text-blue-700">#{order.id}</td>
                                                    <td className="px-4 py-2.5"><div className="max-w-[190px] truncate text-xs font-semibold text-[var(--text-h)]">{order.batch_name}</div></td>
                                                    <td className="px-4 py-2.5">
                                                        <span className="inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold" style={{ background: config.bg, color: config.text }}>{getStatusLabel(order)}</span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-xs text-[var(--text)]">{Number(order.student_count ?? 0).toLocaleString()}</td>
                                                    <td className="px-4 py-2.5"><ProgressBar processed={processed} total={total} /></td>
                                                    <td className="px-4 py-2.5">
                                                        <button onClick={nextStep.action} disabled={nextStep.disabled}
                                                            className={cn(
                                                                'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                                                                nextStep.style === 'primary' ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-blue-200 bg-[var(--bg)] text-blue-700 hover:bg-blue-50',
                                                            )}>
                                                            {nextStep.label}<Eye size={11} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <div className="border-t border-blue-100 px-4 py-2.5 text-xs text-[var(--text)]">Showing {recentOrders.length} of {orders.length} orders</div>
                        </>
                    )}
                </section>
            </div>
        </div>
    )
}
