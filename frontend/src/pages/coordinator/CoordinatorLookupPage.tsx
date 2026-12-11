import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X, QrCode, CheckCircle2, Clock, Camera } from 'lucide-react'
import api from '../../utils/api'
import toast from 'react-hot-toast'
import CoordQRModal from '../../components/coordinator/CoordQRModal'
import type { CoordSubject } from '../../components/coordinator/coordinatorTypes'
import { getInitials, getHue } from '../../components/coordinator/coordinatorTypes'
import { cn } from '../../lib/utils'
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

// ── Result card ───────────────────────────────────────────────────────────────

function ResultCard({
    subject,
    onShowQR,
    onMark,
}: {
    subject: CoordSubject
    onShowQR: (s: CoordSubject) => void
    onMark: (s: CoordSubject) => void
}) {
    return (
        <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-300">
            <div className="flex items-center gap-3">
                <Avatar name={subject.full_name} id={subject.id} size={48} />
                <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-[var(--text-h)]">{subject.full_name}</div>
                    <div className="text-xs text-[var(--text)]">
                        {subject.student_id} · {subject.grade_level}
                    </div>
                    {subject.section && (
                        <div className="text-xs text-[var(--text)]">{subject.section}</div>
                    )}
                    {subject.is_walk_in && (
                        <span className="mt-0.5 inline-block rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                            Walk-in
                        </span>
                    )}
                </div>
                <div className="shrink-0">
                    {subject.is_photographed ? (
                        <div className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
                            <CheckCircle2 size={12} />
                            Photographed
                        </div>
                    ) : (
                        <div className="flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                            <Clock size={12} />
                            Pending
                        </div>
                    )}
                </div>
            </div>

            <div className="flex gap-2 mt-4">
                {subject.qr_code_url && (
                    <button
                        onClick={() => onShowQR(subject)}
                        className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-800">
                        <QrCode size={15} />
                        Show QR Code
                    </button>
                )}
                {!subject.is_photographed && (
                    <button
                        onClick={() => onMark(subject)}
                        className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white py-2.5 text-sm font-semibold text-[var(--text-h)] transition-colors hover:bg-blue-50">
                        <Camera size={15} className="text-[#64748b]" />
                        Mark Done
                    </button>
                )}
            </div>
        </div>
    )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoordinatorLookupPage() {
    const navigate = useNavigate()
    const { activeOrder, activeOrderId } = useCoordinatorOrders()
    const [query, setQuery] = useState('')
    const [subjects, setSubjects] = useState<CoordSubject[]>([])
    const [results, setResults] = useState<CoordSubject[]>([])
    const [searching, setSearching] = useState(false)
    const [selectedSubject, setSelectedSubject] = useState<CoordSubject | null>(null)
    const [qrModalSubject, setQrModalSubject] = useState<CoordSubject | null>(null)
    const inputRef = useRef<HTMLInputElement>(null)

    // Load the selected order once; local matching supports both names and IDs.
    useEffect(() => {
        let active = true
        setSubjects([])
        setResults([])
        setSelectedSubject(null)
        if (!activeOrderId) {
            setSearching(false)
            return
        }
        setSearching(true)
        api.get(`/coordinator/orders/${activeOrderId}/students/`)
            .then((response) => { if (active) setSubjects(Array.isArray(response.data) ? response.data : []) })
            .catch(() => { if (active) { setSubjects([]); toast.error('Failed to load subjects for this order') } })
            .finally(() => { if (active) setSearching(false) })
        return () => { active = false }
    }, [activeOrderId])

    useEffect(() => {
        if (query.trim().length < 2) {
            setResults([])
            setSelectedSubject(null)
            return
        }
        const normalizedQuery = query.trim().toLowerCase()
        const matches = subjects.filter((subject) => `${subject.full_name} ${subject.student_id}`.toLowerCase().includes(normalizedQuery))
        setResults(matches)
        setSelectedSubject(matches[0] ?? null)
    }, [query, subjects])

    const handleShowQR = (subject: CoordSubject) => {
        setSelectedSubject(subject)
        if (!window.matchMedia('(min-width: 1024px)').matches) setQrModalSubject(subject)
    }

    const handleMarkPhotographed = async (subject: CoordSubject) => {
        try {
            const res = await api.post(`/coordinator/students/${subject.id}/mark-photographed/`)
            const updated = { ...subject, is_photographed: res.data.is_photographed }
            setResults((prev) => prev.map((s) => s.id === subject.id ? updated : s))
            setSelectedSubject((prev) => prev?.id === subject.id ? updated : prev)
            toast.success(updated.is_photographed ? 'Marked as photographed' : 'Photo status updated')
        } catch {
            toast.error('Failed to update status')
        }
    }

    return (
        <div className="flex flex-col gap-0">
            {qrModalSubject && <CoordQRModal subject={qrModalSubject} onClose={() => setQrModalSubject(null)} />}

            {/* Header */}
            <div className="border-b border-blue-100 bg-white px-5 py-5 sm:px-7">
                <h1 className="text-xl font-bold tracking-tight text-[var(--text-h)]">Subject Lookup</h1>
                <p className="mt-1 text-sm text-[var(--text)]">{activeOrder ? `Searching in #${activeOrder.id} · ${activeOrder.batch_name}` : 'No assigned order selected'}</p>
            </div>

            <div className="bg-blue-50 px-5 py-5 sm:px-7">
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
               <section className="flex min-w-0 flex-col gap-4">
                {/* Large search input */}
                <div className="relative">
                    <Search
                        size={18}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-[#9ba3af] pointer-events-none"
                    />
                    <input
                        ref={inputRef}
                        autoFocus
                        type="text"
                        placeholder="Type subject name or ID..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full rounded-xl border-2 border-blue-200 bg-white py-3.5 pl-12 pr-12 text-base text-[var(--text-h)] outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                    />
                    {query && (
                        <button
                            onClick={() => setQuery('')}
                            className="absolute right-4 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-blue-50 transition-colors hover:bg-blue-100">
                            <X size={12} className="text-blue-800" />
                        </button>
                    )}
                </div>

                {/* Searching indicator */}
                {searching && (
                    <div className="flex items-center gap-2 text-sm text-[var(--text)]">
                        <div className="size-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
                        <span>Searching…</span>
                    </div>
                )}

                {/* Results */}
                {query.trim().length >= 2 && !searching && (
                    results.length > 0 ? (
                        <div className="flex flex-col gap-2 overflow-hidden rounded-xl border border-blue-200 bg-white p-4">
                            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                                {results.length} subject{results.length !== 1 ? 's' : ''} found
                            </p>
                            {results.map((s) => (
                                <ResultCard
                                    key={s.id}
                                    subject={s}
                                    onShowQR={handleShowQR}
                                    onMark={handleMarkPhotographed}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-blue-200 bg-white py-16">
                            <div className="flex size-14 items-center justify-center rounded-2xl bg-blue-50">
                                <Search size={22} className="text-blue-300" />
                            </div>
                            <div className="text-center">
                                <p className="text-sm font-semibold text-[var(--text-h)]">No subject found</p>
                                <p className="mt-0.5 text-sm text-[var(--text)]">
                                    No one named “{query.trim()}” in #{activeOrderId}
                                </p>
                            </div>
                            <div className="flex flex-wrap justify-center gap-2">
                                <button type="button" onClick={() => setQuery('')} className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">Clear Search</button>
                                <button type="button" onClick={() => navigate('/coordinator/quick-add')} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">Quick Add Walk-in</button>
                            </div>
                        </div>
                    )
                )}

                {/* Empty state */}
                {query.trim().length === 0 && (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-blue-200 bg-white py-12">
                        <div className="flex size-16 items-center justify-center rounded-2xl bg-blue-100">
                            <QrCode size={28} className="text-blue-700" />
                        </div>
                        <p className="max-w-[260px] text-center text-sm leading-5 text-[var(--text)]">
                            Start typing a name or ID number. Results appear as you type.
                        </p>
                    </div>
                )}
               </section>
               <aside className="hidden min-h-[420px] flex-col items-center justify-center rounded-xl border border-blue-200 bg-white p-5 text-center shadow-sm lg:flex">
                    {selectedSubject ? <>
                        <div className="mb-4 w-full text-left">
                            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Show this to the photographer</p>
                            <h2 className="mt-2 text-lg font-bold text-[var(--text-h)]">{selectedSubject.full_name}</h2>
                            <p className="text-sm text-[var(--text)]">{selectedSubject.student_id} · {selectedSubject.grade_level}{selectedSubject.section ? ` · ${selectedSubject.section}` : ''}</p>
                        <p className={cn('mt-2 text-sm font-semibold', selectedSubject.is_photographed ? 'text-emerald-700' : 'text-[var(--text)]')}>{selectedSubject.is_photographed ? 'Photographed' : 'Not photographed yet'}</p>
                        </div>
                        {selectedSubject.qr_code_url ? <img src={selectedSubject.qr_code_url} alt={`QR code for ${selectedSubject.full_name}`} className="size-56 rounded-lg border border-blue-200 object-contain p-3" /> : <div className="flex size-56 items-center justify-center rounded-lg border border-dashed border-blue-200 bg-blue-50 text-sm text-[var(--text)]">QR code unavailable</div>}
                        <div className="mt-4 grid w-full gap-2">
                            {!selectedSubject.is_photographed && <button type="button" onClick={() => handleMarkPhotographed(selectedSubject)} className="min-h-10 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">Mark as Photographed</button>}
                            <button type="button" onClick={() => setQrModalSubject(selectedSubject)} className="min-h-10 rounded-lg border border-blue-200 px-4 text-sm font-semibold text-blue-800 hover:bg-blue-50">Full Screen</button>
                        </div>
                    </> : <div className="flex flex-col items-center gap-3 text-sm text-[var(--text)]"><QrCode size={30} className="text-blue-300" /><p>Select a subject to show their QR code.</p></div>}
               </aside>
              </div>
            </div>
        </div>
    )
}
