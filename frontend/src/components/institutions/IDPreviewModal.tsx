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
            <div className="relative max-h-[92vh] w-[min(520px,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-white shadow-[0_20px_60px_rgba(0,0,0,0.18)]">

                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-[#f1f5f9]">
                    <div className="flex items-center gap-2">
                        {mode === 'revise' && (
                            <button onClick={() => { setError(null); setMode('preview') }}
                                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[#f1f5f9] transition-colors mr-1">
                                <ArrowLeft size={14} className="text-[#64748b]" />
                            </button>
                        )}
                        <div className="w-8 h-8 rounded-lg bg-[#f3e8ff] flex items-center justify-center">
                            <CreditCard size={15} className="text-[#7e22ce]" />
                        </div>
                        <div>
                            <h2 className="text-[15px] font-bold text-[#0b1c30]">
                                {mode === 'preview' ? 'ID Card Preview' : 'Request Revision'}
                            </h2>
                            <p className="text-[11px] text-[#9ba3af]">{student.student_id}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#f1f5f9] transition-colors">
                        <X size={16} className="text-[#64748b]" />
                    </button>
                </div>

                {error && (
                    <p role="alert" className="mx-6 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                        {error}
                    </p>
                )}

                {mode === 'preview' ? (
                    <div className="flex flex-col gap-4 px-5 py-4">
                        <div className="flex items-center justify-center gap-1 rounded-lg border border-[#e9dff3] bg-[#faf7fd] p-1">
                            <button type="button" onClick={() => setSide('front')} aria-pressed={side === 'front'} className={cn('rounded-md px-4 py-1.5 text-[10px] font-semibold', side === 'front' ? 'bg-[#9637e8] text-white' : 'text-[#777286]')}>Front</button>
                            <button type="button" disabled={!student.processed_photo_back} onClick={() => setSide('back')} aria-pressed={side === 'back'} className={cn('rounded-md px-4 py-1.5 text-[10px] font-semibold disabled:cursor-not-allowed disabled:opacity-40', side === 'back' ? 'bg-[#9637e8] text-white' : 'text-[#777286]')}>Back</button>
                        </div>
                        <div className="flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-[#e7daf4] bg-[#f7f3ff] p-3 sm:min-h-[380px]">
                            {(side === 'back' ? student.processed_photo_back : student.processed_photo) ? (
                                <img src={(side === 'back' ? student.processed_photo_back : student.processed_photo) ?? undefined} alt={`${student.name} ${side} ID card`} className="max-h-[58vh] w-full object-contain" />
                            ) : <div className="flex flex-col items-center gap-2 text-center text-[#827e90]"><CreditCard size={28} className="text-[#b6a2c6]" /><p className="text-[10px]">{side === 'back' ? 'No back side was rendered for this ID.' : 'The rendered ID preview is unavailable.'}</p></div>}
                        </div>
                        <div className="flex items-center justify-between gap-3 text-[10px]">
                            <span className="font-semibold text-[#302d40]">{student.name}</span>
                            <span className="font-mono text-[#777286]">{student.student_id}</span>
                        </div>

                        {/* Status banner */}
                        {reviewStatus !== 'pending' && (
                            <div className={cn(
                                'flex items-center gap-2 px-3.5 py-2.5 rounded-lg border text-[13px] font-medium',
                                reviewStatus === 'approved'
                                    ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                                    : 'bg-[#fff5f5] border-[#fca5a5] text-[#b91c1c]'
                            )}>
                                {reviewStatus === 'approved'
                                    ? <><CheckCircle2 size={15} /> This ID has been approved</>
                                    : <><AlertTriangle size={15} /> Revision requested for this ID</>}
                            </div>
                        )}
                        {reviewStatus === 'revision' && student.revisionReason && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[10px] leading-4 text-red-800">Client revision: {student.revisionReason}</p>}

                        {/* Actions */}
                        {!readOnly && <div className="flex gap-3">
                            <button
                                onClick={handleApprove}
                                disabled={loading || !canApprove || reviewStatus === 'approved'}
                                className={cn(
                                    'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[14px] font-semibold transition-all shadow-sm',
                                    reviewStatus === 'approved'
                                        ? 'bg-[#dcfce7] text-[#166534] border border-[#bbf7d0] cursor-default'
                                        : 'bg-[#7e22ce] text-white hover:bg-[#6b21a8] disabled:opacity-50'
                                )}>
                                <CheckCircle2 size={16} />
                                {reviewStatus === 'approved' ? 'Approved' : loading ? 'Approving…' : 'Approve ID'}
                            </button>
                            <button
                                onClick={() => { setError(null); setMode('revise') }}
                                disabled={loading}
                                className={cn(
                                    'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-[14px] font-semibold border transition-all',
                                    reviewStatus === 'revision'
                                        ? 'bg-[#fff5f5] text-[#b91c1c] border-[#fca5a5] cursor-default'
                                        : 'bg-white text-[#d97706] border-[#fde68a] hover:bg-[#fffbeb]'
                                )}>
                                <RotateCcw size={16} />
                                {reviewStatus === 'revision' ? 'Revision Sent' : 'Request Revision'}
                            </button>
                        </div>}
                    </div>
                ) : (
                    <div className="px-6 py-5 flex flex-col gap-4">
                        <div className="bg-[#fff8ed] border border-[#fde68a] rounded-xl px-4 py-3 flex items-start gap-2.5">
                            <AlertTriangle size={14} className="text-[#d97706] mt-0.5 shrink-0" />
                            <div>
                                <p className="text-[13px] font-semibold text-[#92400e]">Requesting revision for {student.name}</p>
                                <p className="text-[12px] text-[#92400e] opacity-80 mt-0.5">Select a reason below. The operator will be notified and the ID will be flagged for correction.</p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <label className="text-[12px] font-semibold text-[#374151] uppercase tracking-[0.4px]">Reason for Revision</label>
                            {REVISION_REASONS.map((reason) => (
                                <label key={reason}
                                    className={cn(
                                        'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all',
                                        selectedReason === reason
                                            ? 'border-[#d97706] bg-[#fffbeb]'
                                            : 'border-[#e2e8f0] hover:border-[#fde68a] hover:bg-[#fffdf5]'
                                    )}>
                                    <div className={cn(
                                        'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-all',
                                        selectedReason === reason ? 'border-[#d97706] bg-[#d97706]' : 'border-[#c8cbd9]'
                                    )}>
                                        {selectedReason === reason && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                    </div>
                                    <span className="text-[13px] text-[#374151]">{reason}</span>
                                    <input type="radio" name="reason" value={reason} className="hidden"
                                        checked={selectedReason === reason} onChange={() => setSelectedReason(reason)} />
                                </label>
                            ))}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[12px] font-semibold text-[#374151] uppercase tracking-[0.4px]">
                                Additional Notes <span className="text-[#9ba3af] normal-case font-normal">(optional)</span>
                            </label>
                            <textarea
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="Describe the issue in more detail..."
                                maxLength={900}
                                rows={3}
                                className="border border-[#dfc5f6] rounded-lg px-3 py-2.5 text-[11px] text-[#374151] placeholder-[#aaa5b5] focus:outline-none focus:ring-2 focus:ring-[#f3e8ff] focus:border-[#9637e8] transition-colors resize-none"
                            />
                            <span className="text-right text-[8px] text-[#9690a5]">{note.length}/900</span>
                        </div>

                        <div className="flex items-center gap-2.5">
                            <button onClick={() => { setError(null); setMode('preview') }}
                                className="px-4 py-2.5 rounded-xl border border-[#e2e8f0] text-[13px] text-[#64748b] hover:bg-[#f8fafc] transition-colors">
                                Cancel
                            </button>
                            <button
                                onClick={handleSubmitRevision}
                                disabled={!selectedReason || loading}
                                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#dc2626] text-white text-[13px] font-semibold hover:bg-[#b91c1c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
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
