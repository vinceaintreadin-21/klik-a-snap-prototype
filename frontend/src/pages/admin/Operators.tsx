import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  UserPlus, ChevronRight, ChevronLeft, MoreVertical,
  UserCheck, UserX, X, Search,
  Lock, Trash2, CheckCircle2, Ban, AlertTriangle, Copy, Check,
} from 'lucide-react'
import {
  useOperators,
  useUpdateOperator,
  useDeleteOperator,
  useCreateOperator,
  useResetPassword,
} from '../../hooks/useOperators'
import type { Operator } from '../../hooks/useOperators'
import { cn } from '../../lib/utils'

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS_CFG = {
  active:   { bg: '#ecfdf5', dot: '#059669', text: '#047857', label: 'Active'   },
  inactive: { bg: '#f1f5f9', dot: '#94a3b8', text: '#64748b', label: 'Inactive' },
}

// ── Workload helpers ───────────────────────────────────────────────────────────
const WORKLOAD_CFG: Record<string, { barColor: string; labelColor: string; label: string }> = {
  Idle:   { barColor: 'transparent', labelColor: '#94a3b8', label: 'Idle'   },
  Low:    { barColor: '#7e22ce',     labelColor: '#7e22ce', label: 'Low'    },
  Medium: { barColor: '#f97316',     labelColor: '#ea580c', label: 'Medium' },
  High:   { barColor: '#ba1a1a',     labelColor: '#ba1a1a', label: 'High'   },
}

function deriveWorkload(activeOrderCount: number): { level: string; pct: number } {
  const pct = Math.min(Math.round((activeOrderCount / 8) * 100), 100)
  if (activeOrderCount === 0) return { level: 'Idle', pct: 0 }
  if (activeOrderCount <= 2) return { level: 'Low', pct }
  if (activeOrderCount <= 5) return { level: 'Medium', pct }
  return { level: 'High', pct }
}

// ── Workload bar ───────────────────────────────────────────────────────────────

function WorkloadBar({ pct, level }: { pct: number; level: string }) {
  const cfg = WORKLOAD_CFG[level] ?? WORKLOAD_CFG['Idle']
  return (
    <div className="flex w-[116px] flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold leading-none" style={{ color: cfg.labelColor }}>
          {pct}%
        </span>
        <span className="text-[9px] font-medium text-[#64748b] leading-none">{level === 'Idle' ? 'No orders' : cfg.label}</span>
      </div>
      <div className="h-1.5 rounded-full bg-[#f1f5f9] overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: cfg.barColor }} />
      </div>
    </div>
  )
}

// ── Pager ──────────────────────────────────────────────────────────────────────

function TablePager({
  total, page, totalPages, onPage,
}: {
  total: number; page: number; totalPages: number; onPage: (p: number) => void
}) {
  const perPage = 10
  const showing = Math.min(perPage * page, total)
  const from = (page - 1) * perPage + 1

  const pages = useMemo(() => {
    const p: number[] = []
    for (let i = 1; i <= Math.min(totalPages, 5); i++) p.push(i)
    return p
  }, [totalPages])

  if (total === 0) return null

  return (
    <div className="bg-[#f8fafc] border-t border-[#f1f5f9] flex items-center justify-between px-6 py-4">
      <span className="text-[12px] text-[#434655]">
        Showing <span className="text-[#0b1c30]">{from}–{showing}</span> of{' '}
        <span className="text-[#0b1c30]">{total}</span> operators
      </span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page === 1}
          className="w-8 h-8 flex items-center justify-center rounded border border-[#e2e8f0] disabled:opacity-40 hover:bg-white transition-colors"
        >
          <ChevronLeft size={12} className="text-[#434655]" />
        </button>
        {pages.map((p) => (
          <button
            key={p}
            onClick={() => onPage(p)}
            className={cn(
              'w-8 h-8 flex items-center justify-center rounded text-[13px] font-medium transition-colors',
              page === p
                ? 'bg-[#7e22ce] text-white'
                : 'text-[#434655] hover:bg-white border border-transparent hover:border-[#e2e8f0]',
            )}
          >
            {p}
          </button>
        ))}
        {totalPages > 5 && (
          <span className="w-8 h-8 flex items-center justify-center text-[13px] text-[#434655]">…</span>
        )}
        <button
          onClick={() => onPage(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          className="w-8 h-8 flex items-center justify-center rounded border border-[#e2e8f0] disabled:opacity-40 hover:bg-white transition-colors"
        >
          <ChevronRight size={12} className="text-[#434655]" />
        </button>
      </div>
    </div>
  )
}

// ── Account Status Modal (activate / deactivate) ───────────────────────────────

function AccountStatusModal({
  action, op, loading, error, onConfirm, onClose,
}: {
  action: 'activate' | 'deactivate'
  op: Operator
  loading: boolean
  error: string | null
  onConfirm: () => void
  onClose: () => void
}) {
  const [done, setDone] = useState(false)
  const isDeactivate = action === 'deactivate'

  if (done) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
        <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[420px] p-8 flex flex-col items-center text-center">
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center mb-4"
            style={{ background: isDeactivate ? '#fee2e2' : '#dcfce7' }}
          >
            {isDeactivate
              ? <Ban size={26} className="text-[#b91c1c]" />
              : <CheckCircle2 size={26} className="text-[#166534]" />}
          </div>
          <h3 className="text-[18px] font-bold text-[#0b1c30] mb-2">
            {isDeactivate ? 'Account Deactivated' : 'Account Activated'}
          </h3>
          <p className="text-[14px] text-[#64748b] leading-6 mb-6">
            {isDeactivate
              ? `${op.user__username} has been deactivated. Their access has been revoked.`
              : `${op.user__username} is now active and can resume work immediately.`}
          </p>
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-lg bg-[#7e22ce] text-white text-[14px] font-semibold hover:bg-[#6b21a8] transition-colors"
          >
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

        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
              style={{ background: isDeactivate ? '#fff7ed' : '#f0fdf4' }}
            >
              {isDeactivate
                ? <Ban size={18} className="text-[#f97316]" />
                : <UserCheck size={18} className="text-[#22c55e]" />}
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#0b1c30]">
                {isDeactivate ? 'Deactivate Account' : 'Activate Account'}
              </h2>
              <p className="text-[13px] text-[#64748b] mt-0.5">
                {isDeactivate
                  ? 'This action will be logged to the Audit Log.'
                  : 'Access will be restored immediately.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X size={16} className="text-[#64748b]" />
          </button>
        </div>

        {/* Entity card */}
        <div className="mx-6 mb-4 flex items-center gap-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-400 to-indigo-600 flex items-center justify-center shrink-0">
            <span className="text-[13px] font-bold text-white">
              {op.user__username.slice(0, 2).toUpperCase()}
            </span>
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-[#0b1c30] truncate">{op.user__username}</div>
            <div className="text-[12px] text-[#64748b] truncate">{op.user__email}</div>
          </div>
        </div>

        {/* Info banner */}
        <div className={cn(
          'mx-6 mb-4 flex items-start gap-2.5 rounded-xl px-4 py-3 border',
          isDeactivate
            ? 'bg-[#fff7ed] border-[#fed7aa]'
            : 'bg-[#f0fdf4] border-[#bbf7d0]',
        )}>
          {isDeactivate
            ? <AlertTriangle size={14} className="text-[#f97316] shrink-0 mt-0.5" />
            : <CheckCircle2 size={14} className="text-[#22c55e] shrink-0 mt-0.5" />}
          <p className={cn('text-[13px] leading-5', isDeactivate ? 'text-[#92400e]' : 'text-[#166534]')}>
            {isDeactivate
              ? 'This operator will lose login access. Any active orders may need reassignment.'
              : 'The operator will regain full system access and can be assigned to orders immediately.'}
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="mx-6 mb-4 px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-700">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 pb-6">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#e2e8f0] text-[14px] font-medium text-[#434655] hover:bg-[#f8fafc] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={async () => { await onConfirm(); setDone(true) }}
            disabled={loading}
            className={cn(
              'px-5 py-2 rounded-lg text-white text-[14px] font-semibold transition-colors flex items-center gap-2 disabled:opacity-40',
              isDeactivate
                ? 'bg-[#b91c1c] hover:bg-[#991b1b]'
                : 'bg-[#15803d] hover:bg-[#166534]',
            )}
          >
            {loading
              ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              : isDeactivate ? <Ban size={14} /> : <UserCheck size={14} />}
            {loading ? 'Saving…' : isDeactivate ? 'Deactivate Operator' : 'Activate Operator'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Create Operator Modal ──────────────────────────────────────────────────────

function CreateOperatorModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [invitationSentTo, setInvitationSentTo] = useState<string | null>(null)
  const { createOperator, loading, error, reset } = useCreateOperator()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await createOperator({ full_name: fullName.trim(), username: username.trim(), email: email.trim() })
    if (result) {
      setInvitationSentTo(result.email)
      onSuccess()
    }
  }

  const handleClose = () => { reset(); onClose() }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button aria-label="Close registration" className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={handleClose} />
      <div className="relative mx-4 flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-y-auto rounded-xl border border-violet-100 bg-white shadow-[0px_20px_60px_rgba(0,0,0,0.18)]">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <div className="flex items-center gap-2.5"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100"><UserPlus size={14} className="text-violet-700" /></div><h2 className="text-[16px] font-bold text-[#0b1c30]">Register operator</h2></div>
          <button onClick={handleClose} aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-gray-100"><X size={16} /></button>
        </div>

        <div className="px-5 pb-4">
          {!invitationSentTo ? (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <label className="block text-[10px] font-semibold text-slate-700">Full name <span className="text-red-600">*</span>
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g., Maria Dela Cruz" required disabled={loading} className="mt-1.5 h-8 w-full rounded-md border border-slate-200 px-2.5 text-[10px] font-normal text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
              </label>
              <label className="block text-[10px] font-semibold text-slate-700">Username <span className="text-red-600">*</span>
                <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g., op_maria" required disabled={loading} className="mt-1.5 h-8 w-full rounded-md border border-slate-200 px-2.5 text-[10px] font-normal text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
              </label>
              <label className="block text-[10px] font-semibold text-slate-700">Work email <span className="text-red-600">*</span> <span className="font-normal text-slate-500">(the invitation is sent here)</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@klik-a-snap.com" required disabled={loading} className="mt-1.5 h-8 w-full rounded-md border border-slate-200 px-2.5 text-[10px] font-normal text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
              </label>
              {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">{error}</div>}
              <div className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-[10px] leading-4 text-violet-800">The operator gets an activation invitation by email and sets their own password. The link works once and expires after 72 hours. No password is created here.</div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button type="button" onClick={handleClose} disabled={loading} className="rounded-md border border-slate-200 px-3 py-1.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={loading || !fullName.trim() || !username.trim() || !email.trim()} className="flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-[10px] font-semibold text-white hover:bg-violet-700 disabled:opacity-40">
                  {loading ? <><div className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" /> Sending…</> : 'Send Invitation'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-[11px] leading-4 text-emerald-800"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /><p>Invitation sent to <strong>{invitationSentTo}</strong>. The operator can create their password using the link, which expires in 72 hours.</p></div>
              <button onClick={handleClose} className="self-end rounded-md bg-violet-600 px-4 py-1.5 text-[10px] font-semibold text-white hover:bg-violet-700">Done</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Reset Password Modal ───────────────────────────────────────────────────────

function ResetPasswordModal({ op, onClose }: { op: Operator; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const { resetPassword, loading, error, success, tempPassword, reset } = useResetPassword()

  const handleClose = () => {
    if (success && tempPassword && !copied) {
      if (!window.confirm('You have not copied the password yet. Close anyway?')) return
    }
    reset(); onClose()
  }

  const handleCopy = () => {
    if (tempPassword) { navigator.clipboard.writeText(tempPassword); setCopied(true) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={handleClose} />
      <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[460px] flex flex-col overflow-hidden">

        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f8f0ff] flex items-center justify-center shrink-0">
              <Lock size={18} className="text-[#7c3aed]" />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#0b1c30]">Reset Password</h2>
              <p className="text-[13px] text-[#64748b] mt-0.5">A new temporary password will be generated</p>
            </div>
          </div>
          <button onClick={handleClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors">
            <X size={16} className="text-[#64748b]" />
          </button>
        </div>

        <div className="px-6 pb-6 flex flex-col gap-4">
          {/* Operator card */}
          <div className="flex items-center gap-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-3">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-400 to-indigo-600 flex items-center justify-center shrink-0">
              <span className="text-[11px] font-bold text-white">{op.user__username.slice(0, 2).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#0b1c30] truncate">{op.user__username}</div>
              <div className="text-[12px] text-[#64748b] truncate">{op.user__email}</div>
            </div>
          </div>

          {!success ? (
            <>
              <div className="flex items-start gap-2.5 bg-[#fff7ed] border border-[#fed7aa] rounded-xl px-4 py-3">
                <AlertTriangle size={14} className="text-[#f97316] shrink-0 mt-0.5" />
                <p className="text-[13px] text-[#92400e] leading-5">
                  The current password will be invalidated immediately. The operator will need to use the new temporary password.
                </p>
              </div>
              {error && (
                <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-700">{error}</div>
              )}
              <div className="flex items-center justify-end gap-3">
                <button onClick={handleClose}
                  className="px-4 py-2 rounded-lg border border-[#e2e8f0] text-[14px] font-medium text-[#434655] hover:bg-[#f8fafc] transition-colors">
                  Cancel
                </button>
                <button onClick={() => resetPassword(op.id)} disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#7c3aed] text-white text-[14px] font-semibold hover:bg-[#6d28d9] disabled:opacity-40 transition-colors flex items-center gap-2">
                  {loading
                    ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Resetting…</>
                    : <><Lock size={14} /> Reset Password</>}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3 bg-[#f0fdf4] border border-[#bbf7d0] rounded-xl px-4 py-3">
                <CheckCircle2 size={15} className="text-[#22c55e] shrink-0 mt-0.5" />
                <p className="text-[13px] text-[#166534]">Password reset. Copy it below before closing — it won't be shown again.</p>
              </div>
              <div>
                <label className="text-[12px] font-bold text-[#64748b] tracking-[0.55px] uppercase block mb-2">New Temporary Password</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tempPassword ?? ''}
                    readOnly
                    className="flex-1 border border-[#e2e8f0] rounded-xl px-4 py-2.5 text-[14px] font-mono text-[#0b1c30] bg-[#f8fafc] focus:outline-none"
                  />
                  <button
                    onClick={handleCopy}
                    className={cn(
                      'px-3 py-2 rounded-xl border text-[13px] font-semibold transition-colors flex items-center gap-1.5',
                      copied
                        ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                        : 'bg-[#7e22ce] border-[#7e22ce] text-white hover:bg-[#6b21a8]',
                    )}
                  >
                    {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
                  </button>
                </div>
              </div>
              <button onClick={handleClose}
                className="w-full py-2.5 rounded-xl bg-gray-900 text-white text-[14px] font-semibold hover:bg-gray-800 transition-colors">
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Delete Operator Modal ──────────────────────────────────────────────────────

function DeleteOperatorModal({
  op, loading, error, onConfirm, onClose,
}: {
  op: Operator; loading: boolean; error: string | null; onConfirm: () => void; onClose: () => void
}) {
  const suggestDeactivate = error?.includes('assigned order')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-[0px_20px_60px_rgba(0,0,0,0.18)] w-[460px] flex flex-col overflow-hidden">

        <div className="flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center shrink-0">
              <Trash2 size={18} className="text-[#b91c1c]" />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-[#0b1c30]">Delete Operator</h2>
              <p className="text-[13px] text-[#64748b] mt-0.5">This action is permanent and cannot be undone</p>
            </div>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors">
            <X size={16} className="text-[#64748b]" />
          </button>
        </div>

        <div className="px-6 pb-6 flex flex-col gap-4">
          <div className="flex items-center gap-3 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl px-4 py-3">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-400 to-indigo-600 flex items-center justify-center shrink-0">
              <span className="text-[11px] font-bold text-white">{op.user__username.slice(0, 2).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#0b1c30] truncate">{op.user__username}</div>
              <div className="text-[12px] text-[#64748b] truncate">{op.user__email}</div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            <AlertTriangle size={14} className="text-[#b91c1c] shrink-0 mt-0.5" />
            <p className="text-[13px] text-[#7f1d1d] leading-5">
              All operator data will be permanently removed. Consider <strong>deactivating</strong> instead to preserve historical records.
            </p>
          </div>

          {error && (
            <div className="px-4 py-2 bg-red-50 border border-red-200 rounded-xl text-[13px] text-red-700">{error}</div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#e2e8f0] text-[14px] font-medium text-[#434655] hover:bg-[#f8fafc] transition-colors">
              Cancel
            </button>
            {suggestDeactivate ? (
              <button onClick={onClose}
                className="px-5 py-2 rounded-lg bg-amber-600 text-white text-[14px] font-semibold hover:bg-amber-700 transition-colors">
                Use Deactivate Instead
              </button>
            ) : (
              <button onClick={onConfirm} disabled={loading}
                className="px-5 py-2 rounded-lg bg-[#b91c1c] text-white text-[14px] font-semibold hover:bg-[#991b1b] disabled:opacity-40 transition-colors flex items-center gap-2">
                {loading
                  ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Deleting…</>
                  : <><Trash2 size={14} /> Delete Permanently</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

type ModalType = 'create' | 'activate' | 'deactivate' | 'reset' | 'delete' | null

const PER_PAGE = 10

const Operators = () => {
  const { operators, loading, error, refetch } = useOperators()

  const updateOp  = useUpdateOperator(() => { refetch(); toast('Operator updated') })
  const deleteOp  = useDeleteOperator(() => { refetch(); toast('Operator deleted') })

  // Modal state
  const [modal, setModal]         = useState<ModalType>(null)
  const [selected, setSelected]   = useState<Operator | null>(null)
  const [rowSel, setRowSel]       = useState<Set<number>>(new Set())
  const [actionMenu, setActionMenu] = useState<{ operatorId: number; top: number; right: number } | null>(null)

  // Filters
  const [search, setSearch]       = useState('')
  const [statusFilter, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [page, setPage]           = useState(1)

  // Toast
  const [toastMsg, setToastMsg]   = useState<string | null>(null)
  const toast = (msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(null), 3000) }

  const list = operators ?? []

  const filtered = useMemo(() => list.filter((op) => {
    const q = search.toLowerCase()
    const fullName = [op.user__first_name, op.user__last_name].filter(Boolean).join(' ')
    const matchSearch = !q || fullName.toLowerCase().includes(q) || op.user__username.toLowerCase().includes(q) || op.user__email.toLowerCase().includes(q)
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && op.is_active) ||
      (statusFilter === 'inactive' && !op.is_active)
    return matchSearch && matchStatus
  }), [list, search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE))
  const pageData   = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1) }, [search, statusFilter])

  const allRowsSel = pageData.length > 0 && pageData.every((op) => rowSel.has(op.id))
  const toggleAll  = () => setRowSel(allRowsSel ? new Set() : new Set(pageData.map((op) => op.id)))
  const toggleRow  = (id: number) => {
    const next = new Set(rowSel)
    next.has(id) ? next.delete(id) : next.add(id)
    setRowSel(next)
  }

  const open = (m: ModalType, op: Operator) => { setSelected(op); setModal(m) }
  const close = () => { setModal(null); setSelected(null); deleteOp.reset() }

  const totalCount   = list.length
  const activeCount  = list.filter((o) => o.is_active).length
  const inactiveCount = totalCount - activeCount

  return (
    <div className="flex min-w-0 flex-col gap-3">

      {/* Page header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2"><h1 className="text-[22px] font-bold tracking-tight text-[#0b1c30]">Operators</h1><span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">{totalCount} total</span></div>
        </div>
        <button
          onClick={() => setModal('create')}
          className="flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-2 text-[10px] font-semibold text-white shadow-sm hover:bg-violet-700"
        >
          <UserPlus size={12} />
          Register Operator
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#e9e3f5] bg-white p-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'All', value: 'all' as const, count: totalCount },
              { label: 'Active', value: 'active' as const, count: activeCount },
              { label: 'Inactive', value: 'inactive' as const, count: inactiveCount },
            ].map((tab) => <button key={tab.value} aria-pressed={statusFilter === tab.value} onClick={() => setStatus(tab.value)} className={cn('h-8 rounded-md border px-2.5 text-[10px] font-medium', statusFilter === tab.value ? 'border-violet-200 bg-violet-100 text-violet-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>
              {tab.label}<span className={cn('ml-1.5 rounded px-1 py-0.5 text-[8px]', statusFilter === tab.value ? 'bg-white/80' : 'bg-slate-100')}>{tab.count}</span>
            </button>)}
          </div>
          <div className="relative ml-auto min-w-[170px] flex-1 sm:max-w-[240px]">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search operators" placeholder="Search operators…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 w-full rounded-md border border-slate-200 pl-8 pr-2 text-[10px] outline-none placeholder:text-slate-400 focus:border-violet-400" />
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-4 text-[13px] text-red-700">{error}</div>
      )}

      {/* Table */}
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
            <button onClick={() => setRowSel(new Set())} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors">
              <X size={15} className="text-white" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-14 flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-[#7e22ce] border-t-transparent rounded-full animate-spin" />
            <p className="text-[13px] text-[#64748b]">Loading operators…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-[14px] text-[#64748b]">No operators found.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr className="border-b border-[#e7def5] bg-[#eee8fa]">
                    <th className="w-9 px-3 py-2.5">
                      <input type="checkbox" checked={allRowsSel} onChange={toggleAll}
                        aria-label="Select all operators" className="h-3.5 w-3.5 rounded border-[#cbd5e1] accent-[#7e22ce] cursor-pointer" />
                    </th>
                    <th className="px-2.5 py-2.5 text-left text-[9px] font-bold uppercase tracking-wide text-slate-500">Operator</th>
                    <th className="px-2.5 py-2.5 text-left text-[9px] font-bold uppercase tracking-wide text-slate-500">Status</th>
                    <th className="px-2.5 py-2.5 text-center text-[9px] font-bold uppercase tracking-wide text-slate-500">Orders</th>
                    <th className="px-2.5 py-2.5 text-left text-[9px] font-bold uppercase tracking-wide text-slate-500">Workload</th>
                    <th className="px-2.5 py-2.5 text-left text-[9px] font-bold uppercase tracking-wide text-slate-500">Password Reset</th>
                    <th className="px-2.5 py-2.5 text-right text-[9px] font-bold uppercase tracking-wide text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageData.map((op) => {
                    const statusCfg = op.is_active ? STATUS_CFG.active : STATUS_CFG.inactive
                    const workload  = deriveWorkload(op.active_order_count)
                    const isSel     = rowSel.has(op.id)
                    const fullName = [op.user__first_name, op.user__last_name].filter(Boolean).join(' ') || op.user__username
                    const initials = [op.user__first_name?.[0], op.user__last_name?.[0]].filter(Boolean).join('').toUpperCase() || op.user__username.slice(0, 2).toUpperCase()
                    return (
                      <tr key={op.id} className={cn('border-t border-[#f1f5f9] transition-colors hover:bg-[#faf8ff]', isSel && 'bg-[#f8f4ff]')}>
                        <td className="w-9 px-3 py-2">
                          <input type="checkbox" checked={isSel} onChange={() => toggleRow(op.id)}
                            aria-label={`Select ${fullName}`} className="h-3.5 w-3.5 rounded border-[#cbd5e1] accent-[#7e22ce] cursor-pointer" />
                        </td>
                        <td className="min-w-[175px] px-2.5 py-2">
                          <div className="flex items-center gap-2">
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[8px] font-bold text-violet-700">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[9px] font-semibold leading-3 text-slate-800">{fullName}</div>
                              <div className="truncate text-[8px] leading-3 text-slate-500">{op.user__username}</div>
                              <div className="truncate text-[8px] leading-3 text-slate-500">{op.user__email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[8px] font-semibold" style={{ background: statusCfg.bg, color: statusCfg.text }}><span className="h-1 w-1 rounded-full" style={{ background: statusCfg.dot }} />{statusCfg.label}</span>
                        </td>
                        <td className="px-2.5 py-2 text-center text-[10px] font-semibold text-violet-700">{op.order_count}</td>
                        <td className="px-2.5 py-2">
                          <WorkloadBar pct={workload.pct} level={workload.level} />
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-[9px] text-[#64748b]">
                          {op.last_password_reset
                            ? new Date(op.last_password_reset).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                            : 'Never'}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button disabled title="Operator details are not available yet" className="whitespace-nowrap rounded-md bg-violet-600 px-2.5 py-1.5 text-[9px] font-semibold text-white opacity-50">View Operator</button>
                            <button
                              aria-label={`Actions for ${fullName}`}
                              aria-expanded={actionMenu?.operatorId === op.id}
                              onClick={(event) => {
                                if (actionMenu?.operatorId === op.id) {
                                  setActionMenu(null)
                                  return
                                }
                                const rect = event.currentTarget.getBoundingClientRect()
                                const menuHeight = 112
                                const top = rect.bottom + menuHeight > window.innerHeight ? rect.top - menuHeight - 4 : rect.bottom + 4
                                setActionMenu({ operatorId: op.id, top, right: window.innerWidth - rect.right })
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"
                            ><MoreVertical size={13} /></button>
                            {actionMenu?.operatorId === op.id && createPortal(<>
                              <button aria-label="Close operator actions" className="fixed inset-0 z-40 cursor-default" onClick={() => setActionMenu(null)} />
                              <div style={{ top: actionMenu.top, right: actionMenu.right }} className="fixed z-50 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                                <button onClick={() => { setActionMenu(null); open('reset', op) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-slate-700 hover:bg-slate-50"><Lock size={12} />Reset Password</button>
                                {op.is_active
                                  ? <button onClick={() => { setActionMenu(null); open('deactivate', op) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-orange-700 hover:bg-orange-50"><UserX size={12} />Deactivate</button>
                                  : <button onClick={() => { setActionMenu(null); open('activate', op) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-green-700 hover:bg-green-50"><UserCheck size={12} />Reactivate</button>}
                                <button onClick={() => { setActionMenu(null); open('delete', op) }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[10px] text-red-600 hover:bg-red-50"><Trash2 size={12} />Delete Account</button>
                              </div>
                            </>, document.body)}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <TablePager total={filtered.length} page={page} totalPages={totalPages} onPage={setPage} />
          </>
        )}
      </div>

      {/* Modals */}
      {modal === 'create' && (
        <CreateOperatorModal
          onClose={close}
          onSuccess={() => { refetch(); toast('Invitation sent') }}
        />
      )}
      {modal === 'activate' && selected && (
        <AccountStatusModal
          action="activate"
          op={selected}
          loading={updateOp.loading}
          error={updateOp.error}
          onConfirm={() => updateOp.updateOperator(selected.id, { is_active: true })}
          onClose={close}
        />
      )}
      {modal === 'deactivate' && selected && (
        <AccountStatusModal
          action="deactivate"
          op={selected}
          loading={updateOp.loading}
          error={updateOp.error}
          onConfirm={() => updateOp.updateOperator(selected.id, { is_active: false })}
          onClose={close}
        />
      )}
      {modal === 'reset' && selected && (
        <ResetPasswordModal op={selected} onClose={close} />
      )}
      {modal === 'delete' && selected && (
        <DeleteOperatorModal
          op={selected}
          loading={deleteOp.loading}
          error={deleteOp.error}
          onConfirm={() => deleteOp.deleteOperator(selected.id)}
          onClose={close}
        />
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

export default Operators
