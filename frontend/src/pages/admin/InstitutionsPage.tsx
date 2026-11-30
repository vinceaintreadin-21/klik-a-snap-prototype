import { useState, useMemo, useEffect } from 'react'
import {
  Plus, Search, ChevronLeft,
  List, LayoutGrid, Ban, CheckCircle2,
  AlertTriangle, X, Building2, RefreshCw, MoreVertical,
  Upload,
} from 'lucide-react'
import { 
  type InstitutionStatus,
  type CleanupStatus,
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
} from '../../hooks/useInstitutions'
import { cn } from '../../lib/utils'
import { useAdminOrders } from '../../hooks/useAdminOrders'

// ── Types ──────────────────────────────────────────────────────────────────────

type InstStatus = InstitutionStatus
type ModalType  = 'create' | 'suspend' | 'activate' | null

interface Institution {
  id: number
  name: string
  address: string
  contact_person: string
  contact_email: string
  contact_phone: string
  logo_url: string | null
  status: InstStatus
  created_at: string
  suspended_at: string | null
  suspended_by__username: string | null
  suspended_reason: string
  contract_ends_at: string | null
  deactivated_at: string | null
  deactivated_reason: string
  cleanup_status: CleanupStatus
cleanup_completed_at: string | null
}

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS_CFG: Record<InstStatus, { bg: string; dot: string; text: string; label: string }> = {
  ACTIVE:    { bg: '#f0fdf4', dot: '#22c55e', text: '#15803d', label: 'Active'    },
  INACTIVE:   { bg: '#f1f5f9', dot: '#94a3b8', text: '#64748b', label: 'Inactive' },
  DEACTIVATED: {bg: '#fef2f2', dot: '#ef4444', text: '#b91c1c', label: 'Deactivated',},
  SUSPENDED: { bg: '#fff7ed', dot: '#f97316', text: '#c2410c', label: 'Suspended' },
}

// ── Pager ──────────────────────────────────────────────────────────────────────

const PER_PAGE = 10

function TablePager({ total, page, totalPages, onPage }: {
  total: number; page: number; totalPages: number; onPage: (p: number) => void
}) {
  const showing = Math.min(PER_PAGE * page, total)
  const from    = (page - 1) * PER_PAGE + 1
  const pages   = Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1)
  if (total === 0) return null
  return (
    <div className="rounded-xl border border-[#eee9f7] bg-white flex items-center justify-between px-3 py-2.5">
      <span className="text-[12px] text-[#434655]">
        Showing <span className="text-[#0b1c30]">{from}–{showing}</span> of{' '}
        <span className="text-[#0b1c30]">{total}</span> clients
      </span>
      <div className="flex items-center gap-1.5">
        <button onClick={() => onPage(Math.max(1, page - 1))} disabled={page === 1}
          className="w-8 h-8 flex items-center justify-center rounded border border-[#e2e8f0] disabled:opacity-40 hover:bg-white transition-colors">
          <ChevronLeft size={12} className="text-[#434655]" />
        </button>
        {pages.map((p) => (
          <button key={p} onClick={() => onPage(p)}
            className={cn('w-8 h-8 flex items-center justify-center rounded text-[13px] font-medium transition-colors',
              page === p ? 'bg-[#7e22ce] text-white' : 'text-[#434655] hover:bg-white border border-transparent hover:border-[#e2e8f0]')}>
            {p}
          </button>
        ))}
        {totalPages > 5 && <span className="w-8 h-8 flex items-center justify-center text-[13px] text-[#434655]">…</span>}
        <button onClick={() => onPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}
          className="w-8 h-8 flex items-center justify-center rounded border border-[#e2e8f0] disabled:opacity-40 hover:bg-white transition-colors">
        </button>
      </div>
    </div>
  )
}

// ── Account Status Modal (suspend / activate) ──────────────────────────────────

function AccountStatusModal({
  action, inst, loading, error, onConfirm, onClose,
}: {
  action: 'suspend' | 'activate'
  inst: Institution
  loading: boolean
  error: string | null
  onConfirm: (reason?: string) => Promise<boolean>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [done, setDone]     = useState(false)
  const isSuspend = action === 'suspend'

  if (done) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
        <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[420px] p-8 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4"
            style={{ background: isSuspend ? '#fff7ed' : '#dcfce7' }}>
            {isSuspend
              ? <Ban size={26} className="text-[#f97316]" />
              : <CheckCircle2 size={26} className="text-[#166534]" />}
          </div>
          <h3 className="text-[18px] font-bold text-[#0b1c30] mb-2">
            {isSuspend ? 'Client Suspended' : 'Client Activated'}
          </h3>
          <p className="text-[14px] text-[#64748b] leading-6 mb-6">
            {isSuspend
              ? `${inst.name} has been suspended. Its records and assets have been retained.`
              : `${inst.name} is now active and can place new orders immediately.`}
          </p>
          <button onClick={onClose}
            className="px-6 py-2.5 rounded-lg bg-[#7e22ce] text-white text-[14px] font-semibold hover:bg-[#6b21a8] transition-colors">
            Done
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[460px] flex flex-col overflow-hidden">

        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
              style={{ background: isSuspend ? '#fff7ed' : '#f0fdf4' }}>
              {isSuspend
                ? <Ban size={18} className="text-[#f97316]" />
                : <CheckCircle2 size={18} className="text-[#22c55e]" />}
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#0b1c30]">
                {isSuspend ? 'Suspend Client' : 'Activate Client'}
              </h2>
              <p className="text-[13px] text-[#64748b] mt-0.5">
                {isSuspend
                  ? 'Assets will be purged. This is logged to the Audit Log.'
                  : 'Access will be restored immediately.'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors">
            <X size={16} className="text-[#64748b]" />
          </button>
        </div>

        {/* Client card */}
        <div className="mx-6 mb-4 flex items-center gap-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-3">
          <div className="w-10 h-10 rounded-lg bg-[#f3e8ff] flex items-center justify-center shrink-0">
            <Building2 size={18} className="text-[#7e22ce]" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[#0b1c30] truncate">{inst.name}</div>
            <div className="text-[12px] text-[#64748b] truncate">{inst.contact_person} · {inst.contact_email}</div>
          </div>
        </div>

        {/* Warning / info banner */}
        <div className={cn('mx-6 mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 border',
          isSuspend ? 'bg-[#fff7ed] border-[#fed7aa]' : 'bg-[#f0fdf4] border-[#bbf7d0]')}>
          {isSuspend
            ? <AlertTriangle size={14} className="text-[#f97316] shrink-0 mt-0.5" />
            : <CheckCircle2 size={14} className="text-[#22c55e] shrink-0 mt-0.5" />}
          <p className={cn('text-[13px] leading-5', isSuspend ? 'text-[#92400e]' : 'text-[#166534]')}>
            {isSuspend
              ? 'Suspension is temporary. Orders, subject records and assets will not be deleted.'
              : 'The client will regain full access and can log in and place new orders immediately.'}
          </p>
        </div>

        <div className="px-6 pb-6 flex flex-col gap-4">
          {isSuspend && (
            <div>
              <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">
                Reason <span className="text-[#94a3b8] font-normal">(optional)</span>
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the reason for suspension…"
                rows={2}
                className="w-full border border-[#e2e8f0] rounded-xl px-4 py-3 text-[14px] text-[#0b1c30] placeholder-[#94a3b8] resize-none focus:outline-none focus:border-[#7e22ce] focus:ring-1 focus:ring-[#7e22ce]"
              />
            </div>
          )}

          {error && (
            <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-700">{error}</div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#e2e8f0] text-[14px] font-medium text-[#434655] hover:bg-[#f8fafc] transition-colors">
              Cancel
            </button>
            <button
              onClick={async () => {
                const success = await onConfirm(reason || undefined)
                if (success) setDone(true)
              }}
              disabled={loading}
              className={cn(
                'px-5 py-2 rounded-lg text-white text-[14px] font-semibold transition-colors flex items-center gap-2 disabled:opacity-40',
                isSuspend ? 'bg-[#b91c1c] hover:bg-[#991b1b]' : 'bg-[#15803d] hover:bg-[#166534]',
              )}>
              {loading
                ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                : isSuspend ? <Ban size={14} /> : <CheckCircle2 size={14} />}
              {loading ? 'Saving…' : isSuspend ? 'Suspend Client' : 'Activate Client'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Register Client Modal ──────────────────────────────────────────────────────

function CreateInstitutionModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const { createInstitution, loading, error } = useCreateInstitution()
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '', email: '', username: '', contact_person: '', contact_phone: '',
    address: '', order_quota: '', contract_ends_at: '',
  })

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setLogoFile(file)
      setLogoPreview(URL.createObjectURL(file))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await createInstitution({
      ...form,
      logo: logoFile ?? undefined,
      order_quota: form.order_quota ? parseInt(form.order_quota) : null,
      contract_ends_at: form.contract_ends_at || null,
    })
    if (res) { onSuccess(); onClose() }
  }

  const fields: { name: keyof typeof form; label: string; type: string; required?: boolean }[] = [
    { name: 'name',           label: 'Client Name', type: 'text',  required: true },
    { name: 'username',       label: 'Username',         type: 'text',  required: true },
    { name: 'email',          label: 'Contact Email',    type: 'email', required: true },
    { name: 'contact_person', label: 'Contact Person',   type: 'text',  required: true },
    { name: 'contact_phone',  label: 'Phone',            type: 'text'  },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[540px] max-h-[90vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#f3e8ff] flex items-center justify-center">
              <Building2 size={16} className="text-[#7e22ce]" />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#0b1c30]">Register Client</h2>
              <p className="text-[12px] text-[#64748b] mt-0.5">An activation email will be sent to the contact</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors">
            <X size={16} className="text-[#64748b]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4">

          {/* Logo upload */}
          <div>
            <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">Logo</label>
            <label className={cn(
              'flex items-center gap-3 border-2 border-dashed rounded-xl px-4 py-3 cursor-pointer transition-colors',
              logoPreview ? 'border-[#7e22ce] bg-[#faf5ff]' : 'border-[#e2e8f0] hover:border-[#7e22ce] hover:bg-[#f8fafc]',
            )}>
              {logoPreview ? (
                <img src={logoPreview} alt="logo" className="w-10 h-10 rounded-lg object-cover shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-[#f3e8ff] flex items-center justify-center shrink-0">
                  <Upload size={16} className="text-[#7e22ce]" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[#0b1c30]">
                  {logoFile ? logoFile.name : 'Upload client logo'}
                </div>
                <div className="text-[11px] text-[#94a3b8]">PNG, JPG up to 5MB</div>
              </div>
              <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
            </label>
          </div>

          {/* Text fields */}
          <div className="grid grid-cols-2 gap-3">
            {fields.map((f) => (
              <div key={f.name} className={f.name === 'name' || f.name === 'email' || f.name === 'username' ? 'col-span-2' : ''}>
                <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">
                  {f.label} {f.required && <span className="text-red-600">*</span>}
                </label>
                <input
                  name={f.name}
                  type={f.type}
                  value={form[f.name]}
                  onChange={handleChange}
                  required={f.required}
                  disabled={loading}
                  className="w-full border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[14px] text-[#0b1c30] placeholder-[#94a3b8] focus:outline-none focus:border-[#7e22ce] focus:ring-1 focus:ring-[#7e22ce]"
                />
              </div>
            ))}
          </div>

          {/* Address */}
          <div>
            <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">Address</label>
            <textarea
              name="address"
              value={form.address}
              onChange={handleChange}
              rows={2}
              disabled={loading}
              className="w-full border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[14px] text-[#0b1c30] placeholder-[#94a3b8] resize-none focus:outline-none focus:border-[#7e22ce] focus:ring-1 focus:ring-[#7e22ce]"
            />
          </div>

          {/* Order quota + contract date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">
                Order Quota <span className="text-[#94a3b8] font-normal">(blank = unlimited)</span>
              </label>
              <input
                name="order_quota"
                type="number"
                min="1"
                value={form.order_quota}
                onChange={handleChange}
                disabled={loading}
                placeholder="e.g. 10"
                className="w-full border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[14px] text-[#0b1c30] placeholder-[#94a3b8] focus:outline-none focus:border-[#7e22ce] focus:ring-1 focus:ring-[#7e22ce]"
              />
            </div>
            <div>
              <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">
                Contract End Date <span className="text-[#94a3b8] font-normal">(optional)</span>
              </label>
              <input
                name="contract_ends_at"
                type="date"
                value={form.contract_ends_at}
                onChange={handleChange}
                disabled={loading}
                className="w-full border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[14px] text-[#0b1c30] focus:outline-none focus:border-[#7e22ce] focus:ring-1 focus:ring-[#7e22ce]"
              />
            </div>
          </div>

          {error && (
            <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-700">{error}</div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={loading}
              className="px-4 py-2 rounded-lg border border-[#e2e8f0] text-[14px] font-medium text-[#434655] hover:bg-[#f8fafc] transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={loading || !form.name || !form.email || !form.contact_person}
              className="px-5 py-2 rounded-lg bg-[#7e22ce] text-white text-[14px] font-semibold hover:bg-[#6b21a8] disabled:opacity-40 transition-colors flex items-center gap-2">
              {loading
                ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Creating…</>
                : <><Building2 size={14} /> Register Client</>}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function InstitutionCleanupStatus({ inst }: { inst: Institution }) {
  if (inst.status !== 'DEACTIVATED') return null
  const labels: Record<CleanupStatus, string> = {
    NOT_STARTED: 'Cleanup not started',
    PENDING: 'Cleanup pending',
    RUNNING: 'Cleanup running',
    COMPLETED: 'Data deleted',
    FAILED: 'Cleanup failed — retry required',
  }
  return (
    <div className="mt-1 text-xs text-gray-600">
      {labels[inst.cleanup_status] ?? 'Cleanup status unavailable'}
    </div>
  )
}

function ClientActionsMenu({ inst, onActivate, onSuspend, onDeactivate, onView, disabled = false }: {
  inst: Institution
  onActivate: (inst: Institution) => void
  onSuspend: (inst: Institution) => void
  onDeactivate: (inst: Institution) => void
  onView: (inst: Institution) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button type="button" aria-label={`More actions for ${inst.name}`} aria-expanded={open} disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50">
        <MoreVertical size={14} />
      </button>
      {open && <>
        <button aria-label="Close client actions" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
        <div className="absolute right-0 top-8 z-20 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <button onClick={() => { setOpen(false); onView(inst) }} className="w-full rounded-md px-2.5 py-2 text-left text-[11px] text-slate-700 hover:bg-slate-50">View Details</button>
          {inst.status !== 'DEACTIVATED' && (inst.status === 'ACTIVE'
            ? <button onClick={() => { setOpen(false); onSuspend(inst) }} disabled={disabled} className="w-full rounded-md px-2.5 py-2 text-left text-[11px] text-slate-700 hover:bg-slate-50">Suspend</button>
            : <button onClick={() => { setOpen(false); onActivate(inst) }} disabled={disabled} className="w-full rounded-md px-2.5 py-2 text-left text-[11px] text-green-700 hover:bg-green-50">Reactivate</button>)}
          {inst.status === 'DEACTIVATED' && inst.cleanup_status === 'FAILED'
            ? <button onClick={() => { setOpen(false); onDeactivate(inst) }} disabled={disabled} className="w-full rounded-md px-2.5 py-2 text-left text-[11px] text-red-600 hover:bg-red-50">Retry Cleanup</button>
            : inst.status !== 'DEACTIVATED' && <button onClick={() => { setOpen(false); onDeactivate(inst) }} disabled={disabled} className="w-full rounded-md px-2.5 py-2 text-left text-[11px] text-red-600 hover:bg-red-50">Deactivate</button>}
        </div>
      </>}
    </div>
  )
}

function ClientDetailsModal({ client, orderCount, onClose }: { client: Institution; orderCount: number; onClose: () => void }) {
  const cfg = STATUS_CFG[client.status]
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Close client details" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-labelledby="client-details-title" className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Client details</p><h2 id="client-details-title" className="mt-1 text-xl font-bold text-slate-900">{client.name}</h2></div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
        </div>
        <div className="mt-5 flex items-center justify-between rounded-xl bg-slate-50 p-4"><span className="text-sm text-slate-600">Status</span><span className="rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: cfg.bg, color: cfg.text }}>{cfg.label}</span></div>
        <dl className="mt-4 space-y-3 text-sm"><div><dt className="text-xs text-slate-500">Contact person</dt><dd className="font-medium text-slate-800">{client.contact_person}</dd></div><div><dt className="text-xs text-slate-500">Email</dt><dd className="font-medium text-slate-800">{client.contact_email}</dd></div><div><dt className="text-xs text-slate-500">Address</dt><dd className="font-medium text-slate-800">{client.address || '—'}</dd></div><div><dt className="text-xs text-slate-500">Orders</dt><dd className="font-medium text-slate-800">{orderCount} {orderCount === 1 ? 'order' : 'orders'}</dd></div></dl>
        <div className="mt-6 flex justify-end"><button onClick={onClose} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">Close</button></div>
      </section>
    </div>
  )
}

// ── Grid card ──────────────────────────────────────────────────────────────────

function InstitutionCard({
  inst, selected, onToggle, onSuspend, onActivate, onDeactivate, onView, orderCount, disabled,
}: {
  inst: Institution
  selected: boolean
  onToggle: () => void
  onSuspend: (i: Institution) => void
  onActivate: (i: Institution) => void
  onDeactivate: (i: Institution) => void
  onView: (i: Institution) => void
  orderCount: number
  disabled: boolean
}) {
  const cfg = STATUS_CFG[inst.status]
  const headerBg = inst.status === 'ACTIVE' ? '#f3e8ff' : cfg.bg
  return (
    <div className={cn(
      'overflow-visible rounded-xl border bg-white transition-all hover:shadow-md cursor-default',
      selected ? 'border-[#7e22ce] shadow-[0px_0px_0px_2px_rgba(126,34,206,0.14)]' : 'border-[#e2e8f0]',
    )}>
      <div className="flex h-8 items-center justify-between gap-2 rounded-t-xl px-2.5" style={{ background: headerBg }}>
        <div className="flex items-center gap-1.5"><input aria-label={`Select ${inst.name}`} type="checkbox" checked={selected} onChange={onToggle} className="h-3 w-3 accent-violet-600" /><span className="text-[9px] font-bold text-slate-500">#{inst.id}</span></div>
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[8px] font-bold" style={{ background: cfg.bg, color: cfg.text }}><span className="h-1 w-1 rounded-full" style={{ background: cfg.dot }} />{cfg.label}</span>
      </div>
      <div className="p-2.5">
        <div className="flex min-h-[34px] items-start gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-100 text-[9px] font-bold text-violet-700">{inst.logo_url ? <img src={inst.logo_url} alt="" className="h-full w-full object-cover" /> : inst.name.slice(0, 2).toUpperCase()}</div>
          <div className="min-w-0"><p className="text-[10px] font-bold leading-4 text-slate-800">{inst.name}</p><p className="line-clamp-2 text-[8px] leading-3 text-slate-500">{inst.address || 'Address unavailable'}</p></div>
        </div>
        <div className="mt-1.5 grid grid-cols-[1fr_auto] gap-2 border-t border-slate-100 pt-1.5">
          <div className="min-w-0"><p className="text-[7px] font-semibold uppercase tracking-wide text-slate-400">Contact person</p><p className="truncate text-[8px] font-semibold text-slate-700">{inst.contact_person}</p><p className="truncate text-[8px] text-slate-500">{inst.contact_email}</p></div>
          <div className="text-right"><p className="text-[7px] font-semibold uppercase tracking-wide text-slate-400">Orders</p><p className="text-sm font-bold text-violet-700">{orderCount}</p></div>
        </div>
        <InstitutionCleanupStatus inst={inst} />
        <div className="mt-2 flex items-center gap-1.5">
          <button onClick={() => onView(inst)} className="h-7 flex-1 rounded-md bg-violet-600 px-2 text-[9px] font-bold text-white hover:bg-violet-700">View Client</button>
          <ClientActionsMenu inst={inst} onActivate={onActivate} onSuspend={onSuspend} onDeactivate={onDeactivate} onView={onView} disabled={disabled} />
        </div>
      </div>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

const InstitutionsPage = () => {
  const { institutions, loading, error, refetch } = useInstitutions()
  const { orders: clientOrders } = useAdminOrders()
  const updateInst = useUpdateInstitution()

  const [modal, setModal]    = useState<ModalType>(null)
  const [selInst, setSelInst] = useState<Institution | null>(null)
  const [rowSel, setRowSel]  = useState<Set<number>>(new Set())
  const [view, setView]      = useState<'table' | 'grid'>('table')
  const [viewClient, setViewClient] = useState<Institution | null>(null)

  // Filters
  const [search, setSearch]     = useState('')
  const [statusF, setStatusF]   = useState<InstStatus | ''>('')
  const [page, setPage]         = useState(1)

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const toast = (msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(null), 3000) }

  useEffect(() => { setPage(1) }, [search, statusF])

  const list = institutions as Institution[]

  const filtered = useMemo(() => list.filter((inst) => {
    const q = search.toLowerCase()
    const matchSearch = !q ||
      inst.name.toLowerCase().includes(q) ||
      inst.contact_person.toLowerCase().includes(q) ||
      inst.contact_email.toLowerCase().includes(q)
    const matchStatus = !statusF || inst.status === statusF
    return matchSearch && matchStatus
  }), [list, search, statusF])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE))
  const pageData   = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  const allRowsSel = pageData.length > 0 && pageData.every((i) => rowSel.has(i.id))
  const toggleAll  = () => setRowSel(allRowsSel ? new Set() : new Set(pageData.map((i) => i.id)))
  const toggleRow  = (id: number) => {
    const next = new Set(rowSel); next.has(id) ? next.delete(id) : next.add(id); setRowSel(next)
  }

  const openModal = (m: ModalType, inst: Institution) => { updateInst.clearError(); setSelInst(inst); setModal(m) }
  const closeModal = () => { setModal(null); setSelInst(null) }

  const totalCount    = list.length
  const activeCount   = list.filter((i) => i.status === 'ACTIVE').length
  const inactiveCount = list.filter((i) => i.status === 'INACTIVE').length
  const suspendCount  = list.filter((i) => i.status === 'SUSPENDED').length
  const deactivatedCount = list.filter((i) => i.status === 'DEACTIVATED').length
  const orderCounts = useMemo(() => clientOrders.reduce<Record<number, number>>((counts, order) => {
    counts[order.institution_id] = (counts[order.institution_id] ?? 0) + 1
    return counts
  }, {}), [clientOrders])

  const handleSuspend = async (reason?: string): Promise<boolean> => {
    if (!selInst || updateInst.loading) return false
    const result = await updateInst.updateInstitution(selInst.id, {
      status: 'SUSPENDED',
      suspended_reason: reason,
    })
    if (!result) return false
    await refetch()
    toast('Client suspended')
    return true
  }

  const handleActivate = async (): Promise<boolean> => {
    if (!selInst || updateInst.loading || selInst.status === 'DEACTIVATED') return false
    const result = await updateInst.updateInstitution(selInst.id, { status: 'ACTIVE' })
    if (!result) return false
    await refetch()
    toast('Client reactivated')
    return true
  }

  const [deactivationTarget, setDeactivationTarget] = useState<Institution | null>(null)
  const [deactivationReason, setDeactivationReason] = useState('')
  const [deletionConfirmed, setDeletionConfirmed] = useState(false) 

  const openDeactivation = (inst: Institution) => {
    updateInst.clearError()
    setDeactivationReason('')
    setDeletionConfirmed(false)
    setDeactivationTarget(inst)
  }

  const handleDeactivate = async () => {
    if (
      !deactivationTarget ||
      !deactivationReason.trim() ||
      !deletionConfirmed ||
      updateInst.loading
    ) {
      return
    }

    const result = await updateInst.updateInstitution(
      deactivationTarget.id,
      {
        status: 'DEACTIVATED',
        deactivated_reason: deactivationReason.trim(),
        confirm_deletion: true,
      }
    )

    await refetch()

    if (!result) return

    if (result.cleanup_status === 'COMPLETED') {
      toast('Client deactivated. Orders, subjects and assets deleted.')
      setDeactivationTarget(null)
    }
  }

  return (
      <div className="flex flex-col gap-3">

      {/* Page header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2"><h1 className="text-[22px] font-bold text-[#0b1c30] tracking-tight">Clients</h1><span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">{totalCount} total</span></div>
        </div>
        <button
          onClick={() => setModal('create')}
          className="flex items-center gap-2 bg-[#7e22ce] text-white text-[14px] font-semibold px-5 py-2.5 rounded-lg hover:bg-[#6b21a8] transition-colors shadow-sm"
        >
          <Plus size={14} />
          Register Client
        </button>
      </div>

      {/* Filters + view toggle */}
      <div className="rounded-xl border border-[#e9e3f5] bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'All', value: '' as InstStatus | '', count: totalCount },
              { label: 'Active', value: 'ACTIVE' as InstStatus, count: activeCount },
              { label: 'Inactive', value: 'INACTIVE' as InstStatus, count: inactiveCount },
              { label: 'Suspended', value: 'SUSPENDED' as InstStatus, count: suspendCount },
              { label: 'Deactivated', value: 'DEACTIVATED' as InstStatus, count: deactivatedCount },
            ].map((tab) => <button key={tab.label} onClick={() => setStatusF(tab.value)} aria-pressed={statusF === tab.value} className={cn('h-8 rounded-md border px-2.5 text-[10px] font-medium transition-colors', statusF === tab.value ? 'border-violet-200 bg-violet-100 text-violet-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
              {tab.label}<span className={cn('ml-1.5 rounded px-1 py-0.5 text-[8px]', statusF === tab.value ? 'bg-white/80' : 'bg-slate-100')}>{tab.count}</span>
            </button>)}
          </div>
          <div className="relative ml-auto min-w-[170px] flex-1 sm:max-w-[240px]">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" placeholder="Search clients…" aria-label="Search clients" value={search} onChange={(event) => setSearch(event.target.value)} className="h-8 w-full rounded-md border border-slate-200 pl-8 pr-2 text-[10px] outline-none placeholder:text-slate-400 focus:border-violet-400" />
          </div>
          <button aria-label="Refresh clients" onClick={() => refetch()} className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"><RefreshCw size={12} /></button>
          {/* Keep the view toggle at its existing end-of-toolbar position. */}
          <div className="flex items-center rounded-md bg-violet-50 p-0.5">
            <button onClick={() => setView('table')}
              className={cn('flex h-7 w-7 items-center justify-center rounded transition-colors',
                view === 'table' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-400 hover:bg-white/60')}>
              <List size={13} />
            </button>
            <button onClick={() => setView('grid')}
              className={cn('flex h-7 w-7 items-center justify-center rounded transition-colors',
                view === 'grid' ? 'bg-white text-violet-700 shadow-sm' : 'text-slate-400 hover:bg-white/60')}>
              <LayoutGrid size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-4 text-[13px] text-red-700">{error}</div>
      )}

      {/* Table view */}
      {view === 'table' && (
        <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-sm overflow-hidden">
          {/* Bulk bar */}
          {rowSel.size > 0 && (
            <div className="bg-[#7e22ce] flex items-center justify-between px-6 py-2.5">
              <div className="flex items-center gap-4">
                <span className="text-white text-[13px] font-medium">{rowSel.size} selected</span>
                <div className="w-px h-4 bg-white/30" />
                {['Export', 'Deactivate All'].map((a) => (
                  <button key={a} className="text-white text-[13px] font-medium px-3 py-1 rounded hover:bg-white/10 transition-colors">{a}</button>
                ))}
              </div>
              <button onClick={() => setRowSel(new Set())}
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors">
                <X size={15} className="text-white" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-14 flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-[#7e22ce] border-t-transparent rounded-full animate-spin" />
              <p className="text-[13px] text-[#64748b]">Loading clients…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 text-center text-[14px] text-[#64748b]">No clients found.</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead>
                    <tr className="bg-[#f8fafc] border-b border-[#f1f5f9]">
                      <th className="w-12 px-5 py-3">
                        <input type="checkbox" checked={allRowsSel} onChange={toggleAll}
                          className="w-4 h-4 rounded border-[#cbd5e1] accent-[#7e22ce] cursor-pointer" />
                      </th>
                      <th className="text-left px-4 py-3 text-[9px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Client</th>
                      <th className="text-left px-4 py-3 text-[9px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Status</th>
                      <th className="text-left px-4 py-3 text-[9px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Contact Person</th>
                      <th className="text-center px-4 py-3 text-[9px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Orders</th>
                      <th className="text-right px-4 py-3 text-[9px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageData.map((inst) => {
                      const cfg    = STATUS_CFG[inst.status]
                      const isSel  = rowSel.has(inst.id)
                      return (
                        <tr key={inst.id} className={cn('border-t border-[#f1f5f9] hover:bg-[#faf8ff] transition-colors', isSel && 'bg-[#f8f4ff]')}>
                          <td className="w-9 px-3 py-2.5">
                            <input type="checkbox" checked={isSel} onChange={() => toggleRow(inst.id)}
                              className="w-3.5 h-3.5 rounded border-[#cbd5e1] accent-[#7e22ce] cursor-pointer" />
                          </td>
                          <td className="px-4 py-2.5 min-w-[180px]">
                            <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-[#f3e8ff] text-[9px] font-bold text-violet-700 flex items-center justify-center overflow-hidden shrink-0">
                              {inst.logo_url
                                ? <img src={inst.logo_url} alt="" className="w-full h-full object-cover" />
                                : inst.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0"><div className="truncate text-[10px] font-semibold text-[#0b1c30]">{inst.name}</div><div className="max-w-[210px] truncate text-[8px] text-[#64748b]">{inst.address || '—'}</div></div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[8px] font-bold"
                              style={{ background: cfg.bg, color: cfg.text }}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: cfg.dot }} />
                              {cfg.label}
                            </span>
                            {inst.status === 'DEACTIVATED' && <InstitutionCleanupStatus inst={inst} />}
                          </td>
                          <td className="px-4 py-2.5 min-w-[155px]">
                            <div className="truncate text-[9px] font-medium text-[#0b1c30]">{inst.contact_person}</div>
                            <div className="truncate text-[8px] text-[#64748b]">{inst.contact_email}</div>
                          </td>
                          <td className="px-4 py-2.5 text-center text-[9px] text-slate-600">{orderCounts[inst.id] ?? 0} {orderCounts[inst.id] === 1 ? 'order' : 'orders'}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button onClick={() => setViewClient(inst)} className="whitespace-nowrap rounded-md bg-violet-600 px-2.5 py-1.5 text-[9px] font-semibold text-white hover:bg-violet-700">View Client</button>
                              <ClientActionsMenu inst={inst} onActivate={(i) => openModal('activate', i)} onSuspend={(i) => openModal('suspend', i)} onDeactivate={openDeactivation} onView={setViewClient} disabled={updateInst.loading} />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Grid view */}
      {view === 'grid' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <div className="col-span-3 py-14 text-center text-[13px] text-[#64748b]">Loading clients…</div>
          ) : filtered.length === 0 ? (
            <div className="col-span-3 py-14 text-center text-[13px] text-[#64748b]">No clients found.</div>
          ) : pageData.map((inst) => (
            <InstitutionCard
              key={inst.id}
              inst={inst}
              selected={rowSel.has(inst.id)}
              onToggle={() => toggleRow(inst.id)}
              onSuspend={(i) => openModal('suspend', i)}
              onActivate={(i) => openModal('activate', i)}
              onDeactivate={openDeactivation}
              onView={setViewClient}
              orderCount={orderCounts[inst.id] ?? 0}
              disabled={updateInst.loading}
            />
          ))}
        </div>
      )}

      {!loading && filtered.length > 0 && <TablePager total={filtered.length} page={page} totalPages={totalPages} onPage={setPage} />}

      {/* Modals */}
      {modal === 'create' && (
        <CreateInstitutionModal
          onClose={closeModal}
          onSuccess={() => { refetch(); toast('Client registered'); closeModal() }}
        />
      )}

      
      {modal === 'suspend' && selInst && (
        <AccountStatusModal
          action="suspend"
          inst={selInst}
          loading={updateInst.loading}
          error={updateInst.error}
          onConfirm={handleSuspend}
          onClose={closeModal}
        />
      )}
      {modal === 'activate' && selInst && (
        <AccountStatusModal
          action="activate"
          inst={selInst}
          loading={updateInst.loading}
          error={updateInst.error}
          onConfirm={handleActivate}
          onClose={closeModal}
        />
      )}

      {viewClient && <ClientDetailsModal client={viewClient} orderCount={orderCounts[viewClient.id] ?? 0} onClose={() => setViewClient(null)} />}

      {deactivationTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivation-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2
              id="deactivation-title"
              className="text-lg font-semibold text-red-700"
            >
              End contract and delete data
            </h2>
      
            <p className="mt-3 text-sm text-gray-700">
              Deactivate {deactivationTarget.name} and its coordinator accounts.
              Permanently delete its orders, subject records, photos, ID cards,
              QR codes and other associated assets.
            </p>
      
            <p className="mt-2 text-sm font-semibold text-red-700">
              This action cannot be undone.
            </p>
      
            <label className="mt-4 block text-sm font-medium">
              Deactivation reason
              <textarea
                value={deactivationReason}
                onChange={(event) =>
                  setDeactivationReason(event.target.value)
                }
                disabled={updateInst.loading}
                rows={3}
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
      
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={deletionConfirmed}
                onChange={(event) =>
                  setDeletionConfirmed(event.target.checked)
                }
                disabled={updateInst.loading}
                className="mt-1"
              />
              I confirm permanent deletion of this client’s orders,
              subject records and assets.
            </label>
      
            {updateInst.error && (
              <p role="alert" className="mt-4 text-sm text-red-700">
                {updateInst.error}
              </p>
            )}
      
            {updateInst.loading && (
              <p role="status" className="mt-4 text-sm text-gray-600">
                Deactivating and deleting data. Please wait.
              </p>
            )}
      
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeactivationTarget(null)}
                disabled={updateInst.loading}
                className="rounded-lg border px-4 py-2 disabled:opacity-50"
              >
                Close
              </button>
      
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={
                  updateInst.loading ||
                  !deactivationReason.trim() ||
                  !deletionConfirmed
                }
                className="rounded-lg bg-red-700 px-4 py-2 text-white disabled:opacity-50"
              >
                {updateInst.loading ? 'Deleting…' : 'Deactivate and delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 bg-[#166534] text-white px-5 py-3.5 rounded-xl shadow-lg flex items-center gap-3 z-50">
          <CheckCircle2 size={16} />
          <span className="text-[14px] font-semibold">{toastMsg}</span>
        </div>
      )}
    </div>
  )
}

export default InstitutionsPage
