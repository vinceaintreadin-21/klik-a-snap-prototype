import { Fragment, useMemo, useState } from 'react'
import ExcelJS from 'exceljs'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, Search } from 'lucide-react'
import { useAuditLogs } from '../../hooks/useLogs'
import { LOG_PER_PAGE, fmtDate, moduleBadge } from '../../lib/logUtils'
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

const humanize = (value: string) => value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())
const entityName = (model: string) => model === 'Institution' ? 'Client' : model.replace(/s$/, '')

function describeAction(action: string, targetId: number, details: Record<string, unknown> | null) {
  if (action === 'OVERRIDE_ORDER_STATUS') return `Overrode the status of order #${targetId} from ${String(details?.old_status ?? '—')} to ${String(details?.new_status ?? '—')}`
  if (action === 'ASSIGN_OPERATOR') return `Assigned order #${targetId} to ${String(details?.assigned_operator ?? details?.operator ?? 'an operator')}`
  if (action === 'RESET_OPERATOR_PASSWORD') return `Sent a password reset to ${String(details?.operator ?? 'the operator')}`
  if (action === 'CREATE_OPERATOR') return `Registered operator ${String(details?.username ?? '')} and sent an activation invitation`.trim()
  if (action.includes('INSTITUTION')) return `${humanize(action.replace(/_INSTITUTION/g, ' client'))} ${String(details?.name ?? '')}`.trim()
  if (action.includes('ORDER')) return `${humanize(action)} #${targetId}`
  return `${humanize(action)} #${targetId}`
}

const AuditLogPage = () => {
  const [search, setSearch] = useState('')
  const [action, setAction] = useState('')
  const [adminUser, setAdminUser] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [exporting, setExporting] = useState(false)

  const filters = useMemo(() => ({
    search: search || undefined,
    action: action || undefined,
    admin_user: adminUser || undefined,
    date_from: from || undefined,
    date_to: to || undefined,
    page,
    page_size: LOG_PER_PAGE,
  }), [search, action, adminUser, from, to, page])

  const { data, count, totalPages, availableActions, availableAdmins, loading, error, fetchAll } = useAuditLogs(filters)
  const hasFilter = Boolean(search || action || adminUser || from || to)

  const exportToExcel = async () => {
    setExporting(true)
    try {
      const rows = await fetchAll()
      const workbook = new ExcelJS.Workbook()
      const sheet = workbook.addWorksheet('Audit Log')
      sheet.columns = [
        { header: 'When', key: 'when', width: 24 },
        { header: 'Who', key: 'who', width: 24 },
        { header: 'What happened', key: 'what', width: 68 },
        { header: 'Type', key: 'type', width: 18 },
        { header: 'Target ID', key: 'id', width: 14 },
        { header: 'Changes', key: 'changes', width: 60 },
      ]
      rows.forEach((log) => sheet.addRow({
        when: new Date(log.created_at).toLocaleString(),
        who: log.admin_user || 'System',
        what: describeAction(log.action, log.target_id, log.details),
        type: entityName(log.target_model),
        id: log.target_id,
        changes: JSON.stringify(log.details ?? {}),
      }))
      const buffer = await workbook.xlsx.writeBuffer()
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'queuebits-audit-log.xlsx'
      link.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  const clear = () => { setSearch(''); setAction(''); setAdminUser(''); setFrom(''); setTo(''); setPage(1); setExpanded(new Set()) }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1500px] flex-col gap-4 rounded-xl bg-[#f8f5ff] p-3 pb-5 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Audit Log</h1><span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">{count.toLocaleString()} entries</span></div>
        <button onClick={exportToExcel} disabled={exporting || count === 0} className="inline-flex h-10 items-center gap-2 rounded-lg bg-purple-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50"><Download size={15} />{exporting ? 'Preparing…' : 'Export to Excel'}</button>
      </div>

      <section className="rounded-xl border border-violet-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative min-w-[220px] flex-1"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search admin, action, module, or ID" className="h-10 w-full rounded-lg border border-violet-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-purple-400" /></label>
          <label className="relative"><span className="sr-only">Action</span><select value={action} onChange={(event) => { setAction(event.target.value); setPage(1) }} className="h-10 max-w-[200px] appearance-none rounded-lg border border-violet-200 bg-white pl-3 pr-8 text-sm text-slate-700 outline-none focus:border-purple-400"><option value="">All actions</option>{availableActions.map((item) => <option key={item} value={item}>{humanize(item)}</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" /></label>
          <label className="relative"><span className="sr-only">Performed by</span><select value={adminUser} onChange={(event) => { setAdminUser(event.target.value); setPage(1) }} className="h-10 max-w-[190px] appearance-none rounded-lg border border-violet-200 bg-white pl-3 pr-8 text-sm text-slate-700 outline-none focus:border-purple-400"><option value="">Anyone</option>{availableAdmins.map((item) => <option key={item} value={item}>{item}</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" /></label>
          <label className="flex h-10 items-center gap-2 rounded-lg border border-violet-200 bg-white px-3"><CalendarDays size={14} className="text-slate-400" /><input aria-label="From date" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1) }} className="w-[124px] bg-transparent text-xs outline-none" /><span className="text-slate-400">–</span><input aria-label="To date" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1) }} className="w-[124px] bg-transparent text-xs outline-none" /></label>
          {hasFilter && <button onClick={clear} className="px-2 text-xs font-semibold text-purple-700 hover:underline">Clear</button>}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-violet-200 bg-white shadow-sm">
        {loading ? <div className="py-16 text-center text-sm text-slate-500">Loading audit entries…</div> : error ? <div className="py-12 text-center text-sm text-red-600">{error}</div> : data.length === 0 ? <div className="py-16 text-center text-sm text-slate-500">No audit entries match these filters.</div> : <>
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-left">
            <thead><tr className="bg-violet-100 text-[11px] font-bold uppercase tracking-wide text-violet-900"><th className="px-4 py-3">When</th><th className="px-3 py-3">Who</th><th className="px-3 py-3">What happened</th><th className="px-3 py-3">Type</th><th className="px-3 py-3">Target</th><th className="px-4 py-3 text-right">Changes</th></tr></thead>
            <tbody>{data.map((log) => {
              const { date, time } = fmtDate(log.created_at)
              const badge = moduleBadge(entityName(log.target_model))
              const isExpanded = expanded.has(log.id)
              return <Fragment key={log.id}>
                <tr className="border-t border-violet-100 align-top hover:bg-violet-50/50">
                  <td className="whitespace-nowrap px-4 py-3"><span className="block text-xs font-semibold text-slate-800">{date}</span><span className="text-[11px] text-slate-500">{time}</span></td>
                  <td className="px-3 py-3"><span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700"><span className="grid h-7 w-7 place-items-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-800">{(log.admin_user ?? 'SY').slice(0, 2).toUpperCase()}</span>{log.admin_user || 'System'}</span></td>
                  <td className="max-w-[500px] px-3 py-3 text-xs leading-5 text-slate-700">{describeAction(log.action, log.target_id, log.details)}</td>
                  <td className="px-3 py-3"><span className="rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ background: badge.bg, color: badge.text }}>{entityName(log.target_model)}</span></td>
                  <td className="px-3 py-3 font-mono text-xs text-slate-600">#{log.target_id}</td>
                  <td className="px-4 py-3 text-right"><button onClick={() => setExpanded((current) => { const next = new Set(current); isExpanded ? next.delete(log.id) : next.add(log.id); return next })} disabled={!log.details || Object.keys(log.details).length === 0} className="text-xs font-semibold text-purple-700 hover:underline disabled:text-slate-300 disabled:no-underline">{isExpanded ? 'Hide changes' : 'View changes'}</button></td>
                </tr>
                {isExpanded && <tr className="bg-violet-50/70"><td colSpan={6} className="px-5 py-3"><div className="overflow-x-auto"><table className="w-full max-w-3xl text-left text-xs"><thead><tr className="text-[10px] uppercase text-slate-500"><th className="py-1 pr-4">Field</th><th className="py-1 pr-4">Before</th><th className="py-1">After / details</th></tr></thead><tbody>{Object.entries(log.details ?? {}).map(([key, value]) => { const record = value && typeof value === 'object' ? value as Record<string, unknown> : null; return <tr key={key} className="border-t border-violet-100"><td className="py-1.5 pr-4 font-semibold text-slate-700">{humanize(key)}</td><td className="py-1.5 pr-4 text-slate-600">{record && 'before' in record ? String(record.before ?? '—') : '—'}</td><td className="py-1.5 text-slate-700">{record && 'after' in record ? String(record.after ?? '—') : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value)}</td></tr>})}</tbody></table></div></td></tr>}
              </Fragment>
            })}</tbody>
          </table></div>
          <Pager total={count} totalPages={totalPages} page={page} onPage={(next) => { setPage(next); setExpanded(new Set()) }} />
        </>}
      </section>
    </div>
  )
}

export default AuditLogPage
