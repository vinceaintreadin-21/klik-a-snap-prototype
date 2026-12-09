import { useState } from 'react'
import { MoreHorizontal, UserPlus, X, TriangleAlert } from 'lucide-react'
import AssignOperatorModal from './AssignOperatorModal'
import OverrideStatusModal from './OverrideStatusModal'
import AdminOrderStatusBadge from './AdminOrderStatusBadge'
import type { AdminOrder } from '../../hooks/useAdminOrders'
import { cn } from '../../lib/utils'

interface Props {
  orders: AdminOrder[]
  loading: boolean
  error: string | null
  onRefetch: () => void
  selected: Set<number>
  onToggleRow: (id: number) => void
  onToggleAll: () => void
  onClearSelection: () => void
  onViewOrder: (order: AdminOrder) => void
}

const dateLabel = (date: string | null) => date
  ? new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  : 'No deadline'

function ProgressCell({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.min(100, Math.round((done / total) * 100))
  return (
    <div className="w-[112px]">
      <div className="mb-1 text-[10px] leading-3 text-slate-500 tabular-nums">{done.toLocaleString()} / {total.toLocaleString()} subjects</div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${done} of ${total} subjects processed`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

const AdminOrderTable = ({
  orders, loading, error, onRefetch,
  selected, onToggleRow, onToggleAll, onClearSelection, onViewOrder,
}: Props) => {
  const [assignOrder, setAssignOrder] = useState<AdminOrder | null>(null)
  const [overrideOrder, setOverrideOrder] = useState<AdminOrder | null>(null)
  const [openMenu, setOpenMenu] = useState<number | null>(null)
  const allSelected = orders.length > 0 && orders.every((order) => selected.has(order.id))

  if (loading) return <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">Loading orders…</div>
  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">{error}</div>

  return (
    <>
      <div className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-sm">
        {selected.size > 0 && (
          <div className="flex items-center justify-between bg-violet-600 px-5 py-3 text-sm text-white">
            <span className="font-medium">{selected.size} selected</span>
            <button onClick={onClearSelection} aria-label="Clear selection" className="rounded p-1 hover:bg-white/15"><X size={15} /></button>
          </div>
        )}
        {orders.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-500">No orders match your filters.</div>
        ) : (
          <div className="overflow-x-auto rounded-xl">
            <table className="w-full min-w-[850px] border-collapse text-left">
              <thead>
                <tr className="border-b border-purple-100 bg-purple-50">
                  <th className="w-10 px-3 py-3"><input aria-label="Select all orders" type="checkbox" checked={allSelected} onChange={onToggleAll} className="h-4 w-4 accent-violet-600" /></th>
                  {['Order', 'Client and batch', 'Operator', 'Status', 'Progress', 'Deadline', 'Action'].map((heading) => (
                    <th key={heading} className="whitespace-nowrap px-3 py-3 text-[10px] font-bold uppercase tracking-[.08em] text-purple-800">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const initials = order.assigned_operator__username?.slice(0, 1).toUpperCase() || '—'
                  return (
                    <tr key={order.id} className={cn('border-b border-purple-50 last:border-0 hover:bg-purple-50/40', selected.has(order.id) && 'bg-violet-50/50')}>
                      <td className="px-3 py-3"><input aria-label={`Select order ${order.id}`} type="checkbox" checked={selected.has(order.id)} onChange={() => onToggleRow(order.id)} className="h-4 w-4 accent-violet-600" /></td>
                      <td className="px-3 py-3"><button onClick={() => onViewOrder(order)} className="text-xs font-bold text-violet-700 hover:underline">#{order.id}</button></td>
                      <td className="max-w-[250px] px-3 py-3">
                        <div className="truncate text-xs font-semibold text-slate-800">{order.institution__name || 'Client'}</div>
                        <div className="truncate text-[11px] leading-4 text-slate-500">{order.batch_name}{order.school_name ? ` · ${order.school_name}` : ''}</div>
                      </td>
                      <td className="px-3 py-3">
                        {order.assigned_operator__username ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-700"><span className="flex size-6 items-center justify-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-700">{initials}</span>{order.assigned_operator__username}</span> : <span className="text-xs italic text-slate-400">Unassigned</span>}
                      </td>
                      <td className="px-3 py-3"><AdminOrderStatusBadge status={order.status} manualReviewCount={order.manual_review_count} hasLayout={order.has_layout} /></td>
                      <td className="px-3 py-3"><ProgressCell done={order.processed_count ?? 0} total={order.student_count} /></td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{dateLabel(order.deadline)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => onViewOrder(order)} className="whitespace-nowrap rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-violet-700">View Order</button>
                          <div className="relative">
                            <button aria-label={`More actions for order ${order.id}`} aria-expanded={openMenu === order.id} onClick={() => setOpenMenu(openMenu === order.id ? null : order.id)} className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"><MoreHorizontal size={13} /></button>
                            {openMenu === order.id && <>
                              <button aria-label="Close actions menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpenMenu(null)} />
                              <div className="absolute right-0 top-8 z-20 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                                <button onClick={() => { setOpenMenu(null); setAssignOrder(order) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"><UserPlus size={13} /> Assign Operator</button>
                                <button onClick={() => { setOpenMenu(null); setOverrideOrder(order) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-red-500 hover:bg-slate-50"><TriangleAlert size={13} color='red'/> Override Status</button>
                              </div>
                            </>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {assignOrder && <AssignOperatorModal order={assignOrder} onClose={() => setAssignOrder(null)} onSuccess={() => { setAssignOrder(null); onRefetch() }} />}
      {overrideOrder && <OverrideStatusModal order={overrideOrder} onClose={() => setOverrideOrder(null)} onSuccess={() => { setOverrideOrder(null); onRefetch() }} />}
    </>
  )
}

export default AdminOrderTable
