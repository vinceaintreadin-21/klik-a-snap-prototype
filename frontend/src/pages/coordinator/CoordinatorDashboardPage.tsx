import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserPlus, Search, Check, X, QrCode } from 'lucide-react'
import api from '../../utils/api'
import toast from 'react-hot-toast'
import CoordQRModal from '../../components/coordinator/CoordQRModal'
import type { CoordSubject } from '../../components/coordinator/coordinatorTypes'
import { getInitials, getHue } from '../../components/coordinator/coordinatorTypes'
import { useCoordinatorOrders } from '../../context/CoordinatorOrderContext'

// ── Shared sub-components ─────────────────────────────────────────────────────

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

// ── Stat card ─────────────────────────────────────────────────────────────────

// ── Progress hero ─────────────────────────────────────────────────────────────

function ProgressHero({
    pct,
    photographed,
    pending,
    total,
    walkIns,
}: {
    pct: number
    photographed: number
    pending: number
    total: number
    walkIns: number
}) {
    return (
        <section aria-label="Photo day progress" className="rounded-2xl border-2 border-blue-500 bg-white p-5 shadow-sm md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-sm font-semibold text-[var(--text)]">Subjects photographed</p>
                    <p className="mt-1 text-3xl font-bold tracking-tight text-[var(--text-h)]">{photographed} <span className="text-base font-medium text-[var(--text)]">of {total}</span></p>
                    <p className="mt-1 text-sm text-[var(--text)]">{pct}% photographed · {pending} still to go</p>
                </div>
                <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                    <span className="font-semibold">{walkIns}</span> walk-ins total
                </div>
            </div>
            <div className="mt-5 h-3 overflow-hidden rounded-full bg-blue-100">
                <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-500"
                    style={{ width: `${pct}%` }}
                />
            </div>
        </section>
    )
}

// ── Next-up list ──────────────────────────────────────────────────────────────

function NextUpList({
    items,
    pending,
    onShowQR,
}: {
    items: CoordSubject[]
    pending: number
    onShowQR: (subject: CoordSubject) => void
}) {
    return (
        <section aria-label="Next up" className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-blue-100 px-5 py-3.5">
                <span className="text-base font-semibold text-[var(--text-h)]">Next up</span>
                <span className="text-xs text-[var(--text)]">{pending} waiting</span>
            </div>
            {items.length === 0 ? <p className="px-5 py-8 text-sm text-[var(--text)]">Everyone in this order has been photographed.</p> : items.map((s) => (
                <div
                    key={s.id}
                    className="flex items-center gap-3 border-b border-blue-50 px-5 py-3 transition-colors last:border-0 hover:bg-blue-50/50">
                    <Avatar name={s.full_name} id={s.id} size={38} />
                    <div className="flex-1 min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--text-h)]">{s.full_name}</div>
                        <div className="text-xs text-[var(--text)]">
                            {s.grade_level}{s.section ? ` · Section ${s.section}` : ''}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => onShowQR(s)}
                        disabled={!s.qr_code_url}
                        className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                        <QrCode size={14} /> Show QR
                    </button>
                </div>
            ))}
        </section>
    )
}

// ── Recently photographed list ────────────────────────────────────────────────

function RecentList({
    items,
    onViewAll,
    onShowQR,
}: {
    items: CoordSubject[]
    onViewAll: () => void
    onShowQR: (s: CoordSubject) => void
}) {
    return (
        <section aria-label="Recently photographed" className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-blue-100 px-5 py-3.5">
                <span className="text-base font-semibold text-[var(--text-h)]">Recently photographed</span>
                <button
                    onClick={onViewAll}
                    className="text-xs font-medium text-blue-700 hover:underline">
                    See all
                </button>
            </div>
            {items.length === 0 ? <p className="px-5 py-8 text-sm text-[var(--text)]">No subjects have been photographed yet.</p> : items.map((s) => (
                <div
                    key={s.id}
                    className="flex items-center gap-3 border-b border-blue-50 px-5 py-3 last:border-0">
                    <Avatar name={s.full_name} id={s.id} size={34} />
                    <div className="flex-1 min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--text-h)]">{s.full_name}</div>
                        <div className="text-xs text-[var(--text)]">
                            {s.student_id} · {s.grade_level}{s.section ? ` · Section ${s.section}` : ''}
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <div className="flex size-5 items-center justify-center rounded-full bg-emerald-100">
                            <Check size={10} className="text-emerald-700" />
                        </div>
                        {s.qr_code_url && (
                            <button
                                onClick={() => onShowQR(s)}
                                className="rounded p-1 transition-colors hover:bg-blue-50">
                                <Search size={11} className="text-blue-700" />
                            </button>
                        )}
                    </div>
                </div>
            ))}
        </section>
    )
}

// ── Order switcher ────────────────────────────────────────────────────────────

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoordinatorDashboardPage() {
    const navigate = useNavigate()
    const { activeOrder, activeOrderId, loadingOrders } = useCoordinatorOrders()
    const [subjects, setSubjects] = useState<CoordSubject[]>([])
    const [loadingList, setLoadingList] = useState(false)
    const [qrSubject, setQrSubject] = useState<CoordSubject | null>(null)
    const [search, setSearch] = useState('')
    const latestFetch = useRef(0)

    const fetchSubjects = useCallback(async (orderId: number) => {
        const requestId = ++latestFetch.current
        setLoadingList(true)
        try {
            const res = await api.get(`/coordinator/orders/${orderId}/students/`)
            if (requestId === latestFetch.current) setSubjects(res.data)
        } catch {
            if (requestId === latestFetch.current) toast.error('Failed to load subjects')
        } finally {
            if (requestId === latestFetch.current) setLoadingList(false)
        }
    }, [])

    useEffect(() => {
        if (activeOrderId) {
            setSubjects([])
            fetchSubjects(activeOrderId)
        } else {
            latestFetch.current += 1
            setSubjects([])
            setLoadingList(false)
        }
    }, [activeOrderId, fetchSubjects])

    // Poll every 10 s
    useEffect(() => {
        if (!activeOrderId) return
        const id = setInterval(() => fetchSubjects(activeOrderId), 10_000)
        return () => clearInterval(id)
    }, [activeOrderId, fetchSubjects])

    const searchResults = search.trim().length < 2
        ? []
        : subjects.filter((subject) => `${subject.full_name} ${subject.student_id}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 5)

    const photographed = subjects.filter((s) => s.is_photographed).length
    const total = subjects.length
    const pending = subjects.filter((s) => !s.is_photographed).length
    const walkIns = subjects.filter((s) => s.is_walk_in).length
    const pct = total > 0 ? Math.round((photographed / total) * 100) : 0

    const nextUp = subjects.filter((s) => !s.is_photographed).slice(0, 4)
    const recent = subjects.filter((s) => s.is_photographed).slice(0, 4)
    return (
        <div className="flex flex-col gap-0">
            {qrSubject && <CoordQRModal subject={qrSubject} onClose={() => setQrSubject(null)} />}

            {/* Page header */}
            <div className="border-b border-blue-100 bg-white px-5 py-4 sm:px-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-h)]">Photo Day</h1>
                        {activeOrder && <p className="mt-1 truncate text-sm text-[var(--text)]">#{activeOrder.id} · {activeOrder.school_name} · {activeOrder.batch_name}</p>}
                    </div>
                    <button type="button" onClick={() => navigate('/coordinator/quick-add')} className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800">
                        <UserPlus size={15} /> Quick Add Walk-in
                    </button>
                </div>
                <p className="mt-3 flex items-center gap-2 text-xs text-[var(--text)]"><span className="size-2 rounded-full bg-emerald-600" />Live · refreshes every 10 seconds</p>
            </div>

            <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 bg-blue-50 px-5 py-5 sm:px-7 lg:px-8">
                <section aria-label="Find a subject" className="rounded-2xl border-2 border-blue-400 bg-white p-5 shadow-sm sm:p-6">
                    <label htmlFor="dashboard-subject-search" className="text-base font-bold text-[var(--text-h)]">Find a subject</label>
                    <div className="relative mt-3">
                        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text)]" />
                        <input id="dashboard-subject-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Type a name or ID number" className="h-12 w-full rounded-lg border border-blue-200 bg-white pl-11 pr-11 text-sm text-[var(--text-h)] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
                        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text)] hover:bg-blue-50"><X size={15} /></button>}
                    </div>
                    {search.trim().length >= 2 && <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                        {searchResults.length ? <div className="divide-y divide-blue-100">
                            {searchResults.map((subject) => <div key={subject.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                                <div className="min-w-0"><p className="truncate text-sm font-semibold text-[var(--text-h)]">{subject.full_name}</p><p className="text-xs text-[var(--text)]">{subject.student_id} · {subject.grade_level}{subject.section ? ` · Section ${subject.section}` : ''}</p></div>
                                <button type="button" onClick={() => setQrSubject(subject)} disabled={!subject.qr_code_url} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"><QrCode size={14} />Show QR</button>
                            </div>)}
                        </div> : <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-[var(--text)]">No subject found in this order.</p><button type="button" onClick={() => navigate('/coordinator/quick-add')} className="text-sm font-semibold text-blue-800 hover:underline">Quick Add Walk-in</button></div>}
                    </div>}
                </section>

                {loadingList || loadingOrders ? <div className="rounded-xl border border-blue-200 bg-white px-5 py-8 text-center text-sm text-[var(--text)]">Loading assigned order…</div> : !activeOrder ? <div className="rounded-xl border border-blue-200 bg-white px-5 py-8 text-center text-sm text-[var(--text)]">Ask your client admin to assign an order to your account.</div> : total === 0 ? <div className="rounded-xl border border-blue-200 bg-white px-5 py-8 text-center text-sm text-[var(--text)]">No subjects have been added to this order yet.</div> : <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
                    <div className="flex min-w-0 flex-col gap-5"><ProgressHero pct={pct} photographed={photographed} pending={pending} total={total} walkIns={walkIns} /><NextUpList items={nextUp} pending={pending} onShowQR={setQrSubject} /></div>
                    <RecentList items={recent} onViewAll={() => navigate('/coordinator/students')} onShowQR={setQrSubject} />
                </div>}
            </main>
        </div>
    )
}
