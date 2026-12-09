import { useState } from 'react'
import {
    X, CreditCard, CheckCircle2, RotateCcw,
    AlertTriangle, ArrowLeft,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import type { CardReviewStatus } from './institutionTypes'
import { REVISION_REASONS } from './institutionTypes'
import api from '../../utils/api'

interface IDPreviewStudent {
    id: number
    name: string
    student_id: string
    processed_photo?: string | null
    processed_photo_back?: string | null
    revisionReason?: string | null
}

interface IDPreviewModalProps {
    student: IDPreviewStudent
    reviewStatus: CardReviewStatus
    readOnly: boolean
    canApprove: boolean
    onApprove: () => void
    onRevise: (studentId: number, reason: string, note: string) => void
    onClose: () => void
}

export default function IDPreviewModal({
    student,
    reviewStatus,
    readOnly,
    canApprove,
    onApprove,
    onRevise,
    onClose,
}: IDPreviewModalProps) {
    const [mode, setMode] = useState<'preview' | 'revise'>('preview')
    const [side, setSide] = useState<'front' | 'back'>('front')
    const [selectedReason, setSelectedReason] = useState('')
    const [note, setNote] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const handleApprove = async () => {
        if (loading || readOnly || !canApprove) return
        setError(null)
        setLoading(true)
        try {
            await api.post(`/students/${student.id}/approve/`)
            onApprove()
        } catch (err: any) {
            setError(err.response?.data?.error || 'Failed to approve the card.')
        } finally {
            setLoading(false)
        }
    }

    const handleSubmitRevision = async () => {
        if (loading || readOnly || !selectedReason) return
        setError(null)
        setLoading(true)
        try {
            const revisionText = [selectedReason, note.trim()].filter(Boolean).join(': ')
            if (revisionText.length > 1000) {
                setError('Keep the reason and notes under 1,000 characters.')
                setLoading(false)
                return
            }
            await api.post(`/students/${student.id}/request-revision/`, {
                reason: revisionText,
            })
            onRevise(student.id, revisionText, '')
        } catch (err: any) {
            setError(err.response?.data?.error || 'Failed to request a revision.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-[rgba(15,23,42,0.4)] backdrop-blur-[2px]" onClick={onClose} />
            <div className="relative max-h-[92vh] w-[min(520px,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-[var(--bg)] shadow-[0_20px_60px_rgba(0,0,0,0.18)]">

                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
                    <div className="flex items-center gap-2">
                        {mode === 'revise' && (
                            <button onClick={() => { setError(null); setMode('preview') }}
                                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--border)] transition-colors mr-1">
                                <ArrowLeft size={14} className="text-[var(--text)]" />
                            </button>
                        )}
                        <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                            <CreditCard size={15} className="text-blue-700" />
                        </div>
                        <div>
                            <h2 className="text-base font-bold text-[var(--text-h)]">
                                {mode === 'preview' ? 'ID Card Preview' : 'Request Revision'}
                            </h2>
                            <p className="text-xs text-[var(--text)]">{student.student_id}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[var(--border)] transition-colors">
                        <X size={16} className="text-[var(--text)]" />
                    </button>
                </div>

                {error && (
                    <p role="alert" className="mx-6 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                        {error}
                    </p>
                )}

                {mode === 'preview' ? (
                    <div className="flex flex-col gap-4 px-5 py-4">
                        <div className="flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-[var(--bg)] p-1">
                            <button type="button" onClick={() => setSide('front')} aria-pressed={side === 'front'} className={cn('rounded-md px-4 py-1.5 text-xs font-semibold', side === 'front' ? 'bg-blue-600 text-white' : 'text-[var(--text)]')}>Front</button>
                            <button type="button" disabled={!student.processed_photo_back} onClick={() => setSide('back')} aria-pressed={side === 'back'} className={cn('rounded-md px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40', side === 'back' ? 'bg-blue-600 text-white' : 'text-[var(--text)]')}>Back</button>
                        </div>
                        <div className="flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-blue-200 bg-blue-50 p-3 sm:min-h-[380px]">
                            {(side === 'back' ? student.processed_photo_back : student.processed_photo) ? (
                                <img src={(side === 'back' ? student.processed_photo_back : student.processed_photo) ?? undefined} alt={`${student.name} ${side} ID card`} className="max-h-[58vh] w-full object-contain" />
                            ) : <div className="flex flex-col items-center gap-2 text-center text-[var(--text)]"><CreditCard size={28} className="text-[var(--text)]" /><p className="text-xs">{side === 'back' ? 'No back side was rendered for this ID.' : 'The rendered ID preview is unavailable.'}</p></div>}
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="font-semibold text-[var(--text-h)]">{student.name}</span>
                            <span className="font-mono text-[var(--text)]">{student.student_id}</span>
                        </div>

                        {/* Status banner */}
                        {reviewStatus !== 'pending' && (
                            <div className={cn(
                                'flex items-center gap-2 px-3.5 py-2.5 rounded-lg border text-sm font-medium',
                                reviewStatus === 'approved'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-red-50 border-red-300 text-red-700'
                            )}>
                                {reviewStatus === 'approved'
                                    ? <><CheckCircle2 size={15} /> This ID has been approved</>
                                    : <><AlertTriangle size={15} /> Revision requested for this ID</>}
                            </div>
                        )}
                        {reviewStatus === 'revision' && student.revisionReason && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-4 text-red-800">Client revision: {student.revisionReason}</p>}

                        {/* Actions */}
                        {!readOnly && <div className="flex gap-3">
                            <button
                                onClick={handleApprove}
                                disabled={loading || !canApprove || reviewStatus === 'approved'}
                                className={cn(
                                    'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm',
                                    reviewStatus === 'approved'
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-default'
                                        : 'bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50'
                                )}>
                                <CheckCircle2 size={16} />
                                {reviewStatus === 'approved' ? 'Approved' : loading ? 'Approving…' : 'Approve ID'}
                            </button>
                            <button
                                onClick={() => { setError(null); setMode('revise') }}
                                disabled={loading}
                                className={cn(
                                    'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border transition-all',
                                    reviewStatus === 'revision'
                                        ? 'bg-red-50 text-red-700 border-red-300 cursor-default'
                                        : 'bg-[var(--bg)] text-amber-600 border-amber-200 hover:bg-amber-50'
                                )}>
                                <RotateCcw size={16} />
                                {reviewStatus === 'revision' ? 'Revision Sent' : 'Request Revision'}
                            </button>
                        </div>}
                    </div>
                ) : (
                    <div className="px-6 py-5 flex flex-col gap-4">
                        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                            <AlertTriangle size={14} className="text-amber-600 mt-0.5 shrink-0" />
                            <div>
                                <p className="text-sm font-semibold text-amber-800">Requesting revision for {student.name}</p>
                                <p className="text-sm text-amber-800 opacity-80 mt-0.5">Select a reason below. The operator will be notified and the ID will be flagged for correction.</p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">Reason for Revision</label>
                            {REVISION_REASONS.map((reason) => (
                                <label key={reason}
                                    className={cn(
                                        'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all',
                                        selectedReason === reason
                                            ? 'border-amber-600 bg-amber-50'
                                            : 'border-[var(--border)] hover:border-amber-200 hover:bg-amber-50'
                                    )}>
                                    <div className={cn(
                                        'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all',
                                        selectedReason === reason ? 'border-amber-600 bg-amber-600' : 'border-[var(--border)]'
                                    )}>
                                        {selectedReason === reason && <div className="w-1.5 h-1.5 rounded-full bg-[var(--bg)]" />}
                                    </div>
                                    <span className="text-sm text-[var(--text-h)]">{reason}</span>
                                    <input type="radio" name="reason" value={reason} className="hidden"
                                        checked={selectedReason === reason} onChange={() => setSelectedReason(reason)} />
                                </label>
                            ))}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-sm font-semibold text-[var(--text-h)] uppercase tracking-[0.4px]">
                                Additional Notes <span className="text-[var(--text)] normal-case font-normal">(optional)</span>
                            </label>
                            <textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="Describe the issue in more detail..."
                                maxLength={900}
                                rows={3}
                                className="border border-blue-200 rounded-lg px-3 py-2.5 text-xs text-[var(--text-h)] placeholder-[var(--text)] focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-600 transition-colors resize-none"
                            />
                            <span className="text-right text-xs text-[var(--text)]">{note.length}/900</span>
                        </div>

                        <div className="flex items-center gap-2.5">
                            <button onClick={() => { setError(null); setMode('preview') }}
                                className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--text)] hover:bg-blue-50 transition-colors">
                                Cancel
                            </button>
                            <button
                                onClick={handleSubmitRevision}
                                disabled={!selectedReason || loading}
                                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
                                <RotateCcw size={15} />
                                {loading ? 'Submitting…' : 'Submit Revision'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
