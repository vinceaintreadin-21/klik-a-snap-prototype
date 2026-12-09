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
            <div className="h-[5px] min-w-[64px] flex-1 overflow-hidden rounded-full bg-[#eee7f8]">
                <div className="h-full rounded-full bg-[#9637e8] transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-[#576071]">{pct}%</span>
        </div>
    )
}

export default function InstitutionDashboardPage() {
    const navigate = useNavigate()
    const { orders: rawOrders, progress } = useOrders()
    const orders = rawOrders as DashboardOrder[]
    const [statusFilter, setStatusFilter] = useState('All statuses')
    const [clientName, setClientName] = useState('your client workspace')
    const [coordinatorInvites, setCoordinatorInvites] = useState<CoordinatorInvite[]>([])
    const [resendingInvite, setResendingInvite] = useState<number | null>(null)
    const [inviteMessage, setInviteMessage] = useState('')

    const loadDashboardDetails = useCallback(async () => {
        try {
            const [clientResponse, coordinatorsResponse] = await Promise.all([
                api.get('/institution/profile/'),
                api.get('/institution/coordinators/'),
            ])
            setClientName(clientResponse.data?.name || 'your client workspace')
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
            <div className="border-b border-[#ece8f3] bg-white px-6 py-5 sm:px-8">
                <h1 className="text-[22px] font-bold tracking-[-0.3px] text-[#222334]">Welcome back, {clientName}</h1>
            </div>

            <div className="flex flex-1 flex-col gap-4 bg-[#f6f3ff] p-4 sm:gap-5 sm:p-6 lg:p-8">
                {/* Pending actions are intentionally first, before the KPI cards. */}
                <section className="overflow-hidden rounded-xl border border-[#c792ff] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.06)]">
                    <div className="flex items-center justify-between border-b border-[#f0e7fb] px-4 py-3 sm:px-5">
                        <h2 className="text-[14px] font-semibold text-[#242238]">
                            Pending Actions <span className="text-[#7e35c7]">({allPendingActions.length})</span>
                        </h2>
                        {allPendingActions.length > pendingActions.length ? (
                            <button onClick={() => navigate('/client/pending-actions')} className="text-[11px] font-semibold text-[#8135c3] hover:underline">
                                View All Pending Actions ({allPendingActions.length}) →
                            </button>
                        ) : allPendingActions.length > 0 && (
                            <button onClick={() => navigate('/client/pending-actions')} className="text-[11px] font-semibold text-[#8135c3] hover:underline">
                                View All Pending Actions →
                            </button>
                        )}
                    </div>
                    {pendingActions.length ? (
                        <div className="divide-y divide-[#f0eaf7] px-3 py-1 sm:px-4">
                            {pendingActions.map((action) => (
                                <div key={action.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                                    <div className={cn(
                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                        action.kind === 'approval' ? 'bg-[#f1e6ff] text-[#8533ce]' : action.kind === 'records' ? 'bg-[#fff5d8] text-[#c08300]' : 'bg-[#fff5d8] text-[#c08300]',
                                    )}>
                                        {action.kind === 'approval' ? <BadgeCheck size={16} /> : action.kind === 'records' ? <AlertTriangle size={16} /> : <Users size={15} />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[12px] font-semibold leading-4 text-[#272638]">{action.title}</p>
                                        <p className="mt-0.5 text-[11px] leading-4 text-[#757487]">{action.description}</p>
                                    </div>
                                    {isUrgentAction(action) && <span className="rounded-full bg-[#fff0ed] px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-[#bd392e]">Urgent</span>}
                                    {action.kind === 'approval' ? (
                                        <button onClick={() => navigate(`/client/proofing?order=${action.orderId}`)}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#9637e8] px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-[#8025ce]">
                                            Review and Approve <ArrowRight size={13} />
                                        </button>
                                    ) : action.kind === 'records' ? (
                                        <button onClick={() => navigate(`/client/orders?order=${action.orderId}&tab=deferred`)}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#d9b9f7] px-3 py-2 text-[11px] font-semibold text-[#7834b5] transition-colors hover:bg-[#faf5ff]">
                                            Fix Records <ArrowRight size={13} />
                                        </button>
                                    ) : action.kind === 'invite' ? (
                                        <button onClick={() => handleResendInvite(action.coordinatorId)} disabled={resendingInvite === action.coordinatorId}
                                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#d9b9f7] px-3 py-2 text-[11px] font-semibold text-[#7834b5] transition-colors hover:bg-[#faf5ff] disabled:cursor-wait disabled:opacity-60">
                                            <RefreshCw size={12} className={resendingInvite === action.coordinatorId ? 'animate-spin' : ''} />
                                            {resendingInvite === action.coordinatorId ? 'Sending…' : 'Resend Invite'}
                                        </button>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 px-4 py-5 text-[#777588] sm:px-5">
                            <CheckCircle2 size={18} className="text-[#26a269]" />
                            <p className="text-[12px]">You’re all caught up. New actions will appear here.</p>
                        </div>
                    )}
                    {inviteMessage && <p role="status" className="border-t border-[#f0eaf7] px-4 py-2 text-[11px] text-[#626176] sm:px-5">{inviteMessage}</p>}
                </section>

                {/* Summary cards sit immediately below pending actions, as requested. */}
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex items-center gap-3 rounded-xl border border-[#dfc5ff] bg-white px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f2e7ff] text-[#8a32dc]"><ClipboardList size={16} /></span>
                        <div><p className="text-[19px] font-bold leading-5 text-[#26243a]">{activeOrders.length}</p><p className="text-[11px] text-[#737184]">Active orders</p></div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl border border-[#dfc5ff] bg-white px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e3faec] text-[#159447]"><CheckCircle2 size={16} /></span>
                        <div><p className="text-[19px] font-bold leading-5 text-[#26243a]">{completedOrders.length}</p><p className="text-[11px] text-[#737184]">Completed orders</p></div>
                    </div>
                    <div className="flex items-center gap-3 rounded-xl border border-[#dfc5ff] bg-white px-4 py-3 shadow-sm">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#fff3d3] text-[#bd8500]"><Users size={16} /></span>
                        <div><p className="text-[19px] font-bold leading-5 text-[#26243a]">{totalSubjects.toLocaleString()}</p><p className="text-[11px] text-[#737184]">Subjects across all orders</p></div>
                    </div>
                </section>

                <section className="overflow-hidden rounded-xl border border-[#d9c1f5] bg-white shadow-[0_2px_8px_rgba(91,33,182,0.05)]">
                    <div className="flex flex-col gap-3 border-b border-[#eee8f5] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                        <h2 className="text-[14px] font-semibold text-[#252438]">Recent orders</h2>
                        <div className="flex items-center gap-3">
                            <label className="flex items-center gap-2 text-[10px] text-[#767488]">
                                Status
                                <span className="relative">
                                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}
                                        className="appearance-none rounded-md border border-[#e6dcef] bg-white py-1.5 pl-2.5 pr-7 text-[11px] text-[#454356] outline-none focus:border-[#9637e8]">
                                        <option>All statuses</option>
                                        {['PENDING', 'PROCESSING', 'PROOFING', 'APPROVED', 'PRINTING', 'COMPLETED', 'CANCELLED', 'FAILED'].map((status) => <option key={status}>{status}</option>)}
                                    </select>
                                    <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#858296]" />
                                </span>
                            </label>
                            <button onClick={() => navigate('/client/orders')} className="text-[11px] font-semibold text-[#8135c3] hover:underline">View all orders →</button>
                        </div>
                    </div>

                    {orders.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                            <ClipboardList size={25} className="text-[#c8b8dc]" />
                            <p className="text-[13px] font-medium text-[#6e6b7d]">No orders yet</p>
                            <button onClick={() => navigate('/client/orders/new')} className="text-[11px] font-semibold text-[#8135c3] hover:underline">Create your first order →</button>
                        </div>
                    ) : recentOrders.length === 0 ? (
                        <div className="px-4 py-10 text-center text-[12px] text-[#777588]">No orders match this status.</div>
                    ) : (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[760px] border-collapse">
                                    <thead>
                                        <tr className="bg-[#f8f5fc]">
                                            {['Order', 'Batch', 'Status', 'Subjects', 'Progress', 'Next step'].map((heading) => (
                                                <th key={heading} className="px-4 py-2.5 text-left text-[9px] font-bold uppercase tracking-[0.5px] text-[#684a86]">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentOrders.map((order) => {
                                            const config = STATUS_CFG[order.status] ?? STATUS_CFG.PENDING
                                            const { processed, total } = getProgress(order)
                                            const nextStep = getNextStep(order)
                                            return (
                                                <tr key={order.id} className="border-t border-[#f0ebf5] hover:bg-[#fdfbff]">
                                                    <td className="whitespace-nowrap px-4 py-2.5 text-[11px] font-bold text-[#8735d0]">#{order.id}</td>
                                                    <td className="px-4 py-2.5"><div className="max-w-[190px] truncate text-[11px] font-semibold text-[#343247]">{order.batch_name}</div></td>
                                                    <td className="px-4 py-2.5">
                                                        <span className="inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[9px] font-semibold" style={{ background: config.bg, color: config.text }}>{getStatusLabel(order)}</span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-[10px] text-[#6d6a7d]">{Number(order.student_count ?? 0).toLocaleString()}</td>
                                                    <td className="px-4 py-2.5"><ProgressBar processed={processed} total={total} /></td>
                                                    <td className="px-4 py-2.5">
                                                        <button onClick={nextStep.action} disabled={nextStep.disabled}
                                                            className={cn(
                                                                'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                                                                nextStep.style === 'primary' ? 'bg-[#9637e8] text-white hover:bg-[#8025ce]' : 'border border-[#d9c1f5] bg-white text-[#7834b5] hover:bg-[#faf5ff]',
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
                            <div className="border-t border-[#f0ebf5] px-4 py-2.5 text-[10px] text-[#777588]">Showing {recentOrders.length} of {orders.length} orders</div>
                        </>
                    )}
                </section>
            </div>
        </div>
    )
}
