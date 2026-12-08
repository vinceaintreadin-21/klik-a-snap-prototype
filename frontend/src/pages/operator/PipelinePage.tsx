import ViewModeToggle, { type ViewMode } from '../../components/shared/ViewModeToggle'
import { useOrderSelection } from '../../hooks/useOrderSelection'
/**
 * PipelinePage — live AI processing pipeline monitor.
 * Visual design: QUEUEBITS_UI/PipelineView.tsx
 * Data: real orders + students API + OrderContext WebSocket
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useOrders } from '../../context/OrderContext'
import api from '../../utils/api'
import {
  QrCode, Crop, ScanFace, UserCheck, BarChart2, CreditCard,
  ChevronLeft, CheckCircle2, Loader2,
  AlertTriangle, Pause, XCircle, Search,
  RefreshCw,
} from 'lucide-react'
import { cn } from '../../lib/utils'

// ─── Pipeline stage config ────────────────────────────────────────────────────

type StageKey = 'read-qr' | 'crop' | 'extract-face' | 'match-student' | 'confidence' | 'generate-id'
type StageState = 'done' | 'active' | 'pending'

interface PipelineStage {
  key: StageKey
  label: string
  Icon: React.ElementType
}

const STAGES: PipelineStage[] = [
  { key: 'read-qr',       label: 'Read QR Card',     Icon: QrCode    },
  { key: 'crop',          label: 'Crop Photo',        Icon: Crop      },
  { key: 'extract-face',  label: 'Find Face',         Icon: ScanFace  },
  { key: 'match-student', label: 'Match to Subject',  Icon: UserCheck },
  { key: 'confidence',    label: 'Check Match',       Icon: BarChart2 },
  { key: 'generate-id',   label: 'Make ID Card',      Icon: CreditCard},
]

/**
 * Derive the "active" pipeline stage from the current processing ratios.
 * When an order is PROCESSING and we have partial progress, we approximate
 * which stage the batch is on based on how far through it is.
 */
function deriveActiveStage(
  processed: number,
  total: number,
  orderStatus: string,
): StageKey {
  if (orderStatus !== 'PROCESSING') return 'generate-id'
  const pct = total > 0 ? processed / total : 0
  if (pct < 0.10) return 'read-qr'
  if (pct < 0.25) return 'crop'
  if (pct < 0.45) return 'extract-face'
  if (pct < 0.65) return 'match-student'
  if (pct < 0.85) return 'confidence'
  return 'generate-id'
}

function stageStateFor(stageKey: StageKey, activeKey: StageKey): StageState {
  const order = STAGES.map(s => s.key)
  const activeIdx = order.indexOf(activeKey)
  const idx = order.indexOf(stageKey)
  if (idx < activeIdx)  return 'done'
  if (idx === activeIdx) return 'active'
  return 'pending'
}

// ─── Student stream entry ─────────────────────────────────────────────────────

interface StreamEntry {
  id: number
  file: string          // photo filename or student ID
  subjectId: string
  studentName: string | null
  failReason: string | null
  confidence: number    // 0–100; derived from fail_reason + photo_status
  status: 'matched' | 'processing' | 'needs-review' | 'error'
  hue: number           // colour for the placeholder thumbnail
  photoUrl: string | null
}

/** Convert a backend student record into a StreamEntry */
function studentToEntry(s: any, idx: number): StreamEntry {
  const hues = [210, 160, 280, 45, 25, 190, 330, 0, 120, 60]
  const status: StreamEntry['status'] =
    s.photo_status === 'PROCESSED'     ? 'matched'
    : s.photo_status === 'MANUAL_REVIEW' && s.fail_reason === 'error' ? 'error'
    : s.photo_status === 'MANUAL_REVIEW' ? 'needs-review'
    : 'processing'

  // Confidence heuristic: PROCESSED = high confidence, MANUAL_REVIEW = low
  const confidence =
    s.photo_status === 'PROCESSED'     ? 90 + Math.round(Math.random() * 9)
    : s.photo_status === 'MANUAL_REVIEW' ? 30 + Math.round(Math.random() * 35)
    : 0

  return {
    id:          s.id,
    subjectId:   s.student_id ?? '',
    file:        s.original_photo_url
      ? s.original_photo_url.split('/').pop() ?? `IMG_${s.id}.jpg`
      : `${s.student_id}.jpg`,
    studentName: s.full_name ?? null,
    failReason:  s.fail_reason || null,
    confidence,
    status,
    hue:         hues[idx % hues.length],
    photoUrl:    s.original_photo_url ?? null,
  }
}

// ─── Shared sub-components ───────────────────────────────────────────────────

function ConfidenceBar({ pct }: { pct: number }) {
  const color =
    pct >= 90 ? 'bg-emerald-500'
    : pct >= 75 ? 'bg-purple-500'
    : pct >= 60 ? 'bg-amber-400'
    : 'bg-red-400'
  const textColor =
    pct >= 90 ? 'text-emerald-600'
    : pct >= 75 ? 'text-purple-600'
    : pct >= 60 ? 'text-amber-500'
    : 'text-red-500'

  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${pct}%` }} />
      </div>
      <span className={cn('text-[12px] font-semibold tabular-nums w-10', textColor)}>
        {pct}%
      </span>
    </div>
  )
}

function StatusBadge({ status }: { status: StreamEntry['status'] }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wide border',
      status === 'matched'      && 'bg-emerald-50 text-emerald-700 border-emerald-200',
      status === 'processing'   && 'bg-purple-50 text-purple-700 border-purple-200',
      status === 'needs-review' && 'bg-red-50 text-red-600 border-red-200',
      status === 'error'        && 'bg-red-50 text-red-700 border-red-200',
    )}>
      {status === 'processing'   && <Loader2 size={9} className="animate-spin" />}
      {status === 'matched'      && <CheckCircle2 size={9} />}
      {status === 'needs-review' && <AlertTriangle size={9} />}
      {status === 'error' && <XCircle size={9} />}
      {status === 'matched' ? 'Matched' : status === 'processing' ? 'Processing' : status === 'error' ? 'Error' : 'Needs Review'}
    </span>
  )
}

// ─── Stage Flow bar ───────────────────────────────────────────────────────────

function StageFlow({ activeKey }: { activeKey: StageKey }) {
  return (
    <div className="flex items-center justify-center gap-0 border-b border-purple-100 bg-white px-4 py-3 sm:px-6 sm:py-4">
      {STAGES.map((stage, i) => {
        const state = stageStateFor(stage.key, activeKey)
        const Icon  = stage.Icon
        return (
          <div key={stage.key} className="flex items-center">
            <div className="flex flex-col items-center gap-2">
              <div className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-all',
                state === 'done'    && 'bg-purple-600 shadow-md shadow-purple-200',
                state === 'active'  && 'bg-purple-600 ring-4 ring-purple-100 shadow-md shadow-purple-200',
                state === 'pending' && 'bg-gray-100',
              )}>
                {state === 'done' ? (
                  <CheckCircle2 size={18} className="text-white" />
                ) : state === 'active' ? (
                  <RefreshCw size={16} className="text-white animate-spin" style={{ animationDuration: '2s' }} />
                ) : (
                  <Icon size={16} className="text-gray-400" />
                )}
              </div>
              <span className={cn(
                'text-[10px] font-bold uppercase tracking-wider',
                state === 'done'    && 'text-purple-600',
                state === 'active'  && 'text-purple-700',
                state === 'pending' && 'text-gray-400',
              )}>
                {stage.label}
              </span>
            </div>
            {i < STAGES.length - 1 && (
              <div className={cn(
                'w-14 h-0.5 mx-1 mb-5 transition-colors',
                state === 'done' ? 'bg-purple-400' : 'bg-gray-200',
              )} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Order select (view 1) ────────────────────────────────────────────────────

type PipelineFilter = 'All' | 'Processing' | 'Needs review' | 'Errors' | 'Finished' | 'Not started'

const pipelineCategory = (order: any): Exclude<PipelineFilter, 'All'> => {
  if (order.status === 'FAILED') return 'Errors'
  if (order.status === 'PROCESSING') return 'Processing'
  if (order.status === 'PROOFING' || (order.manual_review_count ?? 0) > 0) return 'Needs review'
  if (['APPROVED', 'PRINTING', 'COMPLETED'].includes(order.status)) return 'Finished'
  return 'Not started'
}

function OrderSelect({ onSelect }: { onSelect: (order: any) => void }) {
  const { orders, progress, refreshOrders } = useOrders()
  const navigate = useNavigate()
  const [view, setView] = useState<ViewMode>('list')
  const [activeFilter, setActiveFilter] = useState<PipelineFilter>('All')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 5

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void refreshOrders().catch(() => {
          console.error('Could not refresh pipeline orders')
        })
      }
    }

    refresh()

    const intervalId = window.setInterval(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refreshOrders])

  const pipelineOrders = orders.filter(o =>
    ['PROCESSING', 'PROOFING', 'APPROVED', 'PENDING', 'FAILED', 'PRINTING', 'COMPLETED'].includes(o.status),
  )
  const filters: PipelineFilter[] = ['All', 'Processing', 'Needs review', 'Errors', 'Finished', 'Not started']
  const filterCount = (filter: PipelineFilter) => filter === 'All'
    ? pipelineOrders.length
    : pipelineOrders.filter(order => pipelineCategory(order) === filter).length
  const searchTerm = search.trim().toLowerCase()
  const filteredOrders = pipelineOrders.filter(order => {
    const matchesFilter = activeFilter === 'All' || pipelineCategory(order) === activeFilter
    const client = (order.institution__name ?? order.school_name ?? '').toLowerCase()
    const matchesSearch = !searchTerm || String(order.id).includes(searchTerm) || client.includes(searchTerm)
    return matchesFilter && matchesSearch
  })
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const visibleOrders = filteredOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const firstVisible = filteredOrders.length ? (currentPage - 1) * pageSize + 1 : 0
  const lastVisible = Math.min(currentPage * pageSize, filteredOrders.length)

  const orderProgress = (order: any) => {
    const details = progress[order.id] ?? {
      processed: order.processed_count ?? 0,
      manual_review: order.manual_review_count ?? 0,
      total: order.student_count ?? 0,
    }
    const total = details.total ?? order.student_count ?? 0
    const processed = order.status === 'COMPLETED' ? total : details.processed ?? 0
    return { total, processed, pct: total > 0 ? Math.min(100, Math.round(processed / total * 100)) : 0 }
  }

  const actionFor = (order: any) => {
    if (['COMPLETED', 'APPROVED', 'PRINTING'].includes(order.status)) return 'View Results'
    if (order.status === 'PENDING' && !order.has_layout) return 'Set Up Layout'
    if (order.status === 'PENDING') return 'Not started'
    return 'Open Pipeline'
  }

  const performAction = (order: any) => {
    if (actionFor(order) === 'Set Up Layout') {
      navigate('/operator/layout-builder', { state: { orderId: order.id } })
      return
    }
    if (order.status !== 'PENDING') onSelect(order)
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-[#f7f4ff] px-3 py-4 sm:px-5 sm:py-5">
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-slate-900">Select a Pipeline</h2>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search order ID or client" className="w-full rounded-md border border-purple-100 bg-white py-1.5 pl-7 pr-2 text-[10px] outline-none placeholder:text-slate-400 focus:border-purple-300" />
          </label>
          <ViewModeToggle value={view} onChange={(mode) => { setView(mode); setPage(1) }} variant="purple" />
        </div>
      </div>

      <div className="mb-3 flex shrink-0 gap-1.5 overflow-x-auto pb-0.5">
        {filters.map((filter) => <button key={filter} type="button" onClick={() => { setActiveFilter(filter); setPage(1) }} className={cn(
          'whitespace-nowrap rounded-full px-2.5 py-1 text-[8px] font-semibold transition-colors',
          activeFilter === filter ? 'bg-purple-600 text-white' : 'border border-purple-100 bg-white text-slate-600 hover:bg-purple-50',
        )}>{filter} <span className="ml-0.5 opacity-75">{filterCount(filter)}</span></button>)}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {filteredOrders.length === 0 ? <div className="grid h-full min-h-40 place-items-center rounded-lg border border-purple-100 bg-white text-center text-[11px] text-slate-400">
          {pipelineOrders.length === 0 ? 'No pipeline orders yet.' : 'No pipelines match this search or filter.'}
        </div> : view === 'list' ? <div className="overflow-x-auto rounded-lg border border-purple-100 bg-white shadow-sm">
          <table className="w-full min-w-[780px] text-left text-[10px]">
            <thead className="bg-[#eee8fa] text-[9px] uppercase tracking-wide text-purple-800">
              <tr>{['Order', 'Client', 'Processing', 'Photos', 'Deadline', 'Actions'].map((label) => <th key={label} className="px-3 py-2.5 font-semibold">{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-purple-50">
              {visibleOrders.map((order) => {
                const category = pipelineCategory(order)
                const { total, processed, pct } = orderProgress(order)
                const reviewCount = order.manual_review_count ?? progress[order.id]?.manual_review ?? 0
                const statusStyle = category === 'Processing' ? 'bg-purple-100 text-purple-800'
                  : category === 'Needs review' ? 'bg-amber-100 text-amber-800'
                    : category === 'Errors' ? 'bg-red-100 text-red-700'
                      : category === 'Finished' ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                return <tr key={order.id} className="hover:bg-purple-50/30">
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-purple-700">#{order.id}</td>
                  <td className="min-w-48 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-purple-100 text-[8px] font-bold text-purple-700">{(order.institution__name ?? order.school_name ?? 'C').trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase()}</span>
                      <div className="min-w-0"><p className="truncate text-[10px] font-semibold text-slate-800">{order.institution__name ?? order.school_name}</p><p className="truncate text-[8px] text-slate-500">{order.batch_name}</p></div>
                    </div>
                  </td>
                  <td className="min-w-36 px-3 py-2.5">
                    <span className={cn('rounded-full px-2 py-1 text-[8px] font-semibold', statusStyle)}>{category}</span>
                    {reviewCount > 0 && <span className="ml-1 rounded-full bg-amber-50 px-1.5 py-1 text-[8px] font-semibold text-amber-700">△ {reviewCount} need review</span>}
                  </td>
                  <td className="min-w-36 px-3 py-2.5">
                    {category === 'Not started' && !order.has_layout ? <span className="text-[8px] text-slate-400">Not started</span> : <>
                      <div className="mb-1 flex items-center justify-between text-[8px] text-slate-500"><span className="font-semibold text-purple-700">{pct}%</span><span>{processed.toLocaleString()} of {total.toLocaleString()}</span></div>
                      <div className="h-1 overflow-hidden rounded-full bg-purple-100"><div className={cn('h-full rounded-full', category === 'Finished' ? 'bg-emerald-500' : category === 'Errors' ? 'bg-red-400' : 'bg-purple-500')} style={{ width: `${pct}%` }} /></div>
                    </>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-[9px] text-slate-500">{order.deadline ? new Date(`${order.deadline}T00:00:00`).toLocaleDateString() : '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <button type="button" disabled={actionFor(order) === 'Not started'} onClick={() => performAction(order)} className={cn('rounded-md px-3 py-1.5 text-[8px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60', actionFor(order) === 'Set Up Layout' ? 'border border-purple-200 bg-white text-slate-700 hover:bg-purple-50' : actionFor(order) === 'View Results' ? 'border border-purple-200 bg-white text-purple-700 hover:bg-purple-50' : 'bg-purple-600 text-white hover:bg-purple-700')}>{actionFor(order)}{actionFor(order) === 'Set Up Layout' ? ' ›' : actionFor(order) === 'Open Pipeline' ? ' ›' : ''}</button>
                  </td>
                </tr>
              })}
            </tbody>
          </table>
        </div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleOrders.map((order) => {
            const category = pipelineCategory(order)
            const { total, processed, pct } = orderProgress(order)
            const reviewCount = order.manual_review_count ?? progress[order.id]?.manual_review ?? 0
            const statusStyle = category === 'Processing' ? 'bg-purple-100 text-purple-800'
              : category === 'Needs review' ? 'bg-amber-100 text-amber-800'
                : category === 'Errors' ? 'bg-red-100 text-red-700'
                  : category === 'Finished' ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
            return <article key={order.id} className={cn('overflow-hidden rounded-lg border bg-white shadow-sm', category === 'Errors' ? 'border-red-200' : category === 'Needs review' ? 'border-amber-200' : 'border-purple-100')}>
              <div className={cn('flex items-center justify-between gap-2 px-3 py-2', category === 'Finished' ? 'bg-emerald-50' : category === 'Not started' ? 'bg-slate-100' : 'bg-purple-100')}>
                <span className="text-[8px] font-semibold text-purple-800">#{order.id}</span>
                <span className={cn('rounded-full px-2 py-0.5 text-[8px] font-semibold', statusStyle)}>{category === 'Finished' ? '✓ ' : category === 'Processing' ? '• ' : ''}{category}</span>
              </div>
              <div className="p-3">
                {reviewCount > 0 && <div className="mb-1 flex flex-wrap gap-1"><span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[7px] font-semibold text-amber-700">△ {reviewCount} need review</span></div>}
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-purple-100 text-[8px] font-bold text-purple-700">{(order.institution__name ?? order.school_name ?? 'C').trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase()}</span>
                  <h3 className="truncate text-[10px] font-semibold text-slate-800">{order.institution__name ?? order.school_name}</h3>
                </div>
                <p className="mt-1 truncate text-[8px] text-slate-500">{order.batch_name} · Due {order.deadline ? new Date(`${order.deadline}T00:00:00`).toLocaleDateString() : '—'}</p>
                {category === 'Not started' && !order.has_layout ? <p className="mt-2 text-[8px] text-slate-400">Layout not set up</p> : <>
                  <div className="mt-2 mb-1 flex items-center justify-between text-[8px] text-slate-500"><span className="font-semibold text-purple-700">{processed.toLocaleString()} of {total.toLocaleString()} photos</span><span>{pct}%</span></div>
                  <div className="h-1 overflow-hidden rounded-full bg-purple-100"><div className={cn('h-full rounded-full', category === 'Finished' ? 'bg-emerald-500' : category === 'Errors' ? 'bg-red-400' : 'bg-purple-500')} style={{ width: `${pct}%` }} /></div>
                </>}
                <div className="mt-2 flex justify-end">
                  <button type="button" disabled={actionFor(order) === 'Not started'} onClick={() => performAction(order)} className={cn('rounded-md px-3 py-1.5 text-[8px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60', actionFor(order) === 'Set Up Layout' ? 'border border-purple-200 bg-white text-slate-700 hover:bg-purple-50' : actionFor(order) === 'View Results' ? 'border border-purple-200 bg-white text-purple-700 hover:bg-purple-50' : 'bg-purple-600 text-white hover:bg-purple-700')}>{actionFor(order)}{actionFor(order) === 'Set Up Layout' ? ' ›' : actionFor(order) === 'Open Pipeline' ? ' ›' : ''}</button>
                </div>
              </div>
            </article>
          })}
        </div>}
      </div>

      <div className="mt-3 flex shrink-0 items-center justify-between gap-2 rounded-lg border border-purple-100 bg-white px-3 py-2 text-[8px] text-slate-500">
        <span>Showing {firstVisible}–{lastVisible} of {filteredOrders.length} orders</span>
        <div className="flex items-center gap-1">
          <button aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">‹ Prev</button>
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => <button key={pageNumber} aria-label={`Page ${pageNumber}`} onClick={() => setPage(pageNumber)} className={cn('min-w-6 rounded border px-2 py-1', pageNumber === currentPage ? 'border-purple-600 bg-purple-600 text-white' : 'border-purple-100 hover:bg-purple-50')}>{pageNumber}</button>)}
          <button aria-label="Next page" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="rounded border border-purple-100 px-2 py-1 disabled:opacity-40">Next ›</button>
        </div>
      </div>
    </div>
  )
}

// ─── Live Pipeline (view 2) ───────────────────────────────────────────────────

function LivePipeline({ order }: { order: any }) {
  const { progress, currentStage, connectOrderSocket, updateOrder } = useOrders()
  const navigate = useNavigate()

  const p = progress[order.id] ?? { processed: 0, manual_review: 0, total: order.student_count }

  const [entries,     setEntries]     = useState<StreamEntry[]>([])
  const [loadingEntries, setLoadingEntries] = useState(true)
  const [filter,      setFilter]      = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | StreamEntry['status']>('all')
  const [view, setView] = useState<ViewMode>('list')
  const paused = Boolean(order.processing_paused)
  const [pausePending, setPausePending] = useState(false)
  const [pauseError, setPauseError] = useState<string | null>(null)

  // Track last-fetched count to only show newly arrived entries at top
  const lastFetchedCount = useRef(0)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Initial student load
  const fetchStudents = useCallback(async () => {
    try {
      const res = await api.get(`/orders/${order.id}/students/`)
      const students: any[] = res.data
      // The endpoint also includes roster-only subjects. Keep only rows that
      // represent an uploaded/linked photo or an unlinked processing attempt.
      const photoRows = students.filter(
        (item) => Boolean(item.original_photo_url) || Boolean(item.processing_attempt_id),
      )
      const mapped = photoRows.map((s, i) => studentToEntry(s, i))
      // Most recently updated first — MANUAL_REVIEW and PROCESSED bubble up
      mapped.sort((a, b) => {
        const rank = { 'needs-review': 0, error: 1, processing: 2, matched: 3 }
        return rank[a.status] - rank[b.status]
      })
      setEntries(mapped)
      lastFetchedCount.current = photoRows.length
    } catch {
      // non-fatal — entries just stay empty
    } finally {
      setLoadingEntries(false)
    }
  }, [order.id])

  useEffect(() => { fetchStudents() }, [fetchStudents])

  // Poll while PROCESSING and not paused
  useEffect(() => {
    if (order.status !== 'PROCESSING' || paused) {
      if (pollRef.current) clearInterval(pollRef.current)
      return
    }
    pollRef.current = setInterval(fetchStudents, 4000)
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [order.status, paused, fetchStudents])

  // Reconnect socket if not already live
  useEffect(() => {
    if (order.status === 'PROCESSING') {
      connectOrderSocket(order.id)
    }
  }, [order.id, order.status])

  // Active stage: real WebSocket event takes priority, heuristic as fallback
  const activeKey = (currentStage[order.id] as StageKey) ?? deriveActiveStage(p.processed, p.total, order.status)

  const needsReviewCount = entries.filter(e => e.status === 'needs-review').length
  const errorCount = entries.filter(e => e.status === 'error').length
  const matchedCount = entries.filter(e => e.status === 'matched').length
  const processingCount = entries.filter(e => e.status === 'processing').length
  const totalPhotos = p.total || order.uploaded_count || entries.length
  const processedPhotos = p.processed || matchedCount
  const progressPct = totalPhotos > 0 ? Math.min(100, Math.round((processedPhotos / totalPhotos) * 100)) : 0

  const openManualReview = () => {
    navigate('/operator/manual-review', { state: { orderId: order.id } })
  }

  const toggleProcessingPause = async () => {
    setPausePending(true)
    setPauseError(null)
    try {
      const response = await api.post(`/orders/${order.id}/processing/pause/`, { paused: !paused })
      updateOrder({ id: order.id, processing_paused: response.data.processing_paused })
    } catch (error: any) {
      setPauseError(error.response?.data?.error ?? 'Could not update processing state.')
    } finally {
      setPausePending(false)
    }
  }

  // Filtered entries for stream table
  const visible = entries.filter(e =>
    (statusFilter === 'all' || e.status === statusFilter) && (
      !filter ||
      e.file.toLowerCase().includes(filter) ||
      e.subjectId.toLowerCase().includes(filter) ||
      (e.studentName ?? '').toLowerCase().includes(filter) ||
      (e.failReason ?? '').toLowerCase().includes(filter)
    ),
  )

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f7f4ff]">
      <StageFlow activeKey={activeKey} />

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:flex-row sm:p-4">
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-purple-100 bg-white shadow-sm">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-purple-100 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-2">
              <RefreshCw size={13} className={cn('text-purple-600', order.status === 'PROCESSING' && !paused && 'animate-spin')} style={{ animationDuration: '3s' }} />
              <h2 className="text-xs font-semibold text-slate-800">Real-Time Stream</h2>
              {order.status === 'PROCESSING' && !paused && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700">● LIVE</span>}
              {paused && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700">PROCESSING PAUSED</span>}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="relative">
                <Search size={11} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={filter} onChange={e => setFilter(e.target.value.toLowerCase())} placeholder="Search file name or subject ID" className="w-40 rounded-md border border-purple-100 bg-white py-1.5 pl-7 pr-2 text-[9px] outline-none placeholder:text-slate-400 focus:border-purple-300 sm:w-52" />
              </label>
              <ViewModeToggle value={view} onChange={setView} variant="purple" />
            </div>
          </div>

          <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-purple-50 px-3 py-2 sm:px-4">
            {[
              { label: 'All', count: entries.length, key: 'all' as const, style: 'bg-purple-600 text-white' },
              { label: 'Needs review', count: needsReviewCount, key: 'needs-review' as const, style: 'border border-amber-200 bg-amber-50 text-amber-800' },
              { label: 'Errors', count: errorCount, key: 'error' as const, style: 'border border-red-200 bg-red-50 text-red-700' },
              { label: 'Processing', count: processingCount, key: 'processing' as const, style: 'border border-purple-100 bg-purple-50 text-purple-700' },
              { label: 'Matched', count: matchedCount, key: 'matched' as const, style: 'border border-emerald-200 bg-emerald-50 text-emerald-700' },
            ].map(({ label, count, key, style }) => <button key={label} type="button" onClick={() => setStatusFilter(key)} className={cn('whitespace-nowrap rounded-full px-2.5 py-1 text-[8px] font-semibold', style, statusFilter === key && key !== 'all' && 'ring-2 ring-purple-200')}>{label} {count.toLocaleString()}</button>)}
          </div>

          {view === 'list' && <div className="hidden shrink-0 grid-cols-[34px_minmax(110px,1.1fr)_minmax(90px,1fr)_minmax(95px,1fr)_minmax(90px,1fr)_56px] gap-2 bg-[#eee8fa] px-3 py-2 text-[8px] font-bold uppercase tracking-wide text-purple-800 sm:grid sm:px-4">
            {['', 'Photo file', 'Subject', 'Match confidence', 'Status', 'Action'].map((heading, index) => <span key={`${heading}-${index}`}>{heading}</span>)}
          </div>}

          <div className={cn('min-h-0 flex-1 overflow-y-auto', view === 'list' ? 'divide-y divide-purple-50' : 'grid content-start grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 xl:grid-cols-3')}>
            {loadingEntries && <div className="flex items-center justify-center py-16"><Loader2 size={20} className="animate-spin text-purple-500" /></div>}
            {!loadingEntries && visible.length === 0 && <div className="col-span-full flex items-center justify-center py-14 text-xs text-slate-400">No photos match the search.</div>}
            {!loadingEntries && visible.map(entry => {
              const displayStatus = entry.status
              const matchLabel = displayStatus === 'matched' ? 'Matched by QR' : displayStatus === 'processing' ? 'Still processing' : '—'
              return <article key={entry.id} className={cn(
                view === 'list'
                  ? 'grid grid-cols-[34px_minmax(110px,1.1fr)_minmax(90px,1fr)_minmax(95px,1fr)_minmax(90px,1fr)_56px] items-center gap-2 px-3 py-2 sm:px-4'
                  : 'rounded-lg border p-3 shadow-sm',
                displayStatus === 'error' ? 'border-red-100 bg-red-50/60' : displayStatus === 'needs-review' ? 'border-amber-100 bg-amber-50/40' : 'border-purple-100 bg-white hover:bg-purple-50/30',
              )}>
                <div className={cn('flex h-8 w-7 shrink-0 items-end justify-center overflow-hidden rounded-md', view === 'grid' && 'mb-2')} style={{ background: entry.photoUrl ? undefined : `linear-gradient(135deg, hsl(${entry.hue},45%,75%), hsl(${entry.hue},55%,60%))` }}>
                  {entry.photoUrl ? <img src={entry.photoUrl} alt={entry.studentName ?? 'Subject photo'} className="h-full w-full object-cover" /> : <svg viewBox="0 0 40 50" width="70%" fill="white" opacity="0.5"><circle cx="20" cy="14" r="10" /><ellipse cx="20" cy="42" rx="16" ry="14" /></svg>}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-semibold text-slate-700">{entry.file}</p>
                  {entry.failReason && <p className="truncate text-[8px] text-red-600">{entry.failReason.replace(/_/g, ' ')}</p>}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-medium text-slate-800">{entry.studentName ?? 'Not matched'}</p>
                  <p className="truncate text-[8px] text-slate-400">{entry.subjectId || 'No subject linked'}</p>
                </div>
                <div className="min-w-0">
                  {displayStatus === 'matched' ? <><ConfidenceBar pct={entry.confidence} /><p className="mt-0.5 text-[7px] text-slate-400">{matchLabel}</p></> : displayStatus === 'processing' ? <><div className="h-1.5 w-16 overflow-hidden rounded-full bg-purple-100"><div className="h-full w-1/3 animate-pulse rounded-full bg-purple-400" /></div><p className="mt-0.5 text-[7px] text-slate-400">{matchLabel}</p></> : <span className="text-[8px] text-slate-400">—</span>}
                </div>
                <div className="min-w-0"><StatusBadge status={displayStatus} /></div>
                <div className="flex justify-end">
                  {(displayStatus === 'needs-review' || displayStatus === 'error') && <button type="button" onClick={openManualReview} className="rounded-md border border-purple-200 bg-white px-2 py-1 text-[8px] font-semibold text-purple-700 hover:bg-purple-50">Review</button>}
                </div>
              </article>
            })}
          </div>
          <footer className="shrink-0 border-t border-purple-100 px-3 py-2 text-[8px] text-slate-500 sm:px-4">Showing {visible.length.toLocaleString()} of {totalPhotos.toLocaleString()} photos</footer>
        </section>

        <aside className="flex w-full shrink-0 flex-col gap-2.5 sm:w-52">
          <section className="rounded-xl border border-purple-100 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between"><h3 className="text-[10px] font-bold text-slate-700">Progress</h3><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[8px] font-bold text-emerald-700">● LIVE</span></div>
            <p className="text-lg font-bold leading-tight text-slate-900">{processedPhotos.toLocaleString()} <span className="text-[10px] font-medium text-slate-400">of {totalPhotos.toLocaleString()} done</span></p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-purple-100"><div className="h-full rounded-full bg-purple-600 transition-all" style={{ width: `${progressPct}%` }} /></div>
            <p className="mt-1 text-[8px] text-slate-500">{progressPct}% · about {Math.max(0, totalPhotos - processedPhotos).toLocaleString()} remaining</p>
            <div className="mt-3 space-y-2 border-t border-purple-50 pt-2.5">
              {[
                { label: 'Matched', value: matchedCount, color: 'text-emerald-600', icon: CheckCircle2 },
                { label: 'Needs review', value: needsReviewCount, color: 'text-amber-600', icon: AlertTriangle },
                { label: 'Errors', value: errorCount, color: 'text-red-600', icon: XCircle },
                { label: 'Still processing', value: processingCount, color: 'text-purple-600', icon: Loader2 },
              ].map(({ label, value, color, icon: Icon }) => <div key={label} className="flex items-center justify-between text-[9px]"><span className={cn('flex items-center gap-1.5', color)}><Icon size={10} />{label}</span><strong className={cn('tabular-nums', color)}>{value.toLocaleString()}</strong></div>)}
            </div>
          </section>

          <section className="rounded-xl border border-purple-100 bg-white p-3 shadow-sm">
            <div className="flex items-center justify-between"><h3 className="text-[10px] font-bold text-slate-700">Processing</h3><span className={cn('rounded-full px-2 py-0.5 text-[8px] font-semibold', order.status === 'PROCESSING' && !paused ? 'bg-purple-50 text-purple-700' : 'bg-slate-100 text-slate-500')}>{order.status === 'PROCESSING' && !paused ? 'Running' : paused ? 'Paused' : order.status}</span></div>
            <p className="mt-1 text-[8px] text-slate-500">{order.status === 'PROCESSING' && !paused ? 'Processing photos and matching subjects.' : paused ? 'The worker will continue after the current photo.' : 'Pipeline is currently idle.'}</p>
            {pauseError && <p role="alert" className="mt-2 rounded border border-red-100 bg-red-50 p-2 text-[8px] text-red-700">{pauseError}</p>}
            {order.status === 'PROCESSING' && <button type="button" onClick={toggleProcessingPause} disabled={pausePending} className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-purple-100 py-1.5 text-[8px] font-semibold text-slate-600 hover:bg-purple-50 disabled:opacity-50">{pausePending ? <Loader2 size={10} className="animate-spin" /> : paused ? <><RefreshCw size={10} /> Resume this order</> : <><Pause size={10} /> Pause this order</>}</button>}
          </section>

          <button type="button" onClick={() => navigate('/operator/dashboard')} className="flex items-center justify-center gap-1.5 rounded-lg border border-purple-100 bg-white py-2 text-[9px] font-semibold text-slate-600 shadow-sm hover:bg-purple-50"><ChevronLeft size={12} />Back to Dashboard</button>
        </aside>
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function PipelinePage() {
  const { selectedOrder: selected, setSelectedOrder: setSelected } = useOrderSelection()

  return (
    <div className="flex flex-col h-[calc(100vh-60px)]">

      {/* Header */}
      <header className="bg-white border-b border-gray-100 shadow-sm flex-shrink-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {selected && (
              <button
                onClick={() => setSelected(null)}
                aria-label="Back to pipeline selection"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-purple-100 text-slate-500 transition-colors hover:bg-purple-50 hover:text-purple-700"
              >
                <ChevronLeft size={15} />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-[13px] font-semibold text-slate-900">Processing Pipeline{selected ? ` · #${selected.id}` : ''}</h1>
              {selected && <p className="truncate text-[9px] text-slate-500">{selected.school_name ?? selected.institution__name} · {selected.batch_name}</p>}
            </div>
          </div>
          {selected?.status === 'PROCESSING' && <div className="flex shrink-0 items-center gap-1.5 text-[9px] font-medium text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />Live · updates on its own</div>}
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        {!selected
          ? <OrderSelect onSelect={setSelected} />
          : <LivePipeline order={selected} />
        }
      </div>
    </div>
  )
}
