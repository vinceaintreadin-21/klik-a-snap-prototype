import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  CircleAlert,
  Clock3,
  LayoutGrid,
  UserRound,
} from 'lucide-react'
import { useAnalyticsOverview } from '../../hooks/useAnalytics'
import { useAdminOrders, type AdminOrder } from '../../hooks/useAdminOrders'
import { cn } from '../../lib/utils'

const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED'])
const PAGE_SIZE = 5

function dateAtLocalMidnight(value: string) {
  return new Date(`${value}T00:00:00`)
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function statusPresentation(order: AdminOrder) {
  if (order.status === 'PENDING' && order.has_layout === false) {
    return { label: 'Awaiting Layout', className: 'bg-blue-50 text-[var(--text)]' }
  }
  const statuses: Record<string, { label: string; className: string }> = {
    PENDING: { label: 'Pending', className: 'bg-blue-50 text-[var(--text)]' },
    PROCESSING: { label: 'Processing', className: 'bg-blue-100 text-blue-700' },
    PROOFING: { label: 'Needs Review', className: 'bg-amber-100 text-amber-800' },
    APPROVED: { label: 'Approved', className: 'bg-emerald-100 text-emerald-700' },
    PRINTING: { label: 'Printing', className: 'bg-orange-100 text-orange-700' },
    COMPLETED: { label: 'Completed', className: 'bg-emerald-100 text-emerald-700' },
    CANCELLED: { label: 'Cancelled', className: 'bg-rose-100 text-rose-700' },
    FAILED: { label: 'Failed', className: 'bg-rose-100 text-rose-700' },
  }
  return statuses[order.status] ?? { label: order.status, className: 'bg-blue-50 text-[var(--text)]' }
}

type Priority = {
  order: AdminOrder
  label: string
  description: string
  rank: number
  className: string
}

function getPriority(order: AdminOrder, today: Date, soon: Date): Priority | null {
  if (TERMINAL_STATUSES.has(order.status)) return null
  const due = order.deadline ? dateAtLocalMidnight(order.deadline) : null
  const common = { order }
  if (due && due < today) {
    const daysLate = Math.ceil((today.getTime() - due.getTime()) / 86_400_000)
    return { ...common, label: 'Overdue', description: `Due ${formatDate(order.deadline)} · ${daysLate} ${daysLate === 1 ? 'day' : 'days'} late`, rank: 0, className: 'bg-rose-100 text-rose-700' }
  }
  if (!order.assigned_operator__username) {
    return { ...common, label: 'Unassigned', description: 'No operator assigned yet, so work cannot start', rank: 1, className: 'bg-amber-100 text-amber-800' }
  }
  if ((order.manual_review_count ?? 0) > 0) {
    const count = order.manual_review_count ?? 0
    return { ...common, label: 'Needs Review', description: `${count} ${count === 1 ? 'photo' : 'photos'} waiting in Manual Review`, rank: 2, className: 'bg-amber-100 text-amber-800' }
  }
  if (due && due <= soon) {
    const noLayout = order.status === 'PENDING' && order.has_layout === false
    return { ...common, label: 'Due Soon', description: `Due ${formatDate(order.deadline)}${noLayout ? ' · no layout yet' : ''}`, rank: 3, className: 'bg-amber-100 text-amber-800' }
  }
  if (order.status === 'PENDING' && order.has_layout === false) {
    return { ...common, label: 'Awaiting Layout', description: 'A layout is needed before work can begin', rank: 4, className: 'bg-blue-50 text-[var(--text)]' }
  }
  return null
}

function StatCard({
  label,
  value,
  note,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  note: string
  icon: typeof LayoutGrid
  tone: 'purple' | 'rose' | 'amber' | 'green'
}) {
  const tones = {
    purple: 'bg-blue-100 text-blue-700',
    rose: 'bg-rose-100 text-rose-700',
    amber: 'bg-amber-100 text-amber-800',
    green: 'bg-emerald-100 text-emerald-700',
  }
  return (
    <section className="flex min-h-[118px] items-center gap-4 rounded-xl border border-blue-200 bg-[var(--bg)] p-4 shadow-sm">
      <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
        <Icon size={19} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.09em] text-[var(--text)]">{label}</p>
        <p className="mt-1 text-2xl font-bold leading-none text-[var(--text-h)]">{value}</p>
        <p className="mt-1 text-xs text-[var(--text)]">{note}</p>
      </div>
    </section>
  )
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const { data: overview } = useAnalyticsOverview()
  const { orders, loading, error } = useAdminOrders()
  const [activePage, setActivePage] = useState(1)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const dueSoon = new Date(today)
  dueSoon.setDate(dueSoon.getDate() + 7)

  const activeOrders = useMemo(
    () => orders.filter((order) => !TERMINAL_STATUSES.has(order.status)),
    [orders],
  )
  const overdueCount = activeOrders.filter(
    (order) => order.deadline && dateAtLocalMidnight(order.deadline) < today,
  ).length
  const reviewOrders = orders.filter((order) => (order.manual_review_count ?? 0) > 0)
  const reviewPhotoCount = reviewOrders.reduce((sum, order) => sum + (order.manual_review_count ?? 0), 0)
  const priorities = orders
    .map((order) => getPriority(order, today, dueSoon))
    .filter((priority): priority is Priority => priority !== null)
    .sort((a, b) => a.rank - b.rank || (a.order.deadline || '').localeCompare(b.order.deadline || ''))
    .slice(0, 5)

  const statusCounts = orders.reduce<Record<string, number>>((counts, order) => {
    const key = order.status === 'PENDING' && order.has_layout === false ? 'AWAITING_LAYOUT' : order.status
    counts[key] = (counts[key] ?? 0) + 1
    return counts
  }, {})
  const statusRows = [
    { key: 'AWAITING_LAYOUT', label: 'Awaiting Layout', className: 'bg-blue-300' },
    { key: 'PROOFING', label: 'Proofing', className: 'bg-amber-500' },
    { key: 'APPROVED', label: 'Approved', className: 'bg-emerald-500' },
    { key: 'PRINTING', label: 'Printing', className: 'bg-blue-500' },
    { key: 'COMPLETED', label: 'Completed', className: 'bg-emerald-600' },
    { key: 'CANCELLED', label: 'Cancelled', className: 'bg-rose-400' },
  ]
  const maxStatusCount = Math.max(1, ...statusRows.map((row) => statusCounts[row.key] ?? 0))
  const pageCount = Math.max(1, Math.ceil(activeOrders.length / PAGE_SIZE))
  const visibleOrders = activeOrders.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE)

  return (
    <div className="space-y-5 p-4 text-[var(--text)] sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-h)]">Operations Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text)]">Operational priorities and active order progress.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/admin/orders')}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
        >
          View All Orders
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active Orders" value={String(activeOrders.length)} note="currently in progress" icon={LayoutGrid} tone="purple" />
        <StatCard label="Overdue Orders" value={String(overdueCount)} note="past their deadline" icon={CalendarClock} tone="rose" />
        <StatCard label="Photos in Manual Review" value={reviewPhotoCount.toLocaleString()} note={`in ${reviewOrders.length} ${reviewOrders.length === 1 ? 'order' : 'orders'}`} icon={AlertTriangle} tone="amber" />
        <StatCard
          label="Avg Turnaround"
          value={overview?.avg_turnaround_days != null ? overview.avg_turnaround_days.toFixed(1) : '—'}
          note="days · SLA 7 days"
          icon={Clock3}
          tone="green"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.85fr)]">
        <section className="overflow-hidden rounded-xl border border-blue-200 bg-[var(--bg)] shadow-sm">
          <div className="flex items-center justify-between border-b border-blue-100 px-4 py-3">
            <div>
              <h2 className="font-semibold text-[var(--text-h)]">Priority Orders</h2>
              <p className="mt-0.5 text-xs text-[var(--text)]">Orders that need an Admin’s attention first.</p>
            </div>
            <CircleAlert size={17} className="text-blue-600" aria-hidden="true" />
          </div>
          {priorities.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[var(--text)]">No priority orders right now.</p>
          ) : (
            <div className="divide-y divide-blue-50">
              {priorities.map(({ order, label, description, className }) => {
                const status = statusPresentation(order)
                return (
                  <div key={order.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className={cn('rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide', className)}>{label}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-h)]">
                        <span className="text-blue-700">#{order.id}</span> · {order.institution__name || order.school_name}
                      </p>
                      <p className="truncate text-xs text-[var(--text)]">{description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={cn('rounded-full px-2 py-1 text-[10px] font-bold uppercase', status.className)}>{status.label}</span>
                      <span className="hidden items-center gap-1 text-xs text-[var(--text)] sm:flex">
                        <UserRound size={12} />{order.assigned_operator__username || 'Unassigned'}
                      </span>
                      <button type="button" onClick={() => navigate('/admin/orders')} className="rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">View Order</button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-blue-200 bg-[var(--bg)] p-4 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="font-semibold text-[var(--text-h)]">Orders by Status</h2>
              <p className="mt-0.5 text-xs text-[var(--text)]">All {orders.length} orders right now</p>
            </div>
            <Building2 size={17} className="text-blue-600" aria-hidden="true" />
          </div>
          <div className="mt-4 space-y-3">
            {statusRows.map((row) => {
              const count = statusCounts[row.key] ?? 0
              return (
                <div key={row.key}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-[var(--text)]">{row.label}</span>
                    <span className="font-semibold tabular-nums text-[var(--text-h)]">{count}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-blue-50">
                    <div className={cn('h-full rounded-full transition-all', row.className)} style={{ width: `${(count / maxStatusCount) * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-blue-200 bg-[var(--bg)] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 px-4 py-3">
          <div>
            <h2 className="font-semibold text-[var(--text-h)]">Active Orders</h2>
            <p className="mt-0.5 text-xs text-[var(--text)]">Orders still moving through production and delivery.</p>
          </div>
          <button type="button" onClick={() => navigate('/admin/orders')} className="text-xs font-semibold text-blue-700 hover:text-blue-900">View all orders <ArrowRight size={13} className="ml-1 inline" /></button>
        </div>
        {error ? (
          <div role="alert" className="px-4 py-8 text-center text-sm text-rose-700">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] border-collapse text-left">
              <thead className="bg-blue-50 text-[10px] font-bold uppercase tracking-wider text-blue-800">
                <tr>
                  {['Order', 'Client and Batch', 'Operator', 'Status', 'Progress', 'Deadline', 'Action'].map((label) => <th key={label} className="px-3 py-2.5">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-50">
                {loading && orders.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-[var(--text)]">Loading orders…</td></tr>
                ) : visibleOrders.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-[var(--text)]">No active orders.</td></tr>
                ) : visibleOrders.map((order) => {
                  const status = statusPresentation(order)
                  const total = Math.max(order.student_count, 0)
                  const processed = order.processed_count ?? 0
                  const progress = total ? Math.min(100, Math.round((processed / total) * 100)) : 0
                  const overdue = order.deadline && dateAtLocalMidnight(order.deadline) < today
                  return (
                    <tr key={order.id} className="hover:bg-blue-50/40">
                      <td className="whitespace-nowrap px-3 py-3 text-xs font-bold text-blue-700">#{order.id}</td>
                      <td className="max-w-[220px] px-3 py-3">
                        <p className="truncate text-sm font-semibold text-[var(--text-h)]">{order.institution__name || order.school_name}</p>
                        <p className="truncate text-xs text-[var(--text)]">{order.batch_name}</p>
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--text)]">{order.assigned_operator__username || <span className="italic opacity-70">Unassigned</span>}</td>
                      <td className="px-3 py-3"><span className={cn('whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-bold uppercase', status.className)}>{status.label}</span></td>
                      <td className="min-w-[150px] px-3 py-3">
                        <div className="h-1.5 overflow-hidden rounded-full bg-blue-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${progress}%` }} /></div>
                        <p className="mt-1 text-xs text-[var(--text)]">{processed.toLocaleString()} / {total.toLocaleString()} processed</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--text)]">
                        {formatDate(order.deadline)} {overdue && <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700">Overdue</span>}
                      </td>
                      <td className="px-3 py-3"><button type="button" onClick={() => navigate('/admin/orders')} className="rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">View</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-100 px-4 py-3 text-xs text-[var(--text)]">
          <span>Showing {activeOrders.length ? (activePage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(activePage * PAGE_SIZE, activeOrders.length)} of {activeOrders.length} active orders</span>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous page" disabled={activePage <= 1} onClick={() => setActivePage((page) => Math.max(1, page - 1))} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft size={13} /></button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
              <button key={page} type="button" aria-current={activePage === page ? 'page' : undefined} onClick={() => setActivePage(page)} className={cn('min-w-8 rounded-md border px-2.5 py-1.5 font-semibold', activePage === page ? 'border-blue-600 bg-blue-600 text-white' : 'border-[var(--border)] text-[var(--text)] hover:bg-blue-50')}>{page}</button>
            ))}
            <button type="button" aria-label="Next page" disabled={activePage >= pageCount} onClick={() => setActivePage((page) => Math.min(pageCount, page + 1))} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-40"><ArrowRight size={13} /></button>
          </div>
        </div>
      </section>
    </div>
  )
}
