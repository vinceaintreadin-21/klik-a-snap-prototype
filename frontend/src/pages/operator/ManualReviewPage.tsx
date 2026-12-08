import ViewModeToggle, { type ViewMode } from '../../components/shared/ViewModeToggle'
import { useOrderSelection } from '../../hooks/useOrderSelection'
/**
 * ManualReviewPage — operator manual review workspace.
 * Visual design: QUEUEBITS_UI/ManualReviewView.tsx
 * Data: real API — useStudentsForOrder, useManualLinkPhoto, manual-crop, reject-photo
 */

import { useState, useMemo, useRef, useCallback, useEffect } from 'react'
import { useOrders } from '../../context/OrderContext'
import { useStudentsForOrder } from '../../hooks/useUploadPhotos'
import api from '../../utils/api'
import {
  ChevronLeft, ChevronRight, Search, ZoomIn, ZoomOut,
  RotateCcw, RotateCw, Maximize2, Check, X, AlertTriangle,
  RefreshCw, Users, QrCode, ScanFace,
  Bug, Upload, Move, Loader2, ArrowRight, ImageOff,
} from 'lucide-react'
import { cn } from '../../lib/utils'

// ─── Types ────────────────────────────────────────────────────────────────────

type IssueType = 'no_qr' | 'qr_not_found' | 'no_face' | 'error'

interface ReviewStudent {
  id: number
  processing_attempt_id?: number
  student_id: string
  full_name: string
  grade_level: string
  photo_status: string
  fail_reason: string
  original_photo_url?: string | null | undefined
  processed_photo_url?: string | null
  decoded_qr_data?: string
  processing_stage?: string
  processing_time?: string
  processing_elapsed_ms?: number
  processing_tries?: number
  source_photo_corrupt?: boolean
}

interface CropBox { x: number; y: number; w: number; h: number }

// ─── Constants ────────────────────────────────────────────────────────────────

const ISSUE_LABELS: Record<IssueType, string> = {
  no_qr:        'No QR Found',
  qr_not_found: 'QR Not in List',
  no_face:      'No Face Found',
  error:        'Processing Error',
}

const ISSUE_STRIP: Record<IssueType, string> = {
  no_qr:        '#f97316',
  qr_not_found: '#d97706',
  no_face:      '#ec4899',
  error:        '#f43f5e',
}

const HUES = [210, 350, 160, 40, 270, 15, 195, 310, 55, 130, 240, 180, 320, 95]

function issueType(s: ReviewStudent): IssueType {
  const r = s.fail_reason as IssueType
  if (['no_qr', 'qr_not_found', 'no_face', 'error'].includes(r)) return r
  return 'error'
}

// ─── Avatar placeholder ───────────────────────────────────────────────────────

function Avatar({ hue, size = 40 }: { hue: number; size?: number }) {
  return (
    <div
      className="rounded-lg overflow-hidden shrink-0 relative"
      style={{ width: size, height: size }}
    >
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(135deg, hsl(${hue},55%,55%), hsl(${hue},60%,40%))` }}
      />
      <svg viewBox="0 0 40 50" width="70%"
        className="absolute bottom-0 left-1/2 -translate-x-1/2 opacity-30" fill="white">
        <circle cx="20" cy="14" r="10" />
        <ellipse cx="20" cy="44" rx="16" ry="14" />
      </svg>
    </div>
  )
}

// ─── Photo viewer ─────────────────────────────────────────────────────────────

function CropOverlay({ crop, onChange }: { crop: CropBox; onChange: (c: CropBox) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    mode: 'move' | 'br' | 'tr' | 'bl' | 'tl'
    sx: number; sy: number; sc: CropBox
  } | null>(null)

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

  const onMouseMove = useCallback((e: MouseEvent) => {
    if (!dragRef.current || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const dx = ((e.clientX - dragRef.current.sx) / rect.width) * 100
    const dy = ((e.clientY - dragRef.current.sy) / rect.height) * 100
    const sc = dragRef.current.sc
    const MIN = 15

    if (dragRef.current.mode === 'move') {
      onChange({ ...sc, x: clamp(sc.x + dx, 0, 100 - sc.w), y: clamp(sc.y + dy, 0, 100 - sc.h) })
    } else if (dragRef.current.mode === 'br') {
      onChange({ ...sc, w: clamp(sc.w + dx, MIN, 100 - sc.x), h: clamp(sc.h + dy, MIN, 100 - sc.y) })
    } else if (dragRef.current.mode === 'tr') {
      const newH = clamp(sc.h - dy, MIN, sc.y + sc.h)
      onChange({ ...sc, y: clamp(sc.y + dy, 0, sc.y + sc.h - MIN), w: clamp(sc.w + dx, MIN, 100 - sc.x), h: newH })
    } else if (dragRef.current.mode === 'bl') {
      const newW = clamp(sc.w - dx, MIN, sc.x + sc.w)
      onChange({ ...sc, x: clamp(sc.x + dx, 0, sc.x + sc.w - MIN), w: newW, h: clamp(sc.h + dy, MIN, 100 - sc.y) })
    } else if (dragRef.current.mode === 'tl') {
      const newW = clamp(sc.w - dx, MIN, sc.x + sc.w)
      const newH = clamp(sc.h - dy, MIN, sc.y + sc.h)
      onChange({ x: clamp(sc.x + dx, 0, sc.x + sc.w - MIN), y: clamp(sc.y + dy, 0, sc.y + sc.h - MIN), w: newW, h: newH })
    }
  }, [onChange])

  const onMouseUp = useCallback(() => { dragRef.current = null }, [])

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [onMouseMove, onMouseUp])

  type DragMode = 'move' | 'br' | 'tr' | 'bl' | 'tl'
  const startDrag = (mode: DragMode, e: React.MouseEvent) => {
    e.stopPropagation()
    dragRef.current = { mode, sx: e.clientX, sy: e.clientY, sc: { ...crop } }
  }

  const handle = 'absolute w-3 h-3 bg-white border-2 border-purple-500 rounded-sm z-20'

  return (
    <div ref={containerRef} className="absolute inset-0 z-10">
      {/* Vignette outside crop */}
      <div className="absolute inset-0 bg-black/50 pointer-events-none" style={{
        clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ${crop.y}%, ${crop.x}% ${crop.y}%, ${crop.x}% ${crop.y + crop.h}%, ${crop.x + crop.w}% ${crop.y + crop.h}%, ${crop.x + crop.w}% ${crop.y}%, 0% ${crop.y}%)`,
      }} />
      {/* Crop box */}
      <div
        className="absolute border-2 border-white/80 cursor-move"
        style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.w}%`, height: `${crop.h}%` }}
        onMouseDown={(e) => startDrag('move', e)}
      >
        {/* Rule-of-thirds */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/3 left-0 right-0 h-px bg-white/20" />
          <div className="absolute top-2/3 left-0 right-0 h-px bg-white/20" />
          <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/20" />
          <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/20" />
        </div>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Move size={14} className="text-white/40" />
        </div>
      </div>
      {/* Corner handles */}
      <div className={cn(handle, 'cursor-nw-resize')} style={{ left: `${crop.x}%`, top: `${crop.y}%`, transform: 'translate(-50%,-50%)' }} onMouseDown={(e) => startDrag('tl', e)} />
      <div className={cn(handle, 'cursor-ne-resize')} style={{ left: `${crop.x + crop.w}%`, top: `${crop.y}%`, transform: 'translate(-50%,-50%)' }} onMouseDown={(e) => startDrag('tr', e)} />
      <div className={cn(handle, 'cursor-sw-resize')} style={{ left: `${crop.x}%`, top: `${crop.y + crop.h}%`, transform: 'translate(-50%,-50%)' }} onMouseDown={(e) => startDrag('bl', e)} />
      <div className={cn(handle, 'cursor-se-resize')} style={{ left: `${crop.x + crop.w}%`, top: `${crop.y + crop.h}%`, transform: 'translate(-50%,-50%)' }} onMouseDown={(e) => startDrag('br', e)} />
    </div>
  )
}

function PhotoViewer({
  student,
  hue,
  cropEnabled,
  crop,
  onCropChange,
  onPhotoUnavailable,
}: {
  student: ReviewStudent
  hue: number
  cropEnabled?: boolean
  crop?: CropBox
  onCropChange?: (c: CropBox) => void
  onPhotoUnavailable?: () => void
}) {
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [imageLoadFailed, setImageLoadFailed] = useState(false)
  const issue = issueType(student)
  const fileName = student.original_photo_url?.split('/').pop()?.split('?')[0] || student.student_id || `Photo ${student.id}`

  const reset = () => { setZoom(1); setRotation(0) }

  return (
    <div className="flex-1 min-w-0 bg-[#f7f4ff] flex flex-col overflow-hidden">
      <div className="flex-1 flex items-center justify-center relative select-none p-4 sm:p-6">
        {/* Issue badge */}
        <div className={cn(
          'absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[9px] font-semibold z-10',
          issue === 'no_qr' ? 'border-orange-200 bg-orange-50 text-orange-800'
            : issue === 'qr_not_found' ? 'border-amber-200 bg-amber-50 text-amber-800'
            : issue === 'no_face' ? 'border-pink-200 bg-pink-50 text-pink-700'
              : 'border-red-200 bg-red-50 text-red-700',
        )}>
          <AlertTriangle size={11} />
          {ISSUE_LABELS[issue]}
        </div>

        {/* Photo / placeholder */}
        <div className="relative overflow-hidden rounded-lg border border-purple-100 bg-white shadow-lg" style={{ width: 224, height: 288, maxWidth: '70vw', maxHeight: '55vh' }}>
          {student.original_photo_url && !student.source_photo_corrupt && !imageLoadFailed ? (
            <img
              src={student.original_photo_url}
              alt={student.full_name}
              className="w-full h-full object-cover transition-transform duration-150"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
              onError={() => { setImageLoadFailed(true); onPhotoUnavailable?.() }}
            />
          ) : issue === 'error' ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-red-200 bg-white px-4 text-center">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-red-50 text-red-500"><ImageOff size={17} /></div>
              <p className="text-[10px] font-bold text-slate-800">Can’t show this photo</p>
              <p className="text-[8px] leading-snug text-slate-500">{fileName} couldn’t be read. It may be damaged or only partially uploaded.</p>
              <p className="text-[7px] text-slate-400">{fileName}</p>
            </div>
          ) : (
            <div
              className="w-full h-full relative transition-transform duration-150"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            >
              <div
                className="w-full h-full"
                style={{ background: `linear-gradient(160deg, hsl(${hue},35%,32%), hsl(${hue},45%,22%))` }}
              />
              <svg viewBox="0 0 40 50"
                className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 opacity-20" fill="white">
                <circle cx="20" cy="13" r="10" />
                <ellipse cx="20" cy="44" rx="16" ry="14" />
              </svg>
              <div className="absolute top-2 left-2 bg-black/40 text-white/80 text-[8px] font-mono px-1.5 py-0.5 rounded">
                {fileName}
              </div>
            </div>
          )}

          {/* Crop overlay */}
          {cropEnabled && crop && onCropChange && (
            <CropOverlay crop={crop} onChange={onCropChange} />
          )}

          {/* No-face scan overlay */}
          {issue === 'no_face' && !cropEnabled && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55">
              <div className="w-14 h-14 rounded-full bg-gray-800/80 border border-gray-600 flex items-center justify-center">
                <ScanFace size={26} className="text-gray-400" />
              </div>
              <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">No face found</span>
            </div>
          )}
        </div>

        {/* Crop readout */}
        {cropEnabled && crop && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/70 text-white/60 text-[10px] font-mono px-3 py-1 rounded-lg border border-white/10">
            Crop: {Math.round(crop.w)}% × {Math.round(crop.h)}% at ({Math.round(crop.x)}%, {Math.round(crop.y)}%)
          </div>
        )}
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-center gap-1.5 py-2 border-t border-purple-100 bg-white">
        {[
          { Icon: ZoomIn,    title: 'Zoom in',       action: () => setZoom(z => Math.min(3, z + 0.25)) },
          { Icon: ZoomOut,   title: 'Zoom out',      action: () => setZoom(z => Math.max(0.5, z - 0.25)) },
          { Icon: RotateCcw, title: 'Rotate left',   action: () => setRotation(r => r - 90) },
          { Icon: RotateCw,  title: 'Rotate right',  action: () => setRotation(r => r + 90) },
          { Icon: Maximize2, title: 'Fit to screen', action: reset },
        ].map(({ Icon, title, action }) => (
          <button key={title} title={title} onClick={action}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-purple-100 bg-white text-slate-500 hover:bg-purple-50 hover:text-purple-700 transition-all">
            <Icon size={14} />
          </button>
        ))}
        {(zoom !== 1 || rotation !== 0) && (
          <span className="text-[10px] text-white/40 font-mono ml-1">
            {Math.round(zoom * 100)}% · {rotation}°
          </span>
        )}
      </div>
    </div>
  )
}

// ─── Right panel: QR Link (no_qr) ────────────────────────────────────────────

function QRLinkPanel({
  orderId,
  student,
  onResolved,
  onReject,
}: {
  orderId: number
  student: ReviewStudent
  onResolved: () => void
  onReject: () => void
}) {
  const [allStudents, setAllStudents] = useState<any[]>([])
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.get(`/orders/${orderId}/students/`).then(r => setAllStudents(r.data.filter((subject: any) => subject.id > 0))).catch(() => {})
  }, [orderId])

  const results = useMemo(() => {
    const q = query.toLowerCase()
    if (!q) return allStudents.slice(0, 8)
    return allStudents.filter(s =>
      s.full_name.toLowerCase().includes(q) ||
      s.student_id.toLowerCase().includes(q)
    )
  }, [allStudents, query])

  const selected = allStudents.find(s => s.id === selectedId)

  const handleConfirm = async () => {
    if (!selectedId) return
    setLoading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('student_id', String(selectedId))
      if (student.processing_attempt_id) {
        formData.append('processing_attempt_id', String(student.processing_attempt_id))
      }
      if (photo) {
        formData.append('photo', photo)
      } else if (student.original_photo_url) {
        // Re-link using existing photo URL by sending the student's current photo
        // The backend manual-link endpoint requires a file; fetch and re-upload
        const blob = await fetch(student.original_photo_url).then(r => r.blob())
        formData.append('photo', blob, `${student.student_id}.jpg`)
      }
      await api.post(`/orders/${orderId}/students/manual-link/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      await api.post(`/students/${selectedId}/process-linked/`)

      onResolved()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to link photo')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-[300px] bg-white border-l border-gray-100 flex flex-col overflow-hidden shrink-0">
      <div className="px-5 pt-5 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2 mb-1">
          <QrCode size={14} className="text-red-500" />
          <span className="text-[11px] font-bold text-gray-900 uppercase tracking-widest">Student Search & Link</span>
        </div>
        <p className="text-[12px] text-gray-400 leading-snug">
          No QR code detected. Find the correct student and link this photo to their record.
        </p>
      </div>

      <div className="px-5 py-4 flex-1 flex flex-col gap-3 overflow-hidden">
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by name or student ID…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-100 focus:border-purple-300 placeholder:text-gray-400 transition-all"
          />
        </div>

        <div className="flex-1 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50 min-h-0">
          {results.length === 0 ? (
            <div className="py-6 text-center text-sm text-gray-400">No students found</div>
          ) : results.map((s, i) => (
            <button key={s.id} onClick={() => setSelectedId(s.id)}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors',
                s.id === selectedId ? 'bg-purple-50' : 'hover:bg-gray-50',
              )}>
              <Avatar hue={HUES[i % HUES.length]} size={34} />
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium text-gray-900 truncate">{s.full_name}</div>
                <div className="text-[11px] text-gray-400">{s.grade_level} · {s.student_id}</div>
              </div>
              {s.id === selectedId && <Check size={14} className="text-purple-600 shrink-0" />}
            </button>
          ))}
        </div>

        {selected && (
          <div className="flex items-center gap-2 bg-purple-50 border border-purple-100 rounded-xl px-3 py-2.5">
            <Avatar hue={HUES[results.findIndex(s => s.id === selectedId) % HUES.length]} size={28} />
            <div className="flex-1 min-w-0">
              <div className="text-[12px] font-semibold text-purple-900 truncate">{selected.full_name}</div>
              <div className="text-[11px] text-purple-700">{selected.grade_level}</div>
            </div>
            <button onClick={() => setSelectedId(null)} className="text-purple-400 hover:text-purple-600">
              <X size={13} />
            </button>
          </div>
        )}

        {/* Optional: upload new photo */}
        <div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden"
            onChange={e => setPhoto(e.target.files?.[0] ?? null)} />
          <button onClick={() => fileRef.current?.click()}
            className="w-full text-[11px] text-gray-500 hover:text-gray-700 border border-dashed border-gray-200 hover:border-gray-300 rounded-lg py-2 transition-colors">
            {photo ? `📎 ${photo.name}` : 'Upload a new photo (optional)'}
          </button>
        </div>

        {error && <p className="text-[11px] text-red-500">{error}</p>}
      </div>

      <div className="px-5 py-4 border-t border-gray-100 space-y-2">
        <button onClick={handleConfirm} disabled={!selectedId || loading}
          className={cn(
            'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all',
            selectedId && !loading
              ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-sm shadow-purple-200'
              : 'bg-gray-100 text-gray-400 cursor-not-allowed',
          )}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
          Confirm Link & Requeue
        </button>
        {!student.processing_attempt_id && <button onClick={onReject}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold border border-red-200 text-red-600 hover:bg-red-50 transition-all">
          <X size={13} />
          Reject Photo
        </button>}
      </div>
    </div>
  )
}

// ─── Right panel: QR Conflict (qr_not_found) ─────────────────────────────────

function QRConflictPanel({
  orderId,
  student,
  onResolved,
  onReject,
}: {
  orderId: number
  student: ReviewStudent
  onResolved: () => void
  onReject: () => void
}) {
  const [allStudents, setAllStudents] = useState<any[]>([])
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get(`/orders/${orderId}/students/`).then(r => setAllStudents(r.data.filter((subject: any) => subject.id > 0))).catch(() => {})
  }, [orderId])

  const pending = useMemo(() => {
    const q = query.toLowerCase()
    const pool = allStudents
    if (!q) return pool
    return pool.filter(s =>
      s.full_name.toLowerCase().includes(q) || s.student_id.toLowerCase().includes(q)
    )
  }, [allStudents, query, student.id])

  const selected = allStudents.find(s => s.id === selectedId)

  const handleResolve = async () => {
    if (!selectedId) return
    setLoading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('student_id', String(selectedId))
      if (student.processing_attempt_id) {
        formData.append('processing_attempt_id', String(student.processing_attempt_id))
      } else if (student.original_photo_url) {
        const blob = await fetch(student.original_photo_url).then(r => r.blob())
        formData.append('photo', blob, `${student.student_id}.jpg`)
      }
      await api.post(`/orders/${orderId}/students/manual-link/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      await api.post(`/students/${selectedId}/process-linked/`)
      onResolved()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to resolve')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-[300px] bg-white border-l border-gray-100 flex flex-col overflow-hidden shrink-0">
      <div className="px-5 pt-5 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2 mb-1">
          <QrCode size={14} className="text-orange-500" />
          <span className="text-[11px] font-bold text-gray-900 uppercase tracking-widest">QR Not in List</span>
        </div>
        <p className="text-[12px] text-gray-400 leading-snug">
          A QR code was detected, but it does not match a subject in this order.
        </p>
      </div>

      {/* Decoded QR */}
      <div className="mx-5 mt-4 p-3 bg-orange-50 border border-orange-100 rounded-xl">
        <div className="flex items-center gap-1.5 mb-1">
          <QrCode size={11} className="text-orange-400" />
          <span className="text-[10px] font-bold text-orange-600 uppercase tracking-widest">QR Status</span>
        </div>
        <code className="text-sm font-mono font-bold text-orange-900 break-all">
          {student.decoded_qr_data || 'QR detected, but not in this order'}
        </code>
        <p className="text-[11px] text-orange-500 mt-1">Assign this photo to the correct subject record.</p>
      </div>

      <div className="px-5 py-4 flex-1 flex flex-col gap-2 overflow-hidden">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Assign to student</span>
          <span className="text-[10px] text-gray-400">{pending.length} available</span>
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input type="text" placeholder="Filter students…" value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-100 focus:border-orange-300 placeholder:text-gray-400" />
        </div>
        <div className="flex-1 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50 min-h-0">
          {pending.map((s, i) => (
            <button key={s.id} onClick={() => setSelectedId(s.id)}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors',
                s.id === selectedId ? 'bg-orange-50' : 'hover:bg-gray-50',
              )}>
              <Avatar hue={HUES[i % HUES.length]} size={30} />
              <div className="flex-1 min-w-0">
                <div className="text-[12px] font-medium text-gray-900 truncate">{s.full_name}</div>
                <div className="text-[10px] text-gray-400">{s.grade_level} · {s.student_id}</div>
              </div>
              {s.id === selectedId && <Check size={13} className="text-orange-500 shrink-0" />}
            </button>
          ))}
        </div>
        {error && <p className="text-[11px] text-red-500">{error}</p>}
      </div>

      <div className="px-5 py-4 border-t border-gray-100 space-y-2">
        {selected && (
          <div className="text-[11px] text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-2">
            Will link photo to <span className="font-semibold text-gray-700">{selected.full_name}</span> and requeue.
          </div>
        )}
        <button onClick={handleResolve} disabled={!selectedId || loading}
          className={cn(
            'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all',
            selectedId && !loading
              ? 'bg-orange-500 hover:bg-orange-600 text-white'
              : 'bg-gray-100 text-gray-400 cursor-not-allowed',
          )}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={15} />}
          Resolve & Reprocess
        </button>
        {!student.processing_attempt_id && <button onClick={onReject}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold border border-red-200 text-red-600 hover:bg-red-50 transition-all">
          <X size={13} />
          Reject Photo
        </button>}
      </div>
    </div>
  )
}

// ─── Right panel: Manual Crop (no_face) ──────────────────────────────────────

function CropPanel({
  orderId,
  student,
  crop,
  onCropChange,
  onResolved,
  onReject,
}: {
  orderId: number
  student: ReviewStudent
  crop: CropBox
  onCropChange: (crop: CropBox) => void
  onResolved: () => void
  onReject: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adjustCrop, setAdjustCrop] = useState(true)

  const handleApply = async () => {
    if (!student.original_photo_url) {
      setError('No original photo available to crop.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      if (!adjustCrop) {
        await api.post(`/students/${student.id}/reprocess/`)
        onResolved()
        return
      }
      // We need the actual pixel dimensions to convert % → px
      const img = new Image()
      img.src = student.original_photo_url
      await new Promise<void>((resolve, reject) => {
        img.onload  = () => resolve()
        img.onerror = () => reject()
      })
      const W = img.naturalWidth
      const H = img.naturalHeight

      const formData = new FormData()
      formData.append('crop_x',      String(Math.round((crop.x / 100) * W)))
      formData.append('crop_y',      String(Math.round((crop.y / 100) * H)))
      formData.append('crop_width',  String(Math.round((crop.w / 100) * W)))
      formData.append('crop_height', String(Math.round((crop.h / 100) * H)))

      await api.post(
        `/orders/${orderId}/students/${student.id}/manual-crop/`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      )
      onResolved()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Crop failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-[300px] bg-white border-l border-gray-100 flex flex-col overflow-hidden shrink-0">
      <div className="px-5 pt-5 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2 mb-1">
          <ScanFace size={14} className="text-slate-500" />
          <span className="text-[11px] font-bold text-gray-900 uppercase tracking-widest">Manual Crop Editor</span>
        </div>
        <p className="text-[12px] text-gray-400 leading-snug">
          Face detection failed. Drag the crop box on the photo to frame the student's face manually.
        </p>
      </div>

      <div className="px-4 py-3 flex-1 flex flex-col gap-3 overflow-y-auto">
        <div className="rounded-lg border border-emerald-100 bg-emerald-50 px-2.5 py-2 text-[9px] text-emerald-800">Face not detected. Choose a crop or use the automatic crop.</div>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2 text-[9px]">
          <input type="radio" checked={!adjustCrop} onChange={() => setAdjustCrop(false)} className="mt-0.5 accent-purple-600" />
          <span><strong className="block text-slate-800">Keep automatic crop</strong><span className="text-slate-500">Use the crop already selected by the system.</span></span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-purple-200 bg-purple-50 p-2 text-[9px]">
          <input type="radio" checked={adjustCrop} onChange={() => setAdjustCrop(true)} className="mt-0.5 accent-purple-600" />
          <span><strong className="block text-slate-800">Adjust crop</strong><span className="text-slate-500">Drag the box on the photo to frame the face.</span></span>
        </label>
        {adjustCrop && <div className="grid grid-cols-2 gap-2">
          {([
            ['X', 'x'], ['Y', 'y'], ['Width', 'w'], ['Height', 'h'],
          ] as const).map(([label, key]) => (
            <label key={key} className="text-[8px] font-medium text-slate-500">{label}
              <input type="number" min={0} max={100} value={Math.round(crop[key])}
                onChange={e => onCropChange({ ...crop, [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                className="mt-1 w-full rounded-md border border-purple-100 px-2 py-1.5 text-[9px] text-slate-800 outline-none focus:border-purple-400" />
            </label>
          ))}
        </div>}
        <p className="text-[8px] text-slate-400">Crop values are percentages of the original photo.</p>
        {error && <p className="text-[11px] text-red-500">{error}</p>}
      </div>

      <div className="px-5 py-4 border-t border-gray-100 space-y-2">
        <button onClick={handleApply} disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-md text-[9px] font-semibold bg-purple-600 hover:bg-purple-700 text-white transition-all disabled:opacity-60">
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
          {adjustCrop ? 'Save Crop and Continue' : 'Use Automatic Crop'}
        </button>
        <button onClick={() => onCropChange({ x: 20, y: 8, w: 60, h: 72 })} className="w-full rounded-md border border-purple-200 py-1.5 text-[9px] font-semibold text-purple-700 hover:bg-purple-50">Reset Crop</button>
        <button onClick={onReject}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold border border-red-200 text-red-600 hover:bg-red-50 transition-all">
          <X size={13} />
          Reject Photo
        </button>
      </div>
    </div>
  )
}

// ─── Right panel: Error Retry ─────────────────────────────────────────────────

function ErrorRetryPanel({
  orderId,
  student,
  photoUnavailable,
  onResolved,
  onReject,
}: {
  orderId: number
  student: ReviewStudent
  photoUnavailable: boolean
  onResolved: () => void
  onReject: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [availableSubjects, setAvailableSubjects] = useState<Array<{ id: number; full_name: string; student_id: string }>>([])
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!student.processing_attempt_id) return
    api.get(`/orders/${orderId}/students/`).then(response => setAvailableSubjects(response.data.filter((subject: { id: number }) => subject.id > 0))).catch(() => {})
  }, [orderId, student.processing_attempt_id])
  const stageLabels: Record<string, string> = {
    reading_photo: 'Reading the photo',
    reading_qr: 'Reading the QR code',
    matching_subject: 'Matching the subject',
    detecting_face: 'Detecting the face',
    checking_layout: 'Checking the ID layout',
    rendering_id: 'Rendering the ID card',
  }
  const fileName = student.original_photo_url?.split('/').pop()?.split('?')[0] || student.student_id || `Photo ${student.id}`
  const happened = student.source_photo_corrupt
    ? 'File could not be opened'
    : photoUnavailable
      ? 'Photo preview could not be loaded'
      : student.fail_reason === 'error'
        ? 'Processing failed'
        : student.fail_reason.replaceAll('_', ' ') || 'Processing failed'
  const time = student.processing_time ? new Date(student.processing_time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time unavailable'

  const handleRetry = async () => {
    if (student.processing_attempt_id && !selectedSubjectId) {
      setError('Choose an existing subject before retrying this unassigned photo.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      if (student.processing_attempt_id && selectedSubjectId) {
        const formData = new FormData()
        formData.append('student_id', String(selectedSubjectId))
        formData.append('processing_attempt_id', String(student.processing_attempt_id))
        await api.post(`/orders/${orderId}/students/manual-link/`, formData)
        await api.post(`/students/${selectedSubjectId}/process-linked/`)
      } else {
        await api.post(`/students/${student.id}/reprocess/`)
      }
      onResolved()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Retry failed')
    } finally {
      setLoading(false)
    }
  }

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (student.processing_attempt_id && !selectedSubjectId) {
      setError('Choose an existing subject before replacing this unassigned photo.')
      e.target.value = ''
      return
    }
    setLoading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('student_id', String(selectedSubjectId ?? student.id))
      formData.append('photo', file)
      if (student.processing_attempt_id) formData.append('processing_attempt_id', String(student.processing_attempt_id))
      await api.post(`/orders/${orderId}/students/manual-link/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      await api.post(`/students/${selectedSubjectId ?? student.id}/process-linked/`)
      onResolved()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Replace failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex w-[300px] shrink-0 flex-col overflow-hidden border-l border-purple-100 bg-white">
      <div className="border-b border-purple-100 px-3 py-3">
        <div className="mb-1 flex items-center gap-2"><Bug size={13} className="text-rose-500" /><span className="text-[10px] font-bold text-slate-900">Processing error</span></div>
        <p className="text-[8px] text-slate-500">{student.source_photo_corrupt ? `${fileName} could not be opened.` : 'Something went wrong while processing this photo.'}</p>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {student.processing_attempt_id && <label className="block text-[8px] font-semibold text-slate-600">Assign to existing subject
          <select value={selectedSubjectId ?? ''} onChange={event => setSelectedSubjectId(event.target.value ? Number(event.target.value) : null)} className="mt-1 w-full rounded-md border border-purple-100 bg-white px-2 py-2 text-[9px] font-normal outline-none focus:border-purple-400">
            <option value="">Choose a subject</option>
            {availableSubjects.map(subject => <option key={subject.id} value={subject.id}>{subject.full_name} · {subject.student_id}</option>)}
          </select>
        </label>}
        <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[8px]">
          <div className="mb-2 font-bold text-slate-700">Error details</div>
          <div className="grid grid-cols-[70px_1fr] gap-y-1.5"><span className="text-slate-400">Stage</span><span className="font-semibold text-slate-700">{stageLabels[student.processing_stage ?? ''] ?? 'Processing photo'}</span><span className="text-slate-400">What happened</span><span className="font-semibold text-slate-700">{happened}</span><span className="text-slate-400">Tries</span><span className="font-semibold text-slate-700">{student.processing_tries ?? 1} of 3</span><span className="text-slate-400">Time</span><span className="font-semibold text-slate-700">{time}</span></div>
        </div>
        <div className="rounded-lg border border-purple-100 bg-purple-50 p-2.5 text-[8px] text-purple-800"><span className="font-bold">Recommended:</span> {photoUnavailable ? 'The photo could not be displayed. Replace it if it is damaged; retry if this may be a temporary network issue.' : 'Retry processing. Replace the photo if the same error happens again.'}</div>
        {error && <p className="text-[9px] text-red-600">{error}</p>}
      </div>

      <div className="space-y-1.5 border-t border-purple-100 px-3 py-3">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleReplace} />
        <button onClick={() => fileRef.current?.click()} disabled={loading || (!!student.processing_attempt_id && !selectedSubjectId)} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-purple-600 py-2 text-[9px] font-semibold text-white hover:bg-purple-700 disabled:opacity-50"><Upload size={11} />Replace Photo</button>
        <button onClick={handleRetry} disabled={loading || (!!student.processing_attempt_id && !selectedSubjectId)} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-purple-200 py-2 text-[9px] font-semibold text-purple-700 hover:bg-purple-50 disabled:opacity-50">{loading ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}Retry Processing</button>
        {!student.processing_attempt_id && <div className="pt-1"><p className="mb-1 text-[7px] font-bold uppercase tracking-wide text-red-500">Can’t be fixed?</p><button onClick={onReject} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 py-1.5 text-[8px] font-semibold text-red-600 hover:bg-red-50"><X size={10} />Reject and Remove</button></div>}
      </div>
    </div>
  )
}

// ─── Filmstrip ────────────────────────────────────────────────────────────────

function Filmstrip({
  students,
  resolvedIds,
  rejectedIds,
  currentIdx,
  onSelect,
}: {
  students: ReviewStudent[]
  resolvedIds: Set<number>
  rejectedIds: Set<number>
  currentIdx: number
  onSelect: (i: number) => void
}) {
  return (
    <div className="flex h-[64px] shrink-0 items-center gap-1.5 overflow-x-auto border-t border-purple-100 bg-white px-3">
      {students.map((s, i) => {
        const issue = issueType(s)
        const done = resolvedIds.has(s.id)
        const rejected = rejectedIds.has(s.id)
        return (
          <button
            key={s.id}
            onClick={() => onSelect(i)}
            title={`${s.full_name} — ${ISSUE_LABELS[issue]}`}
            className={cn(
              'relative w-11 h-[52px] rounded overflow-hidden shrink-0 border-2 transition-all duration-150',
              i === currentIdx
                ? 'border-purple-500 shadow-md shadow-purple-100'
                : 'border-transparent opacity-70 hover:opacity-100',
            )}
          >
            {s.original_photo_url ? (
              <img src={s.original_photo_url} alt={s.full_name} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full"
                style={{ background: `linear-gradient(160deg, hsl(${HUES[i % HUES.length]},35%,32%), hsl(${HUES[i % HUES.length]},45%,22%))` }} />
            )}
            {/* Issue colour strip */}
            <div className="absolute bottom-0 left-0 right-0 h-1" style={{ backgroundColor: ISSUE_STRIP[issue] }} />
            {/* Status dot */}
            <div className={cn(
              'absolute top-1 right-1 w-2 h-2 rounded-full border border-black/30',
              done ? 'bg-emerald-400' : rejected ? 'bg-red-400' : 'bg-gray-300',
            )} />
            <div className="absolute top-0.5 left-1 text-[7px] text-white/50 font-mono">{i + 1}</div>
          </button>
        )
      })}
    </div>
  )
}

// ─── Review Interface (per-order) ────────────────────────────────────────────

type FilterKey = 'all' | IssueType

const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: 'all',          label: 'All'         },
  { key: 'no_qr',        label: 'No QR'       },
  { key: 'qr_not_found', label: 'QR Not in List'},
  { key: 'no_face',      label: 'No Face'     },
  { key: 'error',        label: 'Error'       },
]

function ReviewInterface({
  order,
  onBack,
}: {
  order: any
  onBack: () => void
}) {
  const { students, loading } = useStudentsForOrder(order.id)

  const [filter, setFilter]       = useState<FilterKey>('all')
  const [currentIdx, setCurrentIdx] = useState(0)
  const [resolvedIds, setResolvedIds] = useState<Set<number>>(new Set())
  const [rejectedIds,  setRejectedIds]  = useState<Set<number>>(new Set())
  const rejectInFlight = useRef(false)
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [crop, setCrop] = useState<CropBox>({ x: 20, y: 8, w: 60, h: 72 })
  const [photoUnavailable, setPhotoUnavailable] = useState(false)

  const reviewStudents = useMemo(
    () => students.filter(s =>
      s.photo_status === 'MANUAL_REVIEW' && s.fail_reason !== 'no_layout'
    ),
    [students],
  )

  const filtered = useMemo(() => {
    if (filter === 'all') return reviewStudents
    return reviewStudents.filter(s => issueType(s) === filter)
  }, [reviewStudents, filter])

  const tabCounts = useMemo(() => {
    const c: Partial<Record<IssueType, number>> = {}
    reviewStudents.forEach(s => {
      const t = issueType(s)
      c[t] = (c[t] ?? 0) + 1
    })
    return c
  }, [reviewStudents])

  const unresolved = filtered.filter(s => !resolvedIds.has(s.id) && !rejectedIds.has(s.id))
  const current = filtered[currentIdx] ?? filtered[0]

  useEffect(() => { setPhotoUnavailable(false) }, [current?.id])

  const handleResolved = () => {
    if (!current) return
    setResolvedIds(prev => new Set([...prev, current.id]))
    setCrop({ x: 20, y: 8, w: 60, h: 72 })
    if (currentIdx < filtered.length - 1) setCurrentIdx(i => i + 1)
  }

  const handleReject = async () => {
    if (!current || rejectInFlight.current) return
    rejectInFlight.current = true
    setRejectError(null)
    try {
      await api.post(`/students/${current.id}/reject-photo/`)
      setRejectedIds(prev => new Set([...prev, current.id]))
      setCrop({ x: 20, y: 8, w: 60, h: 72 })
      if (currentIdx < filtered.length - 1) setCurrentIdx(i => i + 1)
    } catch (error: any) {
      setRejectError(error.response?.data?.error || 'Failed to reject the photo.')
    } finally {
      rejectInFlight.current = false
    }
  }

  const resolvedCount = resolvedIds.size + rejectedIds.size

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#f5f3ff]">
        <Loader2 size={24} className="text-purple-500 animate-spin" />
      </div>
    )
  }

  if (!loading && unresolved.length === 0 && !loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-[#f5f3ff] text-slate-900">
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
          <Check size={28} className="text-emerald-600" />
        </div>
        <div className="text-lg font-semibold">
          {rejectedIds.size > 0
            ? 'Review queue checked'
            : filter === 'all' ? 'All items resolved' : `All ${ISSUE_LABELS[filter as IssueType]} items resolved`}
        </div>
        {rejectedIds.size > 0 && (
          <p className="text-sm text-slate-500">Rejected photos still need replacements before the batch can be approved.</p>
        )}
        <div className="flex gap-2">
          {filter !== 'all' && (
            <button onClick={() => { setFilter('all'); setCurrentIdx(0) }}
              className="px-4 py-2 rounded-xl border border-purple-200 bg-white text-purple-700 hover:bg-purple-50 text-sm font-medium transition-colors">
              View all issues
            </button>
          )}
          <button onClick={onBack}
            className="px-4 py-2 rounded-xl border border-purple-200 bg-white text-purple-700 hover:bg-purple-50 text-sm font-medium transition-colors">
            Back to orders
          </button>
        </div>
      </div>
    )
  }

  const hue = HUES[currentIdx % HUES.length]
  const issue = issueType(current)
  const fileName = current.original_photo_url?.split('/').pop()?.split('?')[0] || current.student_id || `Photo ${current.id}`
  const issueInstruction = issue === 'no_qr'
    ? 'Find the subject in the photo and link it. Crop and ID are made right after.'
    : issue === 'qr_not_found'
      ? 'The QR was read, but the card is not in this order. Assign the photo to an existing subject.'
      : issue === 'no_face'
        ? 'The subject is in the image. Check the crop, then save.'
        : photoUnavailable || !current.original_photo_url
          ? 'Upload a replacement photo, or retry only for network or timeout errors.'
          : 'The photo loaded. Review the processing details, then retry if the issue was temporary.'

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f7f4ff]">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-purple-100 bg-white px-3 py-2 sm:px-4">
        <button onClick={onBack} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-purple-100 px-2 text-[9px] font-semibold text-slate-600 hover:bg-purple-50"><ChevronLeft size={12} />Orders</button>
        <div className="min-w-32">
          <h1 className="text-[10px] font-bold text-purple-800">#{order.id} · {order.institution__name ?? order.school_name}</h1>
          <p className="text-[8px] text-slate-500">{resolvedCount} of {reviewStudents.length} resolved</p>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1">
          {FILTER_TABS.map(tab => {
            const count = tab.key === 'all' ? reviewStudents.length : tabCounts[tab.key as IssueType] ?? 0
            const selected = filter === tab.key
            const pillStyle = tab.key === 'no_qr' ? 'border-orange-200 bg-orange-50 text-orange-800'
              : tab.key === 'qr_not_found' ? 'border-amber-200 bg-amber-50 text-amber-800'
              : tab.key === 'no_face' ? 'border-pink-200 bg-pink-50 text-pink-800'
                  : tab.key === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
            return <button key={tab.key} onClick={() => { setFilter(tab.key); setCurrentIdx(0) }} className={cn('shrink-0 rounded-full border px-2 py-1 text-[8px] font-semibold', pillStyle, selected && 'ring-2 ring-purple-300')}>{tab.label} <span className="ml-0.5 opacity-70">{count}</span></button>
          })}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button onClick={() => setCurrentIdx(i => Math.max(0, i - 1))} disabled={currentIdx === 0} aria-label="Previous photo" className="grid h-7 w-7 place-items-center rounded-md border border-purple-100 text-purple-700 disabled:opacity-30"><ChevronLeft size={13} /></button>
          <span className="min-w-8 text-center text-[9px] font-semibold text-slate-600">{currentIdx + 1}/{filtered.length}</span>
          <button onClick={() => setCurrentIdx(i => Math.min(filtered.length - 1, i + 1))} disabled={currentIdx === filtered.length - 1} aria-label="Next photo" className="grid h-7 w-7 place-items-center rounded-md border border-purple-100 text-purple-700 disabled:opacity-30"><ChevronRight size={13} /></button>
        </div>
      </header>

      <div className="mx-3 mt-2 flex shrink-0 items-start gap-2 rounded-lg border bg-white px-2.5 py-2 sm:mx-4" style={{ borderColor: issue === 'qr_not_found' ? '#f4c451' : issue === 'no_face' ? '#f0b4d5' : '#eadbff' }}>
        <span className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded', issue === 'qr_not_found' ? 'bg-amber-50 text-amber-600' : issue === 'no_face' ? 'bg-pink-50 text-pink-600' : issue === 'error' ? 'bg-rose-50 text-rose-600' : 'bg-purple-50 text-purple-600')}><AlertTriangle size={11} /></span>
        <div className="min-w-0"><p className="truncate text-[8px] font-bold text-slate-800">{issue === 'no_qr' ? `No QR code found in ${fileName}` : issue === 'qr_not_found' ? `QR read, but not in this order · ${fileName}` : issue === 'no_face' ? `No face found in ${fileName}` : `Processing error on ${fileName}`}</p><p className="text-[8px] text-slate-500">Next step: {issueInstruction}</p></div>
      </div>

      {rejectError && <p role="alert" className="mx-3 mt-2 rounded-md border border-red-200 bg-white px-3 py-2 text-[10px] text-red-700 sm:mx-4">{rejectError}</p>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <PhotoViewer
          key={`photo-${current.id}`}
          student={current}
          hue={hue}
          cropEnabled={issue === 'no_face'}
          crop={crop}
          onCropChange={setCrop}
          onPhotoUnavailable={() => setPhotoUnavailable(true)}
        />

        {issue === 'no_qr' && <QRLinkPanel key={`panel-${current.id}`} orderId={order.id} student={current} onResolved={handleResolved} onReject={handleReject} />}
        {issue === 'qr_not_found' && <QRConflictPanel key={`panel-${current.id}`} orderId={order.id} student={current} onResolved={handleResolved} onReject={handleReject} />}
        {issue === 'no_face' && <CropPanel key={`panel-${current.id}`} orderId={order.id} student={current} crop={crop} onCropChange={setCrop} onResolved={handleResolved} onReject={handleReject} />}
        {issue === 'error' && <ErrorRetryPanel key={`panel-${current.id}`} orderId={order.id} student={current} photoUnavailable={current.source_photo_corrupt || photoUnavailable || !current.original_photo_url} onResolved={handleResolved} onReject={handleReject} />}
      </div>

      <Filmstrip students={filtered} resolvedIds={resolvedIds} rejectedIds={rejectedIds} currentIdx={currentIdx} onSelect={setCurrentIdx} />
    </div>
  )
}

// ─── View 1 — Order Queue ─────────────────────────────────────────────────────

type ReviewOrderCounts = { order_id: number; total: number; by_reason: Record<IssueType, number> }
type ManualReviewSummary = {
  total: number
  by_reason: Record<IssueType, number>
  orders: ReviewOrderCounts[]
}

const emptyReviewSummary: ManualReviewSummary = {
  total: 0,
  by_reason: { no_qr: 0, qr_not_found: 0, no_face: 0, error: 0 },
  orders: [],
}

const ISSUE_PILL_STYLES: Record<IssueType, string> = {
  no_qr: 'bg-orange-50 text-orange-800',
  qr_not_found: 'bg-amber-50 text-amber-800',
  no_face: 'bg-pink-50 text-pink-700',
  error: 'bg-rose-50 text-rose-700',
}

const ISSUE_CARD_STYLES: Record<IssueType, { border: string; label: string }> = {
  no_qr: { border: 'border-orange-200', label: 'text-orange-800' },
  qr_not_found: { border: 'border-amber-200', label: 'text-amber-800' },
  no_face: { border: 'border-pink-200', label: 'text-pink-800' },
  error: { border: 'border-rose-200', label: 'text-rose-800' },
}

function OrderQueue({ onSelect }: { onSelect: (order: any) => void }) {
  const { orders } = useOrders()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<ViewMode>('list')
  const [summary, setSummary] = useState<ManualReviewSummary>(emptyReviewSummary)
  const [loadingSummary, setLoadingSummary] = useState(true)
  const [summaryError, setSummaryError] = useState<string | null>(null)

  useEffect(() => {
    api.get<ManualReviewSummary>('/orders/manual-review-summary/')
      .then(response => setSummary(response.data))
      .catch(error => setSummaryError(error.response?.data?.error || 'Could not load manual review counts.'))
      .finally(() => setLoadingSummary(false))
  }, [])

  const countsByOrder = useMemo(() => new Map(summary.orders.map(item => [item.order_id, item])), [summary.orders])
  const reviewOrders = useMemo(() => orders.filter(order => (countsByOrder.get(order.id)?.total ?? 0) > 0), [orders, countsByOrder])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return reviewOrders
    return reviewOrders.filter(order =>
      String(order.id).includes(q) ||
      String(order.institution__name ?? order.school_name ?? '').toLowerCase().includes(q) ||
      String(order.batch_name ?? '').toLowerCase().includes(q),
    )
  }, [reviewOrders, query])

  const getDeadline = (deadline?: string | null) => deadline
    ? new Date(`${deadline}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : '—'
  const isDueSoon = (deadline?: string | null) => {
    if (!deadline) return false
    const due = new Date(`${deadline}T00:00:00`).getTime()
    const remaining = due - new Date().setHours(0, 0, 0, 0)
    return remaining >= 0 && remaining <= 24 * 60 * 60 * 1000
  }
  const clientName = (order: any) => order.institution__name ?? order.school_name ?? 'Client'
  const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  const reasonPills = (counts: ReviewOrderCounts['by_reason'], compact = false) => (Object.keys(ISSUE_LABELS) as IssueType[])
    .filter(reason => counts[reason] > 0)
    .map(reason => <span key={reason} className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2 py-1 font-semibold', compact ? 'text-[7px]' : 'text-[8px]', ISSUE_PILL_STYLES[reason])}>{counts[reason]} {ISSUE_LABELS[reason]}</span>)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#f7f4ff]">
      <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5">
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h1 className="text-[15px] font-bold text-slate-900">Manual Review</h1>
            <span className="rounded-full bg-purple-100 px-2 py-1 text-[8px] font-semibold text-purple-700">{summary.total.toLocaleString()} photos need review</span>
          </div>

          <section aria-label="Review issue totals" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([
              ['no_qr', QrCode],
              ['qr_not_found', Search],
              ['no_face', ScanFace],
              ['error', Bug],
            ] as const).map(([reason, Icon]) => {
              const accent = ISSUE_CARD_STYLES[reason]
              return <article key={reason} className={cn('rounded-lg border bg-white p-2.5 shadow-sm', accent.border)}>
              <div className={cn('flex items-center gap-1.5 text-[8px] font-bold uppercase tracking-wide', accent.label)}><Icon size={10} />{ISSUE_LABELS[reason]}</div>
              <p className="mt-1 text-lg font-bold leading-none text-slate-900">{summary.by_reason[reason].toLocaleString()}</p>
              <p className="mt-1 text-[8px] text-slate-500">photos</p>
            </article>
            })}
          </section>

          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold text-slate-800">Orders with photos to review <span className="text-slate-400">({reviewOrders.length})</span></h2>
            <div className="flex items-center gap-1.5">
              <label className="relative">
                <Search size={11} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order ID or client" className="w-44 rounded-md border border-purple-100 bg-white py-1.5 pl-7 pr-2 text-[9px] outline-none placeholder:text-slate-400 focus:border-purple-300 sm:w-56" />
              </label>
              <ViewModeToggle value={view} onChange={setView} variant="purple" />
            </div>
          </div>

          {summaryError ? <div role="alert" className="rounded-lg border border-red-200 bg-white px-4 py-8 text-center text-xs text-red-600">{summaryError}</div>
            : loadingSummary ? <div className="grid min-h-48 place-items-center rounded-lg border border-purple-100 bg-white"><Loader2 className="animate-spin text-purple-500" size={20} /></div>
              : orders.length === 0 ? <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-lg border border-purple-100 bg-white px-5 text-center">
                <Users size={24} className="text-purple-300" />
                <h3 className="text-sm font-semibold text-slate-700">No orders available</h3>
                <p className="text-[10px] text-slate-500">Orders assigned to you will appear here when photos need review.</p>
              </div>
                : reviewOrders.length === 0 ? <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-lg border border-purple-100 bg-white px-5 text-center">
                  <Check size={24} className="text-emerald-500" />
                  <h3 className="text-sm font-semibold text-slate-700">No photos need review</h3>
                  <p className="text-[10px] text-slate-500">Photos flagged by processing will appear here.</p>
                </div>
                  : filtered.length === 0 ? <div className="grid min-h-40 place-items-center rounded-lg border border-purple-100 bg-white text-xs text-slate-400">No orders match “{query}”.</div>
                    : view === 'list' ? <div className="overflow-x-auto rounded-lg border border-purple-100 bg-white shadow-sm">
                      <table className="w-full min-w-[720px] text-left">
                        <thead className="bg-[#eee8fa] text-[8px] font-bold uppercase tracking-wide text-purple-800"><tr>
                          {['Order', 'Client / Batch', 'Needs review', 'Deadline', 'Action'].map(label => <th key={label} className="px-3 py-2.5">{label}</th>)}
                        </tr></thead>
                        <tbody className="divide-y divide-purple-50">{filtered.map(order => {
                          const counts = countsByOrder.get(order.id)!
                          const name = clientName(order)
                          const dueSoon = isDueSoon(order.deadline)
                          return <tr key={order.id} className="hover:bg-purple-50/30">
                            <td className="whitespace-nowrap px-3 py-2.5 text-[9px] font-semibold text-purple-700">#{order.id}</td>
                            <td className="px-3 py-2.5"><div className="flex items-center gap-2"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-purple-100 text-[8px] font-bold text-purple-700">{initials(name)}</span><div className="min-w-0"><p className="truncate text-[9px] font-semibold text-slate-800">{name}</p><p className="truncate text-[8px] text-slate-500">{order.batch_name}</p></div></div></td>
                            <td className="px-3 py-2.5"><div className="mb-1 text-[9px] font-semibold text-slate-800">{counts.total} photos</div><div className="flex flex-wrap gap-1">{reasonPills(counts.by_reason, true)}</div></td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[8px] text-slate-600">{getDeadline(order.deadline)}{dueSoon && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[7px] font-bold text-amber-800">DUE SOON</span>}</td>
                            <td className="px-3 py-2.5"><button onClick={() => onSelect(order)} className="inline-flex items-center gap-1 rounded-md bg-purple-600 px-2.5 py-1.5 text-[8px] font-semibold text-white hover:bg-purple-700">Start Review <ChevronRight size={10} /></button></td>
                          </tr>
                        })}</tbody>
                      </table>
                    </div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {filtered.map(order => {
                        const counts = countsByOrder.get(order.id)!
                        const name = clientName(order)
                        const dueSoon = isDueSoon(order.deadline)
                        return <article key={order.id} className="rounded-lg border border-purple-200 bg-white p-3 shadow-sm">
                          <div className="mb-2 flex items-center justify-between"><span className="text-[8px] font-semibold text-purple-700">#{order.id}</span><div className="text-right text-[8px] text-slate-500">{getDeadline(order.deadline)}{dueSoon && <p className="mt-0.5 rounded bg-amber-100 px-1 py-0.5 text-[7px] font-bold text-amber-800">DUE SOON</p>}</div></div>
                          <div className="flex items-center gap-2"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-purple-100 text-[8px] font-bold text-purple-700">{initials(name)}</span><div className="min-w-0"><h3 className="truncate text-[10px] font-semibold text-slate-800">{name}</h3><p className="truncate text-[8px] text-slate-500">{order.batch_name} · {order.student_count.toLocaleString()} subjects</p></div></div>
                          <div className="mt-3 border-t border-purple-50 pt-2"><p className="mb-1 text-[9px] font-semibold text-slate-800">{counts.total} photos need review</p><div className="flex flex-wrap gap-1">{reasonPills(counts.by_reason, true)}</div></div>
                          <div className="mt-3 flex justify-end"><button onClick={() => onSelect(order)} className="inline-flex items-center gap-1 rounded-md bg-purple-600 px-2.5 py-1.5 text-[8px] font-semibold text-white hover:bg-purple-700">Start Review <ChevronRight size={10} /></button></div>
                        </article>
                      })}
                    </div>}
        </div>
      </main>
    </div>
  )
}

// ─── Main export ──────────────────────────────────────────────────────────────

export default function ManualReviewPage() {
  const { selectedOrder, setSelectedOrder } = useOrderSelection()

  if (selectedOrder) {
    return (
      <div className="h-[calc(100vh-60px)] flex flex-col">
        <ReviewInterface
          order={selectedOrder}
          onBack={() => setSelectedOrder(null)}
        />
      </div>
    )
  }

  return (
    <div className="h-[calc(100vh-60px)] overflow-hidden">
      <OrderQueue onSelect={setSelectedOrder} />
    </div>
  )
}
