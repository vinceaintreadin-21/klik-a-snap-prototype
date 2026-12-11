import { useEffect, useState } from 'react'
import {
    UserPlus, CheckCircle2, QrCode, Info, Loader2,
} from 'lucide-react'
import api from '../../utils/api'
import toast from 'react-hot-toast'
import CoordQRModal from '../../components/coordinator/CoordQRModal'
import type { CoordSubject } from '../../components/coordinator/coordinatorTypes'
import { getInitials, getHue } from '../../components/coordinator/coordinatorTypes'
import { useCoordinatorOrders } from '../../context/CoordinatorOrderContext'

// ── Avatar ────────────────────────────────────────────────────────────────────

function Avatar({ name, id, size = 36 }: { name: string; id: number; size?: number }) {
    const hue = getHue(id)
    return (
        <div
            className="rounded-full flex items-center justify-center text-white font-bold shrink-0"
            style={{ width: size, height: size, fontSize: size * 0.33, background: `hsl(${hue}, 55%, 48%)` }}>
            {getInitials(name)}
        </div>
    )
}

// ── Success card ──────────────────────────────────────────────────────────────

function SuccessCard({
    subject,
    order,
    onShowQR,
    onReset,
}: {
    subject: CoordSubject
    order: { id: number; school_name: string; batch_name: string } | null
    onShowQR: () => void
    onReset: () => void
}) {
    return (
        <div className="max-w-[560px] rounded-2xl border border-blue-200 bg-white p-5 shadow-sm md:p-6">
            <div className="flex flex-col items-center gap-4 py-2">
                <div className="flex size-16 items-center justify-center rounded-2xl bg-emerald-100">
                    <CheckCircle2 size={30} className="text-emerald-700" />
                </div>
                <div className="text-center">
                    <p className="text-lg font-bold text-[var(--text-h)]">{subject.full_name} added</p>
                    <p className="mt-1 text-sm text-[var(--text)]">to #{order?.id ?? '—'} · {subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}</p>
                </div>
            </div>

            {/* Subject info strip */}
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3.5">
                <Avatar name={subject.full_name} id={subject.id} size={44} />
                <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-[var(--text-h)]">{subject.full_name}</div>
                    <div className="text-xs text-[var(--text)]">{subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}</div>
                    <div className="mt-0.5 font-mono text-xs text-[var(--text)]">{subject.student_id}</div>
                </div>
                <span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-800">
                    Walk-in
                </span>
            </div>

            {/* QR preview */}
            <div className="flex justify-center my-5">
                {subject.qr_code_url ? (
                    <div className="inline-flex rounded-xl border-2 border-blue-200 bg-white p-4 shadow-sm">
                        <img
                            src={subject.qr_code_url}
                            alt="QR code"
                            className="w-[140px] h-[140px] object-contain"
                        />
                    </div>
                ) : (
                    <div className="flex size-36 flex-col items-center justify-center gap-2 rounded-xl border-2 border-blue-200 bg-blue-50">
                        <QrCode size={32} className="text-blue-300" />
                        <span className="text-xs text-[var(--text)]">Generating…</span>
                    </div>
                )}
            </div>

            <div className="flex gap-3">
                {subject.qr_code_url && (
                    <button
                        onClick={onShowQR}
                        className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-800">
                        <QrCode size={16} />
                        Show Full QR
                    </button>
                )}
                <button
                    onClick={onReset}
                    className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white py-3 text-sm font-semibold text-[var(--text-h)] transition-colors hover:bg-blue-50">
                    <UserPlus size={16} />
                    Add Another
                </button>
            </div>
        </div>
    )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoordinatorQuickAddPage() {
    const { activeOrder, activeOrderId, orders, setActiveOrderId, loadingOrders } = useCoordinatorOrders()
    const [name, setName] = useState('')
    const [extraValues, setExtraValues] = useState<Record<string, string>>({})
    const [loading, setLoading] = useState(false)
    const [added, setAdded] = useState<CoordSubject | null>(null)
    const [addedOrder, setAddedOrder] = useState<{ id: number; school_name: string; batch_name: string } | null>(null)
    const [qrOpen, setQrOpen] = useState(false)
    const quickAddFields = activeOrder?.quick_add_fields ?? []

    useEffect(() => {
        setExtraValues({})
    }, [activeOrderId])

    const handleSubmit = async () => {
        if (!name.trim() || !activeOrderId) return
        setLoading(true)
        try {
            const res = await api.post(`/orders/${activeOrderId}/students/quick-add/`, {
                full_name: name.trim(),
                extra_fields: Object.fromEntries(quickAddFields.map(({ key }) => [key, extraValues[key] ?? ''])),
            })
            setAdded(res.data)
            setAddedOrder(activeOrder ? { id: activeOrder.id, school_name: activeOrder.school_name, batch_name: activeOrder.batch_name } : null)
            toast.success(`${res.data.full_name} added`)
        } catch (err: any) {
            toast.error(err.response?.data?.error || 'Failed to add subject')
        } finally {
            setLoading(false)
        }
    }

    const handleReset = () => {
        setName('')
        setExtraValues({})
        setAdded(null)
        setAddedOrder(null)
        setQrOpen(false)
    }

    return (
        <div className="flex flex-col gap-0">
            {qrOpen && added && (
                <CoordQRModal subject={added} onClose={() => setQrOpen(false)} />
            )}

            {/* Header */}
            <div className="border-b border-blue-100 bg-white px-5 py-4 sm:px-7">
                <h1 className="text-xl font-bold tracking-tight text-[var(--text-h)]">Quick Add Walk-in</h1>
            </div>

            <main aria-label="Add a walk-in" className="bg-blue-50 px-5 py-6 pb-[100px] sm:px-7 md:pb-8">
                {!added ? (
                    <div className="mx-auto max-w-2xl rounded-2xl border border-blue-200 bg-white p-5 shadow-sm md:p-6">
                        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-blue-800">Adding to</p>
                                <p className="truncate text-sm font-semibold text-[var(--text-h)]">{activeOrder ? `#${activeOrder.id} · ${activeOrder.school_name} · ${activeOrder.batch_name}` : 'No assigned order'}</p>
                            </div>
                            {orders.length > 1 && <label className="flex items-center gap-2 text-xs font-semibold text-blue-800">Change
                                <select aria-label="Change active order" value={activeOrderId ?? ''} onChange={(event) => setActiveOrderId(Number(event.target.value))} className="h-9 max-w-56 rounded-lg border border-blue-200 bg-white px-2 text-xs text-[var(--text-h)] outline-none focus:border-blue-600">
                                    {orders.map((order) => <option key={order.id} value={order.id}>#{order.id} · {order.school_name} · {order.batch_name}</option>)}
                                </select>
                            </label>}
                        </div>
                        <div className="flex items-center gap-3 mb-6">
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100">
                                <UserPlus size={18} className="text-blue-700" />
                            </div>
                            <div>
                                <h2 className="text-base font-bold text-[var(--text-h)]">Add a walk-in</h2>
                                <p className="text-xs text-[var(--text)]">Enter the subject’s name and the fields from this order’s uploaded list.</p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-4">
                            {/* Full name */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-h)]">
                                    Full name <span className="text-red-600">*</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g., Rico Dela Paz"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className="rounded-lg border border-blue-200 px-4 py-3 text-sm text-[var(--text-h)] outline-none transition-colors placeholder:text-[var(--text)] focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                                />
                            </div>

                            {quickAddFields.length > 0 ? (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {quickAddFields.map(({ key, label }) => (
                                        <div key={key} className="flex min-w-0 flex-col gap-1.5">
                                            <label htmlFor={`quick-add-${key}`} className="truncate text-xs font-semibold text-[var(--text-h)]" title={label}>{label}</label>
                                            <input
                                                id={`quick-add-${key}`}
                                                type="text"
                                                value={extraValues[key] ?? ''}
                                                onChange={(event) => setExtraValues((current) => ({ ...current, [key]: event.target.value }))}
                                                className="min-w-0 rounded-lg border border-blue-200 bg-white px-4 py-3 text-sm text-[var(--text-h)] outline-none transition-colors placeholder:text-[var(--text)] focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                                            />
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="rounded-lg border border-dashed border-blue-200 bg-blue-50 px-3.5 py-3 text-xs text-[var(--text)]">
                                    This order has no additional spreadsheet fields saved. The system will still generate the subject ID and QR code.
                                </div>
                            )}

                            {/* Info callout */}
                            <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-3">
                                <Info size={14} className="mt-0.5 shrink-0 text-blue-700" />
                                <p className="text-xs leading-4 text-blue-900">
                                    The system will generate the subject ID and QR code automatically and add the subject to this order.
                                </p>
                            </div>

                            <button
                                onClick={handleSubmit}
                                disabled={!name.trim() || !activeOrderId || loadingOrders || loading}
                                className="flex items-center justify-center gap-2 rounded-lg bg-blue-700 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40">
                                {loading
                                    ? <><Loader2 size={18} className="animate-spin" /> Adding…</>
                                    : <><UserPlus size={18} /> Add and Show QR</>}
                            </button>
                        </div>
                    </div>
                ) : (
                    <SuccessCard
                        subject={added}
                        order={addedOrder}
                        onShowQR={() => setQrOpen(true)}
                        onReset={handleReset}
                    />
                )}
            </main>
        </div>
    )
}
