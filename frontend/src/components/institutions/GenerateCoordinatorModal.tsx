import { useState } from 'react'
import { Link2, X, Info, Check, Copy, CheckCircle2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import api from '../../utils/api'

interface GenerateCoordinatorModalProps {
    onClose: () => void
    onSuccess: () => void
    orders: CoordinatorInviteOrder[]
}

export type CoordinatorInviteOrder = {
    id: number
    batch_name: string
    status: string
    student_count: number
}

export default function GenerateCoordinatorModal({ onClose, onSuccess, orders }: GenerateCoordinatorModalProps) {
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [expiry, setExpiry] = useState<'24h' | '48h' | '7d'>('48h')
    const [generated, setGenerated] = useState(false)
    const [copied, setCopied] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [generatedLink, setGeneratedLink] = useState('')
    const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([])

    const expiryHours = { '24h': 24, '48h': 48, '7d': 168 }

    const handleGenerate = async () => {
        if (!name.trim() || !email.trim() || !selectedOrderIds.length) return
        setLoading(true)
        setError(null)
        try {
            const res = await api.post('/institution/coordinators/invite/', {
                name: name.trim(),
                email: email.trim(),
                expires_in_hours: expiryHours[expiry],
                order_ids: selectedOrderIds,
            })
            setGeneratedLink(res.data?.invite_url ?? `${window.location.origin}/coordinator/join/${res.data?.token}`)
            setGenerated(true)
            onSuccess()
        } catch (err: unknown) {
            const responseError = err as { response?: { data?: { error?: string } } }
            setError(responseError.response?.data?.error || 'Failed to generate coordinator link.')
        } finally {
            setLoading(false)
        }
    }

    const handleCopy = () => {
        void navigator.clipboard.writeText(generatedLink).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        }).catch(() => setError('Could not copy the invitation link.'))
    }

    const initials = name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-[rgba(15,23,42,0.35)] backdrop-blur-[2px]" onClick={onClose} />
            <div className="relative flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-[var(--bg)] shadow-[0_20px_60px_rgba(0,0,0,0.15)]">

                {/* Header */}
                <div className="flex items-start justify-between px-6 py-5 border-b border-[var(--border)]">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                            <Link2 size={18} className="text-blue-700" />
                        </div>
                        <div>
                            <h2 className="text-base font-bold text-[var(--text-h)]">Invite Coordinator</h2>
                            <p className="text-sm text-[var(--text)] mt-0.5">Assign orders and send a mobile photo capture link</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--border)] transition-colors">
                        <X size={16} className="text-[var(--text)]" />
                    </button>
                </div>

                <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
                    {!generated ? (
                        <>
                            {/* Name */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">Full Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. John Smith"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className="border border-[var(--border)] rounded-lg px-3 py-2.5 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-700 transition-colors"
                                />
                            </div>

                            {/* Email */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">Email Address</label>
                                <input
                                    type="email"
                                    placeholder="e.g. j.smith@university.edu"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="border border-[var(--border)] rounded-lg px-3 py-2.5 text-sm text-[var(--text-h)] placeholder:text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-700 transition-colors"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">Assign to orders <span className="text-red-500">*</span></label>
                                {orders.length ? (
                                    <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border)] p-2">
                                        {orders.map((order) => {
                                            const selected = selectedOrderIds.includes(order.id)
                                            return (
                                                <label key={order.id} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 ${selected ? 'border-blue-300 bg-blue-50' : 'border-transparent hover:bg-blue-50'}`}>
                                                    <input type="checkbox" checked={selected} onChange={() => setSelectedOrderIds((current) => selected ? current.filter((id) => id !== order.id) : [...current, order.id])} className="mt-0.5 size-4 accent-blue-700" />
                                                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[var(--text-h)]">#{order.id} · {order.batch_name}</span><span className="mt-0.5 block text-xs text-[var(--text)]">{order.status.replaceAll('_', ' ')} · {order.student_count.toLocaleString()} subjects</span></span>
                                                </label>
                                            )
                                        })}
                                    </div>
                                ) : <p className="rounded-lg border border-[var(--border)] bg-blue-50 px-3 py-4 text-center text-sm text-[var(--text)]">Create an order before inviting a coordinator.</p>}
                                <span className="text-xs text-[var(--text)]">{selectedOrderIds.length} orders selected</span>
                            </div>

                            {/* Link expiry */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">Link Expiry</label>
                                <div className="flex gap-2">
                                    {(['24h', '48h', '7d'] as const).map((opt) => (
                                        <button key={opt} onClick={() => setExpiry(opt)}
                                            className={cn(
                                                'flex-1 py-2 rounded-lg border text-sm font-medium transition-all',
                                                expiry === opt
                                                    ? 'bg-blue-700 text-white border-blue-700'
                                                    : 'bg-[var(--bg)] text-[var(--text)] border-[var(--border)] hover:border-blue-700 hover:text-blue-700'
                                            )}>
                                            {opt === '24h' ? '24 Hours' : opt === '48h' ? '48 Hours' : '7 Days'}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Info */}
                            <div className="flex items-start gap-2.5 bg-sky-50 border border-sky-200 rounded-lg px-3.5 py-3">
                                <Info size={14} className="text-sky-600 mt-0.5 shrink-0" />
                                <p className="text-sm text-sky-700 leading-4">
                                    The coordinator will receive an email with a secure mobile link to capture student photos. The link expires after the selected period.
                                </p>
                            </div>

                            {error && (
                                <p className="text-sm text-red-700 bg-red-50 border border-red-300 rounded-lg px-3 py-2">
                                    {error}
                                </p>
                            )}

                            <div className="flex items-center justify-end gap-2.5 pt-1">
                                <button onClick={onClose}
                                    className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm text-[var(--text)] hover:bg-blue-50 transition-colors">
                                    Cancel
                                </button>
                                <button
                                    onClick={handleGenerate}
                                    disabled={!name.trim() || !email.trim() || !selectedOrderIds.length || loading}
                                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
                                    <Link2 size={14} />
                                    {loading ? 'Sending…' : 'Send Invite'}
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="flex flex-col items-center gap-3 py-2">
                                <div className="w-14 h-14 rounded-2xl bg-emerald-100 flex items-center justify-center">
                                    <CheckCircle2 size={28} className="text-emerald-600" />
                                </div>
                                <div className="text-center">
                                    <p className="text-base font-bold text-[var(--text-h)]">Link Generated!</p>
                                    <p className="text-sm text-[var(--text)] mt-1">An invitation has been sent to <strong>{email}</strong></p>
                                </div>
                            </div>

                            {generatedLink && (
                                <div className="flex items-center gap-2 bg-blue-50 border border-[var(--border)] rounded-lg px-3 py-2.5">
                                    <Link2 size={14} className="text-[var(--text)] shrink-0" />
                                    <span className="flex-1 text-sm font-mono text-[var(--text)] truncate">{generatedLink}</span>
                                    <button onClick={handleCopy}
                                        className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text-h)] hover:border-blue-700 transition-colors shrink-0">
                                        {copied ? <><Check size={12} className="text-emerald-600" /> Copied</> : <><Copy size={12} /> Copy</>}
                                    </button>
                                </div>
                            )}

                            <div className="flex items-center gap-3 bg-blue-50 border border-[var(--border)] rounded-xl px-4 py-3">
                                <div className="w-9 h-9 rounded-full bg-blue-700 flex items-center justify-center text-white text-sm font-bold shrink-0">
                                    {initials}
                                </div>
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-[var(--text-h)] truncate">{name}</div>
                                    <div className="text-xs text-[var(--text)] truncate">{email}</div>
                                </div>
                                <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full shrink-0">
                                    Expires {expiry === '24h' ? 'in 24h' : expiry === '48h' ? 'in 48h' : 'in 7 days'}
                                </span>
                            </div>

                            <button onClick={onClose}
                                className="w-full py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--text)] hover:bg-blue-50 transition-colors font-medium">
                                Close
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
