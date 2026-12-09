import { Fragment, useMemo, useState } from 'react'
import ExcelJS from 'exceljs'
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download,
  Search, SlidersHorizontal,
} from 'lucide-react'
import { useProcessingLogs } from '../../hooks/useLogs'
import { LEVEL_CFG, LOG_PER_PAGE, fmtDate } from '../../lib/logUtils'
import { cn } from '../../lib/utils'

function Pager({ total, totalPages, page, onPage }: {
  total: number
  totalPages: number
  page: number
  onPage: (page: number) => void
}) {
  const from = total ? (page - 1) * LOG_PER_PAGE + 1 : 0
  const to = Math.min(page * LOG_PER_PAGE, total)
  const firstPage = Math.max(1, Math.min(page - 2, totalPages - 4))
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, index) => firstPage + index)
  return (
    <div className="flex items-center justify-between gap-3 border-t border-violet-100 bg-violet-50/50 px-4 py-3 sm:px-5">
      <span className="text-xs text-slate-600">Showing <strong className="text-slate-800">{from}–{to}</strong> of <strong className="text-slate-800">{total}</strong> entries</span>
      <div className="flex items-center gap-1">
        <button aria-label="Previous page" onClick={() => onPage(Math.max(1, page - 1))} disabled={page <= 1} className="grid h-8 w-8 place-items-center rounded-lg border border-violet-200 bg-white text-slate-600 disabled:opacity-40"><ChevronLeft size={14} /></button>
        {pages.map((number) => <button key={number} onClick={() => onPage(number)} className={cn('h-8 min-w-8 rounded-lg border px-2 text-xs font-semibold', number === page ? 'border-purple-600 bg-purple-600 text-white' : 'border-violet-200 bg-white text-slate-600 hover:bg-violet-50')}>{number}</button>)}
        {totalPages > firstPage + pages.length - 1 && <span className="px-1 text-xs text-slate-400">…</span>}
        <button aria-label="Next page" onClick={() => onPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages} className="grid h-8 w-8 place-items-center rounded-lg border border-violet-200 bg-white text-slate-600 disabled:opacity-40"><ChevronRight size={14} /></button>
      </div>
    </div>
  )
}

const humanize = (value: string) => value ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—'

const ProcessingLogsPage = () => {
  const [search, setSearch] = useState('')
  const [orderId, setOrderId] = useState('')
  const [level, setLevel] = useState('')
  const [failReason, setFailReason] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [exporting, setExporting] = useState(false)

  const filters = useMemo(() => ({
    search: search || undefined,
    order_id: orderId || undefined,
    level: level || undefined,
    fail_reason: failReason || undefined,
    date_from: from || undefined,
    date_to: to || undefined,
    page,
    page_size: LOG_PER_PAGE,
  }), [search, orderId, level, failReason, from, to, page])

  const { data, count, totalPages, summary, failReasons, loading, error, fetchAll } = useProcessingLogs(filters)
  const hasFilter = Boolean(search || orderId || level || failReason || from || to)

  const exportToExcel = async () => {
    setExporting(true)
    try {
      const rows = await fetchAll()
      const workbook = new ExcelJS.Workbook()
      const sheet = workbook.addWorksheet('Processing Logs')
      sheet.columns = [
        { header: 'Time', key: 'time', width: 24 },
        { header: 'Order', key: 'order', width: 12 },
        { header: 'Photo', key: 'photo', width: 34 },
        { header: 'What happened', key: 'message', width: 55 },
        { header: 'Fail reason', key: 'reason', width: 22 },
        { header: 'Severity', key: 'level', width: 14 },
        { header: 'Details', key: 'details', width: 60 },
      ]
      rows.forEach((log) => sheet.addRow({
        time: new Date(log.created_at).toLocaleString(),
        order: `#${log.order_id}`,
        photo: log.photo || '—',
        message: log.message,
        reason: humanize(log.fail_reason),
        level: log.level,
        details: JSON.stringify(log.details ?? {}),
      }))
      const buffer = await workbook.xlsx.writeBuffer()
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'queuebits-processing-logs.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  const clear = () => {
    setSearch(''); setOrderId(''); setLevel(''); setFailReason(''); setFrom(''); setTo(''); setPage(1); setExpanded(new Set())
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1500px] flex-col gap-4 rounded-xl bg-[#f8f5ff] p-3 pb-5 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'All', value: summary.total, filter: '', selected: !level, tone: 'border-purple-200 text-purple-800', selectedTone: 'border-purple-600 bg-purple-600 text-white' },
            { label: 'Info', value: summary.info, filter: 'INFO', selected: level === 'INFO', tone: 'border-violet-200 text-purple-800', selectedTone: 'border-purple-600 bg-purple-600 text-white' },
            { label: 'Warning', value: summary.warning, filter: 'WARNING', selected: level === 'WARNING', tone: 'border-amber-300 text-amber-800', selectedTone: 'border-amber-500 bg-amber-500 text-white' },
            { label: 'Error', value: summary.error, filter: 'ERROR', selected: level === 'ERROR', tone: 'border-red-300 text-red-700', selectedTone: 'border-red-600 bg-red-600 text-white' },
          ].map((item) => <button key={item.label} type="button" aria-pressed={item.selected} onClick={() => { setLevel(item.filter); setPage(1) }} className={cn('cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400', item.selected ? item.selectedTone : `bg-white ${item.tone}`)}>{item.label} <strong className="ml-1">{item.value.toLocaleString()}</strong></button>)}
        </div>
        <button onClick={exportToExcel} disabled={exporting || count === 0} className="inline-flex h-10 items-center gap-2 rounded-lg bg-purple-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50">
          <Download size={15} />{exporting ? 'Preparing…' : 'Export to Excel'}
        </button>
      </div>

      <section className="rounded-xl border border-violet-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative min-w-[210px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search order, photo, subject, or message" className="h-10 w-full rounded-lg border border-violet-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-purple-400" />
          </label>
          <label className="relative">
            <span className="sr-only">Order ID</span><SlidersHorizontal size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input inputMode="numeric" value={orderId} onChange={(event) => { setOrderId(event.target.value.replace(/\D/g, '')); setPage(1) }} placeholder="Order ID" className="h-10 w-28 rounded-lg border border-violet-200 bg-white pl-8 pr-2 text-sm outline-none focus:border-purple-400" />
          </label>
          <label className="relative">
            <span className="sr-only">Fail reason</span><select value={failReason} onChange={(event) => { setFailReason(event.target.value); setPage(1) }} className="h-10 appearance-none rounded-lg border border-violet-200 bg-white pl-3 pr-8 text-sm text-slate-700 outline-none focus:border-purple-400">
              <option value="">All fail reasons</option>{failReasons.map((reason) => <option key={reason} value={reason}>{humanize(reason)}</option>)}
            </select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-violet-200 bg-white px-3"><CalendarDays size={14} className="text-slate-400" /><input aria-label="From date" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1) }} className="w-[124px] bg-transparent text-xs outline-none" /><span className="text-slate-400">–</span><input aria-label="To date" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1) }} className="w-[124px] bg-transparent text-xs outline-none" /></label>
          {hasFilter && <button onClick={clear} className="px-2 text-xs font-semibold text-purple-700 hover:underline">Clear</button>}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-violet-200 bg-white shadow-sm">
        {loading ? <div className="py-16 text-center text-sm text-slate-500">Loading processing logs…</div> : error ? <div className="py-12 text-center text-sm text-red-600">{error}</div> : data.length === 0 ? <div className="py-16 text-center text-sm text-slate-500">No processing events match these filters.</div> : <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead><tr className="bg-violet-100 text-[11px] font-bold uppercase tracking-wide text-violet-900"><th className="px-4 py-3">Time</th><th className="px-3 py-3">Order</th><th className="px-3 py-3">Photo</th><th className="px-3 py-3">What happened</th><th className="px-3 py-3">Fail reason</th><th className="px-3 py-3">Severity</th><th className="px-4 py-3 text-right">Details</th></tr></thead>
              <tbody>{data.map((log) => {
                const { date, time } = fmtDate(log.created_at)
                const cfg = LEVEL_CFG[log.level] ?? LEVEL_CFG.INFO
                const isExpanded = expanded.has(log.id)
                return <Fragment key={log.id}>
                  <tr className="border-t border-violet-100 align-top hover:bg-violet-50/50">
                    <td className="whitespace-nowrap px-4 py-3"><span className="block text-xs font-semibold text-slate-800">{date}</span><span className="text-[11px] text-slate-500">{time}</span></td>
                    <td className="px-3 py-3 font-mono text-xs font-semibold text-purple-700">#{log.order_id}</td>
                    <td className="max-w-[190px] truncate px-3 py-3 text-xs text-slate-700" title={log.photo}>{log.photo || '—'}</td>
                    <td className="max-w-[380px] px-3 py-3 text-xs leading-5 text-slate-700">{log.message}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">{humanize(log.fail_reason)}</td>
                    <td className="px-3 py-3"><span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ background: cfg.bg, color: cfg.text }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: cfg.dot }} />{humanize(log.level)}</span></td>
                    <td className="px-4 py-3 text-right"><button onClick={() => setExpanded((current) => { const next = new Set(current); isExpanded ? next.delete(log.id) : next.add(log.id); return next })} className="text-xs font-semibold text-purple-700 hover:underline">{isExpanded ? 'Hide' : 'View'}</button></td>
                  </tr>
                  {isExpanded && <tr className="bg-violet-50/70"><td colSpan={7} className="px-5 py-3"><dl className="grid gap-2 text-xs sm:grid-cols-4"><div><dt className="font-semibold text-slate-500">Fail reason</dt><dd className="mt-0.5 text-slate-800">{humanize(log.fail_reason)}</dd></div><div><dt className="font-semibold text-slate-500">Face detector</dt><dd className="mt-0.5 text-slate-800">{String(log.details?.detector || '—')}</dd></div><div><dt className="font-semibold text-slate-500">Duration</dt><dd className="mt-0.5 text-slate-800">{log.details?.duration_ms != null ? `${(Number(log.details.duration_ms) / 1000).toFixed(2)} s` : '—'}</dd></div><div><dt className="font-semibold text-slate-500">Subject</dt><dd className="mt-0.5 text-slate-800">{String(log.details?.subject || '—')}</dd></div>{Boolean(log.details?.stage) && <div><dt className="font-semibold text-slate-500">Stage</dt><dd className="mt-0.5 text-slate-700">{String(log.details?.stage ?? '')}</dd></div>}{log.photo_url && <div className="sm:col-span-4"><dt className="font-semibold text-slate-500">Photo source</dt><dd className="mt-0.5 break-all text-slate-700">{log.photo_url}</dd></div>}</dl></td></tr>}
                </Fragment>
              })}</tbody>
            </table>
          </div>
          <Pager total={count} totalPages={totalPages} page={page} onPage={(next) => { setPage(next); setExpanded(new Set()) }} />
        </>}
      </section>
    </div>
  )
}

export default ProcessingLogsPage
