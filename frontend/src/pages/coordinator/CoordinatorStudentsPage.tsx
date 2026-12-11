import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Users, QrCode, Camera, Check, UserPlus } from 'lucide-react'
import { cn } from '../../lib/utils'
import api from '../../utils/api'
import toast from 'react-hot-toast'
import CoordQRModal from '../../components/coordinator/CoordQRModal'
import type { CoordSubject } from '../../components/coordinator/coordinatorTypes'
import { PHOTO_STATUS_CFG, getInitials, getHue } from '../../components/coordinator/coordinatorTypes'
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

// ── Mobile subject card ───────────────────────────────────────────────────────

function SubjectMobileCard({
    subject,
    onMark,
    onQR,
}: {
    subject: CoordSubject
    onMark: (id: number) => void
    onQR: (s: CoordSubject) => void
}) {
    return (
        <div
            className={cn(
                'bg-white border rounded-xl px-4 py-3 shadow-[0px_1px_2px_rgba(0,0,0,0.04)] flex items-center gap-3',
                subject.is_photographed ? 'border-[#bbf7d0]' : 'border-[#e2e8f0]'
            )}>
            <div className="relative shrink-0">
                <Avatar name={subject.full_name} id={subject.id} size={42} />
                {subject.is_photographed && (
                    <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#22c55e] border-2 border-white flex items-center justify-center">
                        <Check size={8} className="text-white" />
                    </div>
                )}
            </div>
            <div className="flex-1 min-w-0">
                <div className="text-[14px] font-semibold text-[#0b1c30] truncate">{subject.full_name}</div>
                <div className="text-[11px] text-[#9ba3af]">
                    {subject.student_id} · {subject.grade_level}
                    {subject.section ? ` · ${subject.section}` : ''}
                </div>
                {subject.is_walk_in && (
                    <span className="text-[10px] font-bold text-[#7e22ce]">Walk-in</span>
                )}
            </div>
            {!subject.is_photographed && (
                <button
                    onClick={() => onMark(subject.id)}
                    className="w-10 h-10 rounded-xl bg-[#7e22ce] flex items-center justify-center shadow-sm active:scale-95 transition-transform">
                    <Camera size={16} className="text-white" />
                </button>
            )}
            <button
                onClick={() => subject.qr_code_url && onQR(subject)}
                disabled={!subject.qr_code_url}
                className="w-10 h-10 rounded-xl bg-[#f1f5f9] flex items-center justify-center active:scale-95 transition-transform ml-1 disabled:opacity-30">
                <QrCode size={16} className="text-[#64748b]" />
            </button>
        </div>
    )
}

// ── Desktop table row ─────────────────────────────────────────────────────────

function SubjectTableRow({
    subject,
    onMark,
    onQR,
}: {
    subject: CoordSubject
    onMark: (id: number) => void
    onQR: (s: CoordSubject) => void
}) {
    const statusKey = subject.photo_status in PHOTO_STATUS_CFG ? subject.photo_status : 'PENDING'
    const cfg = PHOTO_STATUS_CFG[statusKey as keyof typeof PHOTO_STATUS_CFG]

    return (
        <tr className="border-b border-[#f8fafc] hover:bg-[#fafbfd] transition-colors">
            <td className="px-6 py-3.5">
                <div className="flex items-center gap-3">
                    <Avatar name={subject.full_name} id={subject.id} size={36} />
                    <div>
                        <div className="text-[14px] font-medium text-[#0b1c30]">{subject.full_name}</div>
                        {subject.is_walk_in && (
                            <span className="text-[10px] font-bold text-[#7e22ce] bg-[#f3e8ff] px-1.5 py-0.5 rounded-full">
                                Walk-in
                            </span>
                        )}
                    </div>
                </div>
            </td>
            <td className="px-6 py-3.5 font-mono text-[13px] text-[#64748b]">{subject.student_id}</td>
            <td className="px-6 py-3.5 text-[13px] text-[#64748b]">
                {subject.grade_level}{subject.section ? ` · ${subject.section}` : ''}
            </td>
            <td className="px-6 py-3.5">
                <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                    style={{ background: cfg.bg, color: cfg.text }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.dot }} />
                    {subject.is_photographed ? 'Photographed' : cfg.label}
                </span>
            </td>
            <td className="px-6 py-3.5">
                <div className="flex items-center justify-end gap-1.5">
                    {subject.qr_code_url && (
                        <button
                            onClick={() => onQR(subject)}
                            className="p-1.5 rounded-lg hover:bg-[#f3e8ff] transition-colors"
                            title="Show QR">
                            <QrCode size={14} className="text-[#7e22ce]" />
                        </button>
                    )}
                    {!subject.is_photographed && (
                        <button
                            onClick={() => onMark(subject.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7e22ce] text-white text-[12px] font-medium hover:bg-[#6b21a8] transition-colors shadow-sm">
                            <Camera size={12} />
                            Mark Done
                        </button>
                    )}
                </div>
            </td>
        </tr>
    )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CoordinatorStudentsPage() {
    const navigate = useNavigate()
    const { activeOrderId } = useCoordinatorOrders()
    const [subjects, setSubjects] = useState<CoordSubject[]>([])
    const [loading, setLoading] = useState(false)
    const [filter, setFilter] = useState<'all' | 'pending' | 'photographed' | 'walkins'>('all')
    const [selectedGroup, setSelectedGroup] = useState('all')
    const [sort, setSort] = useState<'class' | 'name'>('class')
    const [search, setSearch] = useState('')
    const [qrSubject, setQrSubject] = useState<CoordSubject | null>(null)
    const latestFetch = useRef(0)

    const fetchSubjects = useCallback(async (orderId: number) => {
        const requestId = ++latestFetch.current
        setLoading(true)
        try {
            const res = await api.get(`/coordinator/orders/${orderId}/students/`)
            if (requestId === latestFetch.current) setSubjects(res.data)
        } catch {
            if (requestId === latestFetch.current) toast.error('Failed to load subjects')
        } finally {
            if (requestId === latestFetch.current) setLoading(false)
        }
    }, [])

    useEffect(() => {
        if (activeOrderId) {
            setSubjects([])
            fetchSubjects(activeOrderId)
        } else {
            latestFetch.current += 1
            setSubjects([])
            setLoading(false)
        }
    }, [activeOrderId, fetchSubjects])

    // Poll every 10 s
    useEffect(() => {
        if (!activeOrderId) return
        const id = setInterval(() => fetchSubjects(activeOrderId), 10_000)
        return () => clearInterval(id)
    }, [activeOrderId, fetchSubjects])

    const handleMarkPhotographed = async (subjectId: number) => {
        try {
            const res = await api.post(`/coordinator/students/${subjectId}/mark-photographed/`)
            setSubjects((prev) =>
                prev.map((s) => s.id === subjectId ? { ...s, is_photographed: res.data.is_photographed } : s)
            )
        } catch {
            toast.error('Failed to update status')
        }
    }

    const total = subjects.length
    const done = subjects.filter((s) => s.is_photographed).length
    const pend = subjects.filter((s) => !s.is_photographed).length
    const walkIns = subjects.filter((s) => s.is_walk_in).length
    const groups = Array.from(new Set(subjects.map((subject) => `${subject.grade_level}${subject.section ? ` · ${subject.section}` : ''}`))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

    const filtered = subjects.filter((s) => {
        const matchFilter =
            filter === 'all' ||
            (filter === 'photographed' && s.is_photographed) ||
            (filter === 'pending' && !s.is_photographed) ||
            (filter === 'walkins' && s.is_walk_in)
        const group = `${s.grade_level}${s.section ? ` · ${s.section}` : ''}`
        const matchGroup = selectedGroup === 'all' || group === selectedGroup
        const q = search.toLowerCase()
        const matchSearch =
            !search ||
            s.full_name.toLowerCase().includes(q) ||
            s.student_id.toLowerCase().includes(q)
        return matchFilter && matchGroup && matchSearch
    }).sort((a, b) => sort === 'name'
        ? a.full_name.localeCompare(b.full_name)
        : `${a.grade_level} ${a.section ?? ''} ${a.full_name}`.localeCompare(`${b.grade_level} ${b.section ?? ''} ${b.full_name}`, undefined, { numeric: true }))

    return (
        <div className="flex flex-col gap-0">
            {qrSubject && <CoordQRModal subject={qrSubject} onClose={() => setQrSubject(null)} />}

            {/* Header */}
            <div className="border-b border-blue-100 bg-white px-5 py-5 sm:px-7">
                <div className="flex items-center gap-3">
                    <h1 className="text-xl font-bold tracking-tight text-[var(--text-h)]">Subjects</h1>
                    <span className="rounded-full bg-blue-700 px-2.5 py-0.5 text-xs font-bold text-white">
                        {total}
                    </span>
                    <button type="button" onClick={() => navigate('/coordinator/quick-add')} className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800"><UserPlus size={15} />Quick Add Walk-in</button>
                </div>
            </div>

            {/* Group and sort controls */}
            <div className="flex flex-wrap items-end gap-3 border-b border-blue-100 bg-white px-5 py-4 sm:px-7">
                <label className="flex min-w-44 flex-col gap-1 text-xs font-semibold text-[var(--text)]">Group
                    <select value={selectedGroup} onChange={(event) => setSelectedGroup(event.target.value)} className="h-10 rounded-lg border border-blue-200 bg-white px-3 text-sm text-[var(--text-h)] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100">
                        <option value="all">All groups</option>{groups.map((group) => <option key={group} value={group}>{group}</option>)}
                    </select>
                </label>
                <label className="flex min-w-40 flex-col gap-1 text-xs font-semibold text-[var(--text)]">Sort
                    <select value={sort} onChange={(event) => setSort(event.target.value as 'class' | 'name')} className="h-10 rounded-lg border border-blue-200 bg-white px-3 text-sm text-[var(--text-h)] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100">
                        <option value="class">Class list order</option><option value="name">Name</option>
                    </select>
                </label>
                <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text)]" />
                    <input type="text" placeholder="Search name or ID" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 w-full rounded-lg border border-blue-200 bg-white pl-9 pr-3 text-sm text-[var(--text-h)] outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100" />
                </div>
            </div>

            {/* Summary filters */}
            <div className="flex items-center gap-2 overflow-x-auto border-b border-blue-100 bg-white px-5 py-3 sm:px-7">
                {(['all', 'pending', 'photographed', 'walkins'] as const).map((f) => (
                    <button
                        key={f}
                        onClick={() => setFilter(f)}
                        className={cn(
                            'shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                            filter === f
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-blue-200 bg-white text-[var(--text)] hover:border-blue-400'
                        )}>
                        {f === 'all' ? 'All' : f === 'pending' ? 'Not photographed' : f === 'photographed' ? 'Photographed' : 'Walk-ins'}{' '}
                        ({f === 'all' ? total : f === 'pending' ? pend : f === 'photographed' ? done : walkIns})
                    </button>
                ))}
            </div>

            {/* Loading */}
            {loading && (
                <div className="flex items-center justify-center py-12">
                    <div className="size-6 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
                </div>
            )}

            {/* Mobile card list */}
            {!loading && (
                <div className="md:hidden px-4 py-4 bg-[#f5f3ff] flex flex-col gap-3 pb-[80px]">
                    {filtered.map((s) => (
                        <SubjectMobileCard
                            key={s.id}
                            subject={s}
                            onMark={handleMarkPhotographed}
                            onQR={setQrSubject}
                        />
                    ))}
                    {filtered.length === 0 && (
                        <div className="flex flex-col items-center py-12 gap-2">
                            <Users size={24} className="text-[#c8cbd9]" />
                            <p className="text-[13px] text-[#9ba3af]">No subjects match</p>
                        </div>
                    )}
                </div>
            )}

            {/* Desktop table */}
            {!loading && (
                <div className="hidden flex-1 bg-blue-50 px-5 py-5 md:block sm:px-7">
                    <div className="overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
                        <table className="w-full border-collapse">
                            <thead>
                                <tr className="border-b border-blue-100 bg-blue-50">
                                    <th className="text-left px-6 py-3.5 text-[11px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Subject</th>
                                    <th className="text-left px-6 py-3.5 text-[11px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Subject ID</th>
                                    <th className="text-left px-6 py-3.5 text-[11px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Grade / Section</th>
                                    <th className="text-left px-6 py-3.5 text-[11px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Photo Status</th>
                                    <th className="text-right px-6 py-3.5 text-[11px] font-bold text-[#64748b] tracking-[0.55px] uppercase">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((s) => (
                                    <SubjectTableRow
                                        key={s.id}
                                        subject={s}
                                        onMark={handleMarkPhotographed}
                                        onQR={setQrSubject}
                                    />
                                ))}
                            </tbody>
                        </table>
                        {filtered.length === 0 && (
                            <div className="flex flex-col items-center py-14 gap-2">
                                <Users size={24} className="text-[#c8cbd9]" />
                                <p className="text-[13px] text-[#9ba3af]">No subjects match your filter</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
