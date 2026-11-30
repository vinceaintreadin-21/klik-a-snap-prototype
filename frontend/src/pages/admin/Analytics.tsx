import { useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, BarChart3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight,
  Clock3, Download, Info, ScanFace, ShieldCheck, ShoppingBag, Users,
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useAdminOrders } from '../../hooks/useAdminOrders'
import {
  useAvgTurnaround, useOperatorProductivity, useOrdersPerMonth, usePipelineMetrics,
  useQualityMetrics, useSlaMetrics,
} from '../../hooks/useAnalytics'
import { cn } from '../../lib/utils'

type SectionKey = 'orders' | 'processing' | 'quality' | 'operators'
type PeriodKey = '30days' | '6months' | 'year' | 'custom'
type ReportOrder = {
  id: number
  institution__name: string
  assigned_operator__username: string | null
  status: string
  student_count: number
  processed_count?: number
  created_at: string
  deadline: string | null
  completed_at?: string | null
}

const PURPLE = '#9333ea'
const SECTIONS: { key: SectionKey; label: string; icon: typeof ShoppingBag }[] = [
  { key: 'orders', label: 'Orders and Production', icon: ShoppingBag },
  { key: 'processing', label: 'Photo Processing', icon: ScanFace },
  { key: 'quality', label: 'Quality Checks', icon: ShieldCheck },
  { key: 'operators', label: 'Operators', icon: Users },
]

const dateInputValue = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric',
})

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const monthLabel = (key: string) => new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short' })

function MetricCard({
  label, value, detail, icon: Icon,
}: {
  label: string
  value: string
  detail: string
  icon?: typeof ShoppingBag
}) {
  return (
    <article className="min-w-0 rounded-xl border border-violet-200 bg-white p-3 shadow-[0_1px_3px_rgba(50,20,90,0.06)] sm:p-4">
      <div className="flex min-h-8 items-start justify-between gap-2">
        <h3 className="text-[9px] font-bold uppercase leading-3 tracking-wide text-slate-500 sm:text-[10px]">{label}</h3>
        {Icon ? <Icon size={13} className="shrink-0 text-slate-400" /> : <Info size={12} className="shrink-0 text-slate-300" />}
      </div>
      <p className="mt-1 text-xl font-bold leading-none text-slate-900 sm:text-2xl">{value}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <p className="text-[9px] leading-3 text-slate-500 sm:text-[10px]">{detail}</p>
      </div>
    </article>
  )
}

function SectionCard({ title, children, className }: {
  title: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('min-w-0 rounded-xl border border-violet-200 bg-white p-3.5 shadow-[0_1px_3px_rgba(50,20,90,0.06)] sm:p-4', className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[12px] font-bold text-slate-800 sm:text-[13px]">{title}</h3>
        </div>
      </div>
      {children}
    </section>
  )
}

function HorizontalBars({ items, color = PURPLE }: { items: { name: string; value: number }[]; color?: string }) {
  const max = Math.max(...items.map((item) => item.value), 1)
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.name} className="grid grid-cols-[minmax(72px,1fr)_minmax(50px,2fr)_28px] items-center gap-2 text-[9px] sm:text-[10px]">
          <span className="truncate text-slate-600">{item.name}</span>
          <div className="h-2 overflow-hidden rounded-full bg-violet-50">
            <div className="h-full rounded-full" style={{ width: `${Math.max((item.value / max) * 100, 2)}%`, backgroundColor: color }} />
          </div>
          <span className="text-right font-semibold text-slate-700">{item.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  )
}

function OrdersDashboard({
  orders, monthly, turnaround, sla, rangeLabel, loading,
}: {
  orders: ReportOrder[]
  monthly: { month: string; label: string; created: number; completed: number; ids_produced: number }[]
  turnaround: number | null
  sla: ReturnType<typeof useSlaMetrics>['data']
  rangeLabel: string
  loading: boolean
}) {
  const completedOrders = monthly.reduce((sum, item) => sum + item.completed, 0)
  const idsProduced = monthly.reduce((sum, item) => sum + item.ids_produced, 0)
  const createdByClient = Object.entries(orders.reduce<Record<string, number>>((counts, order) => {
    const name = order.institution__name || 'Unknown client'
    counts[name] = (counts[name] ?? 0) + 1
    return counts
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, value]) => ({ name, value }))
  const monthCount = Math.max(monthly.length, 1)
  const busiestMonth = monthly.length ? [...monthly].sort((a, b) => b.created - a.created)[0] : null
  const averageMonthly = monthly.reduce((sum, item) => sum + item.created, 0) / monthCount

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-5">
        <MetricCard label="Orders received" value={loading ? '—' : orders.length.toLocaleString()} detail={`${rangeLabel} · created orders`} icon={ShoppingBag} />
        <MetricCard label="IDs produced" value={loading ? '—' : idsProduced.toLocaleString()} detail="Processed subjects in selected period" icon={CheckCircle2} />
        <MetricCard label="On-time completion" value={sla?.on_time_rate == null ? '—' : `${sla.on_time_rate}%`} detail={sla ? `${sla.on_time_count} of ${sla.completed_with_deadline} completed orders with deadlines` : 'No deadline data'} icon={Activity} />
        <MetricCard label="Avg turnaround" value={turnaround == null ? '—' : `${turnaround} days`} detail="Completed orders in selected period" icon={Clock3} />
        <MetricCard label="Avg days late" value={sla == null ? '—' : `${sla.average_days_late} days`} detail={`${sla?.late_order_count ?? 0} late orders in selected period`} icon={AlertTriangle} />
      </div>

      <SectionCard title="Orders per month">
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Created', value: monthly.reduce((sum, item) => sum + item.created, 0).toLocaleString(), detail: 'orders in selected period' },
            { label: 'Completed', value: completedOrders.toLocaleString(), detail: 'orders in selected period' },
            { label: 'Busiest month', value: busiestMonth ? monthLabel(busiestMonth.month) : '—', detail: busiestMonth ? `${busiestMonth.created} orders created` : 'No orders in period' },
            { label: 'Monthly average', value: averageMonthly.toFixed(1), detail: 'orders created per month' },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-violet-100 bg-violet-50/50 px-2.5 py-2">
              <p className="text-[8px] font-bold uppercase tracking-wide text-slate-500">{item.label}</p>
              <p className="mt-0.5 text-sm font-bold text-slate-800">{item.value}</p>
              <p className="text-[8px] text-slate-500">{item.detail}</p>
            </div>
          ))}
        </div>
        <div className="h-52 w-full sm:h-60">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthly} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id="createdOrdersFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={PURPLE} stopOpacity={0.14} /><stop offset="100%" stopColor={PURPLE} stopOpacity={0.01} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#eee8f7" strokeDasharray="3 4" />
              <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e9d5ff', fontSize: 10 }} />
              <Legend wrapperStyle={{ fontSize: 9 }} />
              <Area type="monotone" dataKey="created" name="Orders created" stroke={PURPLE} strokeWidth={2} fill="url(#createdOrdersFill)" />
              <Line type="monotone" dataKey="completed" name="Orders completed" stroke="#18a8c8" strokeWidth={1.5} strokeDasharray="4 4" dot={{ r: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {!monthly.some((item) => item.created || item.completed) && <p className="mt-1 text-center text-[10px] text-slate-400">No orders were recorded in this reporting period.</p>}
      </SectionCard>

      <SectionCard title="Orders by client">
        {createdByClient.length ? <HorizontalBars items={createdByClient} /> : <p className="text-[10px] text-slate-400">No client orders in this reporting period.</p>}
      </SectionCard>
    </div>
  )
}

function ProcessingDashboard({ pipeline }: { pipeline: ReturnType<typeof usePipelineMetrics>['data'] }) {
  const reasonData = (pipeline?.by_failure_reason ?? []).map((row) => ({ name: row.fail_reason.replaceAll('_', ' '), value: row.count }))
  const methodData = (pipeline?.by_detector ?? []).map((row) => ({ name: row.detector, value: row.count }))
  const batchData = pipeline?.processing_time_by_batch ?? []
  const percentage = (value: number | null | undefined) => value == null ? '—' : `${value.toFixed(1)}%`
  const seconds = (value: number | null | undefined) => value == null ? '—' : `${(value / 1000).toFixed(1)} seconds`

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-5">
        <MetricCard label="Automated processing rate" value={percentage(pipeline?.success_rate)} detail={`${pipeline?.processed ?? 0} of ${pipeline?.total_attempts ?? 0} attempts processed`} icon={Activity} />
        <MetricCard label="Manual review rate" value={percentage(pipeline?.manual_review_rate)} detail={`${pipeline?.manual_review ?? 0} attempts need review`} icon={AlertTriangle} />
        <MetricCard label="QR decode rate" value={percentage(pipeline?.qr_decode_rate)} detail={`${pipeline?.qr_detected ?? 0} of ${pipeline?.qr_detection_known_attempts ?? 0} attempts decoded`} icon={ScanFace} />
        <MetricCard label="Record match rate" value={percentage(pipeline?.record_match_rate)} detail={`${pipeline?.record_matched ?? 0} of ${pipeline?.record_match_known_attempts ?? 0} decoded records matched`} icon={CheckCircle2} />
        <MetricCard label="Avg time per photo" value={seconds(pipeline?.avg_elapsed_ms)} detail="Average processing attempt duration" icon={Clock3} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <SectionCard title="Processing failures by reason">{reasonData.length ? <HorizontalBars items={reasonData} color="#b45309" /> : <p className="text-[10px] text-slate-400">No failure reasons recorded in this reporting period.</p>}</SectionCard>
        <SectionCard title="Processing attempts by detector">{methodData.length ? <HorizontalBars items={methodData} /> : <p className="text-[10px] text-slate-400">No detector usage recorded in this reporting period.</p>}</SectionCard>
      </div>
      <SectionCard title="Processing time by batch">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-[9px] sm:text-[10px]">
            <thead><tr className="border-b border-violet-100 text-[8px] font-bold uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Order</th><th className="py-2 pr-3">Client</th><th className="py-2 pr-3">Photos</th><th className="py-2 pr-3">Started</th><th className="py-2 pr-3">Finished</th><th className="py-2 pr-3">Total time</th><th className="py-2">Avg per photo</th></tr></thead>
            <tbody>{batchData.map((row) => <tr key={row.order_id} className="border-b border-slate-50 text-slate-600 last:border-0"><td className="py-2 pr-3 font-semibold text-violet-700">#{row.order_id}</td><td className="py-2 pr-3">{row.order__institution__name || row.order__school_name || row.order__batch_name || '—'}</td><td className="py-2 pr-3">{row.total_attempts.toLocaleString()}</td><td className="py-2 pr-3">{row.started_at ? new Date(row.started_at).toLocaleString() : '—'}</td><td className="py-2 pr-3">{row.finished_at ? new Date(row.finished_at).toLocaleString() : '—'}</td><td className="py-2 pr-3">{row.total_elapsed_ms == null ? '—' : `${(row.total_elapsed_ms / 60000).toFixed(1)} min`}</td><td className="py-2">{row.average_elapsed_ms == null ? '—' : `${(row.average_elapsed_ms / 1000).toFixed(1)} s`}</td></tr>)}</tbody>
          </table>
        </div>
        {!batchData.length && <p className="mt-2 text-[10px] text-slate-400">No batch processing data in this reporting period.</p>}
      </SectionCard>
      {pipeline && pipeline.scored_attempts > 0 && (
        <SectionCard title="Face detection confidence">
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={pipeline.confidence_bins} margin={{ left: -20, right: 8 }}><CartesianGrid vertical={false} stroke="#eee8f7" strokeDasharray="3 4" /><XAxis dataKey="range" tick={{ fontSize: 9 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 9 }} axisLine={false} tickLine={false} /><Tooltip /><Bar dataKey="count" name="Attempts" fill={PURPLE} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
          </div>
        </SectionCard>
      )}
    </div>
  )
}

function QualityDashboard({ quality }: { quality: ReturnType<typeof useQualityMetrics>['data'] }) {
  const errorsByStage = (quality?.errors_by_stage ?? []).map((row) => ({
    name: row.stage.toLowerCase().replaceAll('_', ' '), value: row.count,
  }))
  const validationDetail = (quality?.validation_by_code ?? [])
    .map((row) => `${row.count} ${row.code.replaceAll('_', ' ')}`).join(' · ') || 'No validation flags recorded'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        <MetricCard label="Errors caught before printing" value={`${quality?.errors_by_stage.reduce((sum, row) => sum + row.count, 0) ?? 0} errors`} detail={`${quality?.preprint_error_count ?? 0} pre-print failures recorded`} icon={AlertTriangle} />
        <MetricCard label="Validation flags" value={`${quality?.validation_flags ?? 0} records`} detail={validationDetail} icon={ShieldCheck} />
        <MetricCard label="Proofing revisions" value={`${quality?.proofing_revision_events ?? 0} requests`} detail={`${quality?.revised_subjects ?? 0} unique subjects revised`} icon={Activity} />
        <MetricCard label="Revision rate" value={quality?.revision_rate == null ? '—' : `${quality.revision_rate}%`} detail={`${quality?.revised_subjects ?? 0} of ${quality?.processed_subjects ?? 0} processed subjects`} icon={BarChart3} />
      </div>
      <SectionCard title="Errors caught by stage">
        {errorsByStage.length ? <HorizontalBars items={errorsByStage} color="#a855f7" /> : <p className="text-[10px] text-slate-400">No quality events recorded in this reporting period.</p>}
      </SectionCard>
    </div>
  )
}

function OperatorsDashboard({ productivity, loading }: {
  productivity: ReturnType<typeof useOperatorProductivity>['data']
  loading: boolean
}) {
  const operators = productivity?.operators ?? []
  return (
    <div className="space-y-3">
      <SectionCard title="Completed orders by operator">
        {operators.length ? <HorizontalBars items={operators.map((row) => ({ name: row.username, value: row.completed_orders }))} /> : <p className="text-[10px] text-slate-400">{loading ? 'Loading operator metrics…' : 'No operator activity recorded in this reporting period.'}</p>}
      </SectionCard>
      <SectionCard title="Operator production details">
        {operators.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-[9px] sm:text-[10px]"><thead><tr className="border-b border-violet-100 text-[8px] font-bold uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Operator</th><th className="py-2 pr-3">Completed orders</th><th className="py-2 pr-3">Subjects processed</th><th className="py-2 pr-3">Current approval rate</th><th className="py-2">Avg time / photo</th></tr></thead><tbody>{operators.map((row) => <tr key={row.operator_id} className="border-b border-slate-50 text-slate-600 last:border-0"><td className="py-2 pr-3 font-medium">{row.username}</td><td className="py-2 pr-3">{row.completed_orders}</td><td className="py-2 pr-3">{row.processed_subjects}</td><td className="py-2 pr-3">{row.approval_rate == null ? '—' : `${row.approval_rate}%`}</td><td className="py-2">{row.average_processing_ms == null ? '—' : `${(row.average_processing_ms / 1000).toFixed(1)} s`}</td></tr>)}</tbody></table></div> : <p className="text-[10px] text-slate-400">No operator metrics to display.</p>}
      </SectionCard>
    </div>
  )
}

const Analytics = () => {
  const [section, setSection] = useState<SectionKey>('orders')
  const [period, setPeriod] = useState<PeriodKey>('6months')
  const today = new Date()
  const [customStart, setCustomStart] = useState(() => dateInputValue(new Date(today.getFullYear(), today.getMonth(), 1)))
  const [customEnd, setCustomEnd] = useState(() => dateInputValue(today))

  const range = useMemo(() => {
    const end = new Date(`${dateInputValue(today)}T00:00:00`)
    end.setHours(23, 59, 59, 999)
    let start: Date
    if (period === '30days') {
      start = new Date(end.getFullYear(), end.getMonth(), end.getDate())
      start.setDate(start.getDate() - 29)
    } else if (period === 'year') {
      start = new Date(end.getFullYear(), 0, 1, 12)
    } else if (period === 'custom') {
      start = new Date(`${customStart}T00:00:00`)
      return { start, end: new Date(`${customEnd}T23:59:59.999`) }
    } else {
      start = new Date(end.getFullYear(), end.getMonth() - 5, 1)
    }
    return { start, end }
  // today is intentionally fixed for the lifetime of this page view.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, customStart, customEnd])

  const dateFrom = dateInputValue(range.start)
  const dateTo = dateInputValue(range.end)
  const periodFilter = { date_from: dateFrom, date_to: dateTo }
  const { orders, loading: ordersLoading, error: ordersError } = useAdminOrders(periodFilter)
  const { data: turnaround } = useAvgTurnaround(periodFilter)
  const { data: monthlyData } = useOrdersPerMonth(periodFilter)
  const { data: pipeline } = usePipelineMetrics(periodFilter)
  const { data: sla } = useSlaMetrics(periodFilter)
  const { data: quality } = useQualityMetrics(periodFilter)
  const { data: productivity, loading: productivityLoading } = useOperatorProductivity(periodFilter)

  const rangeLabel = `${formatDate(dateInputValue(range.start))} – ${formatDate(dateInputValue(range.end))}`
  const allOrders = (orders ?? []) as ReportOrder[]
  const periodOrders = allOrders
  const monthKeys = useMemo(() => {
    const months: string[] = []
    const cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1)
    const finalMonth = new Date(range.end.getFullYear(), range.end.getMonth(), 1)
    while (cursor <= finalMonth && months.length < 24) {
      months.push(monthKey(cursor))
      cursor.setMonth(cursor.getMonth() + 1)
    }
    return months
  }, [range.start, range.end])

  const monthlyByKey = new Map(monthlyData.map((item) => [item.month, item]))
  const monthlyForChart = monthKeys.map((key) => {
    const item = monthlyByKey.get(key)
    return { month: key, label: monthLabel(key), created: item?.created ?? item?.count ?? 0, completed: item?.completed ?? 0, ids_produced: item?.ids_produced ?? 0 }
  })

  const exportReport = () => {
    const rows: string[][] = [
      ['Analytics section', SECTIONS.find((item) => item.key === section)?.label ?? section],
      ['Reporting period', rangeLabel],
    ]
    if (section === 'orders') {
      rows.push(
        ['Orders received', String(periodOrders.length)],
        ['Completed orders', String(monthlyForChart.reduce((sum, item) => sum + item.completed, 0))],
        ['IDs produced', String(monthlyForChart.reduce((sum, item) => sum + item.ids_produced, 0))],
        ['On-time completion', sla?.on_time_rate == null ? 'N/A' : `${sla.on_time_rate}%`],
        ['Average days late', sla ? `${sla.average_days_late}` : 'N/A'],
      )
    } else if (section === 'processing') {
      rows.push(
        ['Automated processing rate', pipeline?.success_rate == null ? 'N/A' : `${pipeline.success_rate}%`],
        ['Manual review rate', pipeline?.manual_review_rate == null ? 'N/A' : `${pipeline.manual_review_rate}%`],
        ['QR decode rate', pipeline?.qr_decode_rate == null ? 'N/A' : `${pipeline.qr_decode_rate}%`],
        ['Record match rate', pipeline?.record_match_rate == null ? 'N/A' : `${pipeline.record_match_rate}%`],
      )
    } else if (section === 'quality') {
      rows.push(['Pre-print errors', String(quality?.preprint_error_count ?? 0)], ['Validation flags', String(quality?.validation_flags ?? 0)], ['Proofing revision requests', String(quality?.proofing_revision_events ?? 0)], ['Revision rate', quality?.revision_rate == null ? 'N/A' : `${quality.revision_rate}%`])
    } else {
      rows.push(...(productivity?.operators ?? []).flatMap((operator) => [
        [`Completed orders: ${operator.username}`, String(operator.completed_orders)],
        [`Subjects processed: ${operator.username}`, String(operator.processed_subjects)],
        [`Approval rate: ${operator.username}`, operator.approval_rate == null ? 'N/A' : `${operator.approval_rate}%`],
      ]))
    }
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `analytics-${section}-${dateInputValue(range.start)}-to-${dateInputValue(range.end)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const activeSection = SECTIONS.find((item) => item.key === section)!
  const currentSectionNumber = SECTIONS.findIndex((item) => item.key === section) + 1

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1500px] flex-col gap-3 rounded-xl bg-[#f8f5ff] p-3 pb-4 sm:p-4">
      <header className="flex items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Analytics</h1></div>
        <button onClick={exportReport} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-violet-600 px-3 text-[10px] font-semibold text-white shadow-sm hover:bg-violet-700 sm:h-9 sm:px-3.5 sm:text-[11px]"><Download size={12} />Export Report</button>
      </header>

      <section className="rounded-xl border border-violet-200 bg-white p-2.5 shadow-[0_1px_3px_rgba(50,20,90,0.06)] sm:flex sm:items-center sm:gap-3 sm:p-3">
        <div className="flex shrink-0 items-center gap-1.5 text-[9px] font-semibold text-slate-600 sm:text-[10px]"><CalendarDays size={12} className="text-violet-600" />Reporting period</div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-0">
          {([
            ['30days', 'Last 30 days'], ['6months', 'Last 6 months'], ['year', 'This year'], ['custom', 'Custom'],
          ] as [PeriodKey, string][]).map(([key, label]) => (
            <button key={key} onClick={() => setPeriod(key)} className={cn('h-7 rounded-md border px-2 text-[9px] font-medium transition-colors', period === key ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-700')}>{label}</button>
          ))}
          {period === 'custom' && <><input aria-label="Start date" type="date" max={customEnd} value={customStart} onChange={(event) => setCustomStart(event.target.value)} className="h-7 rounded-md border border-slate-200 px-1.5 text-[9px] text-slate-600" /><span className="text-slate-400">to</span><input aria-label="End date" type="date" min={customStart} value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} className="h-7 rounded-md border border-slate-200 px-1.5 text-[9px] text-slate-600" /></>}
        </div>
        <p className="mt-2 text-[8px] text-slate-400 sm:ml-auto sm:mt-0 sm:text-right">{rangeLabel} <span className="hidden md:inline">· Data as of {formatDate(dateInputValue(today))}</span></p>
      </section>

      <nav aria-label="Analytics sections" className="flex gap-1.5 overflow-x-auto pb-0.5">
        {SECTIONS.map(({ key, label, icon: Icon }, index) => <button key={key} onClick={() => setSection(key)} aria-current={section === key ? 'page' : undefined} className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[9px] font-semibold transition-colors sm:px-3 sm:text-[10px]', section === key ? 'border-violet-600 bg-violet-600 text-white' : 'border-violet-200 bg-white text-violet-800 hover:bg-violet-50')}><span className="opacity-75">{index + 1}</span><Icon size={11} />{label}</button>)}
      </nav>

      {ordersError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-700">Could not load order data for this reporting period: {ordersError}</p>}

      <div className="flex items-center justify-between border-b border-violet-100 pb-2">
        <h2 className="text-sm font-bold text-violet-800 sm:text-base">{activeSection.label === 'Orders and Production' ? 'Orders and Production Dashboard' : `${activeSection.label} Dashboard`}</h2>
        {section === 'processing' && pipeline?.total_attempts ? <span className="text-[9px] text-slate-500">{pipeline.total_attempts.toLocaleString()} recorded attempts</span> : null}
      </div>

      {section === 'orders' && <OrdersDashboard orders={periodOrders} monthly={monthlyForChart} turnaround={turnaround?.avg_turnaround_days ?? null} sla={sla} rangeLabel={rangeLabel} loading={ordersLoading} />}
      {section === 'processing' && <ProcessingDashboard pipeline={pipeline} />}
      {section === 'quality' && <QualityDashboard quality={quality} />}
      {section === 'operators' && <OperatorsDashboard productivity={productivity} loading={productivityLoading} />}

      <footer className="flex items-center justify-between rounded-xl border border-violet-200 bg-white px-3 py-2 text-[9px] text-slate-500">
        <span>Section {currentSectionNumber} of {SECTIONS.length}</span>
        <div className="flex items-center gap-1">
          <button onClick={() => setSection(SECTIONS[Math.max(0, currentSectionNumber - 2)].key)} disabled={currentSectionNumber === 1} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 disabled:opacity-40"><ChevronLeft size={11} />Previous</button>
          {SECTIONS.map((item, index) => <button key={item.key} aria-label={`Go to ${item.label}`} onClick={() => setSection(item.key)} className={cn('h-7 min-w-7 rounded-md border px-2 text-[9px]', section === item.key ? 'border-violet-600 bg-violet-600 font-bold text-white' : 'border-slate-200 text-slate-600 hover:bg-violet-50')}>{index + 1}</button>)}
          <button onClick={() => setSection(SECTIONS[Math.min(SECTIONS.length - 1, currentSectionNumber)].key)} disabled={currentSectionNumber === SECTIONS.length} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 disabled:opacity-40">Next <ChevronRight size={11} /></button>
        </div>
      </footer>
    </div>
  )
}

export default Analytics
