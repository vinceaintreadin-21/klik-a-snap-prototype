import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid, List, MoreHorizontal, SlidersHorizontal, UserPlus, X } from 'lucide-react'
import { useAdminOrders } from '../../hooks/useAdminOrders'
import { useInstitutions } from '../../hooks/useInstitutions'
import type { AdminOrder, OrderFilters } from '../../hooks/useAdminOrders'
import AdminOrderTable from '../../components/admin-orders/AdminOrderTable'
import AdminOrderStatusBadge from '../../components/admin-orders/AdminOrderStatusBadge'
import AssignOperatorModal from '../../components/admin-orders/AssignOperatorModal'
import OverrideStatusModal from '../../components/admin-orders/OverrideStatusModal'
import { cn } from '../../lib/utils'

const PAGE_SIZE = 8
const ORDER_STATUSES = ['PENDING', 'PROCESSING', 'PROOFING', 'APPROVED', 'PRINTING', 'COMPLETED', 'CANCELLED', 'FAILED']

function OrderGridCard({ order, selected, onToggle, onAssign, onOverride, onView }: {
  order: AdminOrder; selected: boolean; onToggle: () => void
  onAssign: (order: AdminOrder) => void; onOverride: (order: AdminOrder) => void; onView: (order: AdminOrder) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const processed = order.processed_count ?? 0
  const progress = order.student_count ? Math.min(100, Math.round(processed / order.student_count * 100)) : 0
  const deadline = order.deadline?.slice(0, 10) ?? ''
  const deadlineDate = deadline ? new Date(`${deadline}T12:00:00`) : null
  const deadlineLabel = deadlineDate
    ? deadlineDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Not set'
  const daysUntilDeadline = deadlineDate ? Math.ceil((deadlineDate.getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000) : null
  const isOverdue = daysUntilDeadline !== null && daysUntilDeadline < 0 && !['COMPLETED', 'CANCELLED'].includes(order.status)
  const isDueSoon = daysUntilDeadline !== null && daysUntilDeadline >= 0 && daysUntilDeadline <= 2

  return (
    <article className={cn('overflow-visible rounded-lg border bg-white shadow-sm transition-shadow hover:shadow-md', selected ? 'border-violet-400 ring-2 ring-violet-100' : 'border-slate-200')}>
      <div className="flex h-10 items-center justify-between gap-2 rounded-t-lg bg-violet-100 px-3">
        <div className="flex min-w-0 items-center gap-2"><input aria-label={`Select order ${order.id}`} type="checkbox" checked={selected} onChange={onToggle} className="h-3.5 w-3.5 accent-violet-600" /><button onClick={() => onView(order)} className="text-xs font-bold text-violet-800 hover:underline">#{order.id}</button></div>
        <AdminOrderStatusBadge status={order.status} manualReviewCount={order.manual_review_count} hasLayout={order.has_layout} compact />
      </div>
      <div className="p-3">
        <div className="min-h-[42px]">
          <p className="truncate text-sm font-bold leading-5 text-slate-800" title={order.institution__name}>{order.institution__name || 'Client'}</p>
          <p className="line-clamp-2 text-xs leading-4 text-slate-500" title={`${order.batch_name}${order.school_name ? ` · ${order.school_name}` : ''}`}>{order.batch_name}{order.school_name ? ` · ${order.school_name}` : ''}</p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
          <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Operator</p><p className="mt-1 flex min-w-0 items-center gap-1.5 truncate text-xs font-medium text-slate-700"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-700">{order.assigned_operator__username?.slice(0, 1).toUpperCase() ?? '—'}</span>{order.assigned_operator__username ?? 'Unassigned'}</p></div>
          <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Deadline</p><p className={cn('mt-1 truncate text-xs font-semibold', isOverdue ? 'text-red-600' : 'text-slate-700')}>{deadlineLabel}</p>{(isOverdue || isDueSoon) && <span className={cn('text-[9px] font-bold uppercase', isOverdue ? 'text-red-600' : 'text-amber-600')}>{isOverdue ? 'Overdue' : 'Due soon'}</span>}</div>
        </div>

        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="mb-1.5 flex items-center justify-between"><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Progress</span><span className="text-xs font-bold text-violet-700">{progress}%</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-violet-100" role="progressbar" aria-label={`${processed} of ${order.student_count} subjects processed`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${progress}%` }} /></div>
          <p className="mt-1 truncate text-[10px] text-slate-500">{processed.toLocaleString()} of {order.student_count.toLocaleString()} subjects processed</p>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button onClick={() => onView(order)} className="h-7 flex-1 rounded-md bg-violet-600 px-2 text-[9px] font-bold text-white hover:bg-violet-700">View Order</button>
          <div className="relative">
            <button aria-label={`More actions for order ${order.id}`} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"><MoreHorizontal size={13} /></button>
            {menuOpen && <><button aria-label="Close actions menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} /><div className="absolute bottom-8 right-0 z-20 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"><button onClick={() => { setMenuOpen(false); onAssign(order) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-slate-700 hover:bg-slate-50"><UserPlus size={12} />Assign Operator</button><button onClick={() => { setMenuOpen(false); onOverride(order) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-red-600 hover:bg-red-50"><SlidersHorizontal size={12} />Override Status</button></div></>}
          </div>
        </div>
      </div>
    </article>
  )
}

function OrderDetailsModal({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="presentation">
      <button aria-label="Close order details" className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-labelledby="order-details-title" className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Order #{order.id}</p><h2 id="order-details-title" className="mt-1 text-xl font-bold text-slate-900">{order.batch_name}</h2><p className="mt-1 text-sm text-slate-500">{order.institution__name} · {order.school_name}</p></div><button aria-label="Close" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={17} /></button></div>
        <div className="mt-5 flex items-center justify-between rounded-xl bg-slate-50 p-4"><span className="text-sm text-slate-600">Current status</span><AdminOrderStatusBadge status={order.status} /></div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div className="rounded-xl border border-slate-100 p-3"><dt className="text-xs text-slate-500">Client</dt><dd className="mt-1 font-medium text-slate-800">{order.institution__name}</dd></div><div className="rounded-xl border border-slate-100 p-3"><dt className="text-xs text-slate-500">Operator</dt><dd className="mt-1 font-medium text-slate-800">{order.assigned_operator__username ?? 'Unassigned'}</dd></div><div className="rounded-xl border border-slate-100 p-3"><dt className="text-xs text-slate-500">Subjects processed</dt><dd className="mt-1 font-medium text-slate-800">{(order.processed_count ?? 0).toLocaleString()} / {order.student_count.toLocaleString()}</dd></div><div className="rounded-xl border border-slate-100 p-3"><dt className="text-xs text-slate-500">Deadline</dt><dd className="mt-1 font-medium text-slate-800">{order.deadline ? new Date(`${order.deadline.slice(0, 10)}T12:00:00`).toLocaleDateString() : 'Not set'}</dd></div></dl>
        <div className="mt-6 flex justify-end"><button onClick={onClose} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">Close</button></div>
      </section>
    </div>
  )
}

const AdminOrders = () => {
  const { orders, loading, error, refetch } = useAdminOrders()
  const { institutions } = useInstitutions()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [institutionId, setInstitutionId] = useState('')
  const [deadlineFrom, setDeadlineFrom] = useState('')
  const [deadlineTo, setDeadlineTo] = useState('')
  const [applied, setApplied] = useState<OrderFilters>({})
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [assignOrder, setAssignOrder] = useState<AdminOrder | null>(null)
  const [overrideOrder, setOverrideOrder] = useState<AdminOrder | null>(null)
  const [viewOrder, setViewOrder] = useState<AdminOrder | null>(null)

  const filtered = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase()
    return orders.filter((order) => {
      const queryMatch = !q || [String(order.id), order.institution__name, order.school_name, order.batch_name, order.assigned_operator__username]
        .some((value) => value?.toLowerCase().includes(q))
      const statusMatch = !applied.status || order.status === applied.status
      const clientMatch = !applied.institution_id || String(order.institution_id) === applied.institution_id
      const deadline = order.deadline?.slice(0, 10) ?? ''
      const fromMatch = !applied.date_from || (deadline && deadline >= applied.date_from)
      const toMatch = !applied.date_to || (deadline && deadline <= applied.date_to)
      return queryMatch && statusMatch && clientMatch && fromMatch && toMatch
    })
  }, [orders, applied, appliedSearch])

  useEffect(() => { setPage(1) }, [applied, appliedSearch])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageOrders = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const clearFilters = () => { setSearch(''); setStatus(''); setInstitutionId(''); setDeadlineFrom(''); setDeadlineTo(''); setApplied({}); setAppliedSearch('') }
  const applyFilters = () => {
    setApplied({ status: status || undefined, institution_id: institutionId || undefined, date_from: deadlineFrom || undefined, date_to: deadlineTo || undefined })
    setAppliedSearch(search)
  }
  const toggleRow = (id: number) => setSelected((current) => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next })
  const toggleAll = () => setSelected((current) => pageOrders.every((order) => current.has(order.id)) ? new Set() : new Set([...current, ...pageOrders.map((order) => order.id)]))

  return (
    <main className="flex min-w-0 flex-col gap-4 pb-6">
      <header className="flex items-center justify-between gap-4">
        <div><div className="flex items-center gap-2"><h1 className="text-2xl font-bold tracking-tight text-slate-900">Orders</h1><span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">{filtered.length} total</span></div></div>
        <div className="flex items-center rounded-lg border border-slate-200 bg-white p-1 shadow-sm"><button aria-label="List view" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} className={cn('rounded p-1.5', viewMode === 'list' ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-slate-50')}><List size={14} /></button><button aria-label="Grid view" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')} className={cn('rounded p-1.5', viewMode === 'grid' ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-slate-50')}><LayoutGrid size={14} /></button></div>
      </header>

      <section aria-label="Order filters" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
        <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') applyFilters() }} placeholder="Search orders…" aria-label="Search orders" className="h-8 min-w-[180px] flex-1 rounded-md border border-slate-200 px-2.5 text-[11px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
        <select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)} className="h-8 min-w-[112px] rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-violet-400"><option value="">Status: All</option>{ORDER_STATUSES.map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select>
        <select aria-label="Filter by client" value={institutionId} onChange={(event) => setInstitutionId(event.target.value)} className="h-8 min-w-[115px] max-w-[190px] rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-violet-400"><option value="">Client: All</option>{institutions.map((institution) => <option key={institution.id} value={String(institution.id)}>{institution.name}</option>)}</select>
        <div className="flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2"><input type="date" value={deadlineFrom} onChange={(event) => setDeadlineFrom(event.target.value)} aria-label="Deadline from" className="w-[118px] bg-transparent text-[10px] text-slate-600 outline-none" /><span className="text-slate-300">–</span><input type="date" value={deadlineTo} onChange={(event) => setDeadlineTo(event.target.value)} aria-label="Deadline to" className="w-[118px] bg-transparent text-[10px] text-slate-600 outline-none" /></div>
        <button onClick={applyFilters} className="h-8 rounded-md bg-violet-600 px-3 text-[11px] font-semibold text-white hover:bg-violet-700">Apply</button>
        <button onClick={clearFilters} className="h-8 rounded-md border border-slate-200 px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50">Clear</button>
      </section>

      {viewMode === 'list' ? (
        <AdminOrderTable orders={pageOrders} loading={loading} error={error} onRefetch={refetch} selected={selected} onToggleRow={toggleRow} onToggleAll={toggleAll} onClearSelection={() => setSelected(new Set())} onViewOrder={setViewOrder} />
      ) : loading ? <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">Loading orders…</div>
        : error ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
          : pageOrders.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{pageOrders.map((order) => <OrderGridCard key={order.id} order={order} selected={selected.has(order.id)} onToggle={() => toggleRow(order.id)} onAssign={setAssignOrder} onOverride={setOverrideOrder} onView={setViewOrder} />)}</div>
            : <div className="rounded-xl border border-slate-200 bg-white py-14 text-center text-sm text-slate-500">No orders match your filters.</div>}

      <footer className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500"><span>Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} orders</span><nav aria-label="Order pages" className="flex items-center gap-1"><button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 disabled:opacity-40"><ChevronLeft size={13} /></button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} className={cn('min-w-7 rounded-md border px-2 py-1 text-[11px]', page === number ? 'border-violet-600 bg-violet-600 font-semibold text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>{number}</button>)}<button aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="rounded-md border border-slate-200 bg-white px-2 py-1.5 disabled:opacity-40"><ChevronRight size={13} /></button></nav></footer>

      {assignOrder && <AssignOperatorModal order={assignOrder} onClose={() => setAssignOrder(null)} onSuccess={() => { setAssignOrder(null); refetch() }} />}
      {overrideOrder && <OverrideStatusModal order={overrideOrder} onClose={() => setOverrideOrder(null)} onSuccess={() => { setOverrideOrder(null); refetch() }} />}
      {viewOrder && <OrderDetailsModal order={viewOrder} onClose={() => setViewOrder(null)} />}
    </main>
  )
}

export default AdminOrders
