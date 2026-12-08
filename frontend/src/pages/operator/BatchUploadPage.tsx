import ViewModeToggle, { type ViewMode } from '../../components/shared/ViewModeToggle'
import OperatorClientIdentity from '../../components/operator/OperatorClientIdentity'
import { useOrderSelection } from '../../hooks/useOrderSelection'
/**
 * BatchUploadPage — 3-step batch upload wizard.
 * Visual design: QUEUEBITS_UI/BatchUploadView.tsx
 * Data: real API via OrderContext + axios
 */

import { useEffect, useState, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useOrders } from '../../context/OrderContext'
import api from '../../utils/api'
import {
  CheckCircle2, ChevronRight, ChevronLeft, Users, Calendar,
  Upload, Copy, X, Info, Loader2, Search, ZoomIn, ZoomOut, Trash2,
} from 'lucide-react'
import { cn } from '../../lib/utils'

// ── Types ─────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3

interface UploadedFile {
  id: string
  name: string
  size: string
  status: 'ok' | 'duplicate' | 'error' | 'too_large'
  /** True only when this upload created a new persistent order photo record. */
  counted?: boolean
  photoId?: number
  previewUrl?: string
  photoLinked?: boolean
  reason?: string
  /** hue for the placeholder thumbnail gradient */
  hue: number
}

function releaseLocalPreview(file: UploadedFile) {
  if (file.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(file.previewUrl)
}

// ── Step Indicator ────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Select Order'  },
  { id: 2, label: 'Upload Photos' },
  { id: 3, label: 'Confirm'       },
]

function StepIndicator({ current }: { current: Step }) {
  return (
    <div className="flex items-center">
      {STEPS.map((s, i) => {
        const done   = s.id < current
        const active = s.id === current
        return (
          <div key={s.id} className="flex items-center">
            <div className="flex items-center gap-2">
              <div className={cn(
                'w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold transition-all',
                done   && 'bg-purple-600 text-white',
                active && 'bg-purple-600 text-white ring-4 ring-purple-100',
                !done && !active && 'bg-purple-50 text-purple-400',
              )}>
                {done ? <CheckCircle2 size={14} /> : s.id}
              </div>
              <span className={cn(
                'text-[12px] font-medium whitespace-nowrap',
                active && 'text-purple-700',
                done   && 'text-gray-500',
                !done && !active && 'text-gray-400',
              )}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={cn('w-8 h-px mx-3', done ? 'bg-purple-400' : 'bg-gray-200')} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── Photo thumbnail ───────────────────────────────────────────────────────────

function PhotoThumb({ file, onOpen }: { file: UploadedFile; onOpen: (file: UploadedFile) => void }) {
  const statusLabel = file.status === 'ok' ? 'Uploaded'
    : file.status === 'duplicate' ? 'Duplicate'
      : file.status === 'too_large' ? 'Too large' : 'Upload failed'
  return (
    <button
      type="button"
      onClick={() => onOpen(file)}
      aria-label={`View ${file.name}, ${statusLabel}`}
      className={cn('group relative block w-full overflow-hidden rounded-lg border bg-white text-left transition-shadow hover:shadow-md focus:outline-none focus:ring-2 focus:ring-purple-400', file.status === 'ok' ? 'border-purple-100' : file.status === 'duplicate' ? 'border-amber-200' : 'border-red-200')}
    >
      <div className="relative aspect-[4/5] w-full bg-purple-100">
        {file.previewUrl ? <img src={file.previewUrl} alt={file.name} className="h-full w-full object-contain" /> : (
          <div className="flex h-full items-end justify-center pb-1 opacity-40" style={{ background: `linear-gradient(135deg, hsl(${file.hue},40%,80%), hsl(${file.hue},50%,65%))` }}>
            <svg viewBox="0 0 40 50" width="55%" fill="white" aria-hidden="true"><circle cx="20" cy="14" r="10" /><ellipse cx="20" cy="42" rx="16" ry="14" /></svg>
          </div>
        )}
        <span className={cn('absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full shadow', file.status === 'ok' ? 'bg-emerald-500' : file.status === 'duplicate' ? 'bg-amber-400' : 'bg-red-500')}>
          {file.status === 'ok' ? <CheckCircle2 size={11} className="text-white" /> : file.status === 'duplicate' ? <Copy size={9} className="text-white" /> : <X size={10} className="text-white" strokeWidth={3} />}
        </span>
      </div>
      <div className="border-t border-purple-50 p-2">
        <div className="flex items-center justify-between gap-1">
          <p className="truncate text-[9px] font-medium leading-none text-slate-700">{file.name}</p>
          <span className="shrink-0 text-[8px] text-slate-400">{file.size}</span>
        </div>
        <p className={cn('mt-1 text-[8px] font-semibold',
          file.status === 'ok' && 'text-emerald-600',
          file.status === 'error' && 'text-red-600',
          file.status === 'too_large' && 'text-red-600',
          file.status === 'duplicate' && 'text-amber-600',
        )}>
          {statusLabel}{file.reason ? ` · ${file.reason}` : ''}
        </p>
      </div>
    </button>
  )
}

// ── Step 1 — Order Selection ──────────────────────────────────────────────────

function Step1({
  orders,
  uploadCounts,
  onNext,
  onSetupLayout,
}: {
  orders: any[]
  uploadCounts: Record<number, number>
  onNext: (order: any) => void
  onSetupLayout: (order: any) => void
}) {
  const [view, setView] = useState<ViewMode>('list')
  const [query, setQuery] = useState('')
  const filtered = orders.filter((order) => {
    const term = query.trim().toLowerCase()
    return !term || String(order.id).includes(term) ||
      (order.institution__name ?? order.school_name ?? '').toLowerCase().includes(term) ||
      (order.batch_name ?? '').toLowerCase().includes(term)
  })
  const uploadCount = (order: any) => Math.min(
    order.student_count ?? 0,
    (order.uploaded_count ?? 0) + (uploadCounts[order.id] ?? 0),
  )
  const progress = (order: any) => order.student_count > 0
    ? Math.round(uploadCount(order) * 100 / order.student_count)
    : 0

  return (
    <div className="mx-auto h-full w-full max-w-6xl overflow-y-auto rounded-xl bg-[#f7f4ff] px-3 py-4 sm:px-5 sm:py-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-bold text-slate-900">Select an Order</h2>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search orders..." className="w-full rounded-md border border-purple-100 bg-white py-1.5 pl-7 pr-2 text-[10px] outline-none placeholder:text-slate-400 focus:border-purple-300" />
          </label>
          <ViewModeToggle value={view} onChange={setView} variant="purple" />
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-purple-100 bg-white py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-100 bg-purple-50">
            <Upload size={20} className="text-purple-300" />
          </div>
          <p className="text-sm font-semibold text-gray-500">{query ? 'No matching orders' : 'No orders ready for upload'}</p>
          {!query && <p className="text-xs text-gray-400">Orders in PENDING, FAILED, or PROOFING status will appear here.</p>}
        </div>
      )}

      {filtered.length > 0 && view === 'list' ? (
        <div className="overflow-x-auto rounded-lg border border-purple-100 bg-white shadow-sm">
          <table className="w-full min-w-[760px] text-left text-[10px]">
            <thead className="bg-[#eee8fa] text-[9px] uppercase tracking-wide text-purple-800">
              <tr>{['Order', 'Client', 'Subjects', 'Layout', 'Photos Uploaded', 'Actions'].map((label) => <th key={label} className="px-3 py-2.5 font-semibold">{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-purple-50">
              {filtered.map((order) => {
                const total = order.student_count ?? 0
                const count = uploadCount(order)
                const hasLayout = Boolean(order.has_layout)
                return <tr key={order.id} className="hover:bg-purple-50/30">
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-purple-700">#{order.id}</td>
                  <td className="min-w-48 px-3 py-2.5">
                    <OperatorClientIdentity name={order.institution__name ?? order.school_name ?? 'Unnamed client'} logoUrl={order.institution__logo_url} />
                    <p className="ml-10 mt-0.5 text-[9px] text-slate-500">{order.batch_name}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{total.toLocaleString()} subjects</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span className={cn('rounded-full px-2 py-1 text-[9px] font-semibold', hasLayout ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
                      {hasLayout ? '✓ Layout published' : '• No layout yet'}
                    </span>
                  </td>
                  <td className="min-w-36 px-3 py-2.5">
                    {hasLayout ? <>
                      <div className="mb-1 flex items-center justify-between text-[9px] text-slate-500"><span className="font-semibold text-purple-700">{progress(order)}%</span><span>{count.toLocaleString()} of {total.toLocaleString()}</span></div>
                      <div className="h-1 overflow-hidden rounded-full bg-purple-100"><div className="h-full rounded-full bg-purple-500" style={{ width: `${progress(order)}%` }} /></div>
                    </> : <span className="text-[9px] text-slate-400">Publish a layout first</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {hasLayout ? <button onClick={() => onNext(order)} className={cn('rounded-md px-3 py-1.5 text-[9px] font-semibold transition-colors', count > 0 ? 'bg-purple-100 text-purple-800 hover:bg-purple-200' : 'bg-purple-600 text-white hover:bg-purple-700')}>
                      {count > 0 ? 'Continue Upload ›' : 'Select'}
                    </button> : <button onClick={() => onSetupLayout(order)} className="rounded-md border border-purple-200 bg-white px-3 py-1.5 text-[9px] font-semibold text-slate-700 hover:bg-purple-50">Set Up Layout ›</button>}
                  </td>
                </tr>
              })}
            </tbody>
          </table>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((order) => {
            const total = order.student_count ?? 0
            const count = uploadCount(order)
            const hasLayout = Boolean(order.has_layout)
            return <article key={order.id} className={cn('overflow-hidden rounded-xl border bg-white shadow-sm', hasLayout ? 'border-purple-100' : 'border-slate-200')}>
              <div className={cn('flex items-center justify-between px-3 py-2', hasLayout ? 'bg-purple-100' : 'bg-slate-100')}>
                <span className="text-[9px] font-semibold text-purple-800">#{order.id}</span>
                <span className={cn('rounded-full px-2 py-0.5 text-[8px] font-semibold', hasLayout ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700')}>{hasLayout ? '✓ Layout published' : 'No layout yet'}</span>
              </div>
              <div className="p-3">
                <OperatorClientIdentity name={order.institution__name ?? order.school_name ?? 'Unnamed client'} logoUrl={order.institution__logo_url} />
                <div className="mt-2 space-y-1 text-[9px] text-slate-500">
                  <p className="flex items-center gap-1"><Users size={10} /> {total.toLocaleString()} subjects</p>
                  <p className="flex items-center gap-1"><Calendar size={10} /> {order.batch_name}</p>
                  {hasLayout ? <p>{count.toLocaleString()} of {total.toLocaleString()} photos uploaded</p> : <p>Publish a layout before uploading photos.</p>}
                </div>
                {hasLayout && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-purple-100"><div className="h-full bg-purple-500" style={{ width: `${progress(order)}%` }} /></div>}
                {hasLayout ? <button onClick={() => onNext(order)} className={cn('mt-3 w-full rounded-md py-1.5 text-[9px] font-semibold', count > 0 ? 'bg-purple-100 text-purple-800 hover:bg-purple-200' : 'bg-white text-purple-700 ring-1 ring-purple-200 hover:bg-purple-50')}>
                  {count > 0 ? 'Continue Upload ›' : 'Select'}
                </button> : <button onClick={() => onSetupLayout(order)} className="mt-3 w-full rounded-md border border-slate-200 bg-white py-1.5 text-[9px] font-semibold text-slate-700 hover:border-purple-200 hover:bg-purple-50">Set Up Layout ›</button>}
              </div>
            </article>
          })}
        </div>
      ) : null}

      {filtered.length > 0 && <div className="mt-3 rounded-lg border border-purple-100 bg-white px-3 py-2 text-[9px] text-slate-500">Showing {filtered.length} of {orders.length} orders</div>}
    </div>
  )
}

// ── Step 2 — Upload Photos ────────────────────────────────────────────────────

function Step2({
  order,
  files,
  uploadedCount,
  onFilesAdd,
  onFileRemove,
  onFileReplace,
}: {
  order: any
  files: UploadedFile[]
  uploadedCount: number
  onFilesAdd: (f: UploadedFile[]) => void
  onFileRemove: (file: UploadedFile) => Promise<void>
  onFileReplace: (previous: UploadedFile, replacement: UploadedFile) => void
}) {
  const MAX_FILE_SIZE = 5 * 1024 * 1024
  const MAX_FILES_PER_UPLOAD = 500
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging,  setDragging]  = useState(false)
  const [view, setView] = useState<ViewMode>('grid')
  const [photoFilter, setPhotoFilter] = useState<'all' | 'attention' | 'uploaded'>('all')
  const [uploading, setUploading] = useState(false)
  const [limitNotice, setLimitNotice] = useState<string | null>(null)
  const [selectedPhoto, setSelectedPhoto] = useState<UploadedFile | null>(null)
  const [zoom, setZoom] = useState(100)
  const [photoActionError, setPhotoActionError] = useState<string | null>(null)
  const [photoActionBusy, setPhotoActionBusy] = useState(false)
  const replacementInputRef = useRef<HTMLInputElement>(null)

  const uploaded = uploadedCount
  const uploadedInCurrentView = files.filter(file => file.status === 'ok').length
  const dups     = files.filter(f => f.status === 'duplicate').length
  const errors   = files.filter(f => f.status === 'error' || f.status === 'too_large').length
  const tooLarge = files.filter(f => f.status === 'too_large').length
  const needsAttention = dups + errors
  const total    = order.student_count as number
  const pct      = total > 0 ? Math.round((uploaded / total) * 100) : 0
  const remaining = total > 0 ? Math.max(total - uploaded, 0) : Number.POSITIVE_INFINITY
  const maxReached = total > 0 && remaining === 0
  const filteredFiles = files.filter((file) =>
    photoFilter === 'all' ||
    (photoFilter === 'attention' && file.status !== 'ok') ||
    (photoFilter === 'uploaded' && file.status === 'ok'),
  )

  const processFiles = async (rawFiles: FileList | null) => {
    if (!rawFiles || rawFiles.length === 0) return
    if (uploading) return
    if (maxReached) {
      setLimitNotice(`This order already has all ${total.toLocaleString()} required photos.`)
      return
    }
    const selectedFiles = Array.from(rawFiles)
    const batchLimit = Math.min(remaining, MAX_FILES_PER_UPLOAD)
    const filesToUpload = selectedFiles.slice(0, batchLimit)
    const notices: string[] = []
    if (selectedFiles.length > MAX_FILES_PER_UPLOAD) notices.push(`Only ${MAX_FILES_PER_UPLOAD} photos can be added per upload.`)
    if (selectedFiles.length > batchLimit && batchLimit < remaining) notices.push('Upload the remaining selected files in another batch.')
    if (selectedFiles.length > remaining) notices.push(`Only ${remaining} more photo${remaining === 1 ? '' : 's'} fit this order's ${total.toLocaleString()} subject limit.`)
    setLimitNotice(notices.join(' '))
    setUploading(true)

    const newEntries: UploadedFile[] = []
    // Cycle through hues for thumbnail colours
    const hues = [210, 160, 280, 45, 25, 190, 330, 0, 120, 60]

    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i]
      const fileSize = `${(file.size / 1024 / 1024).toFixed(1)} MB`
      if (file.size > MAX_FILE_SIZE) {
        newEntries.push({
          id: `${Date.now()}-${i}-${file.name}`,
          name: file.name,
          size: fileSize,
          status: 'too_large',
          reason: 'Over 5 MB',
          previewUrl: URL.createObjectURL(file),
          hue: hues[i % hues.length],
        })
        continue
      }
      if (!file.type.startsWith('image/')) {
        newEntries.push({
          id: `${Date.now()}-${i}-${file.name}`,
          name: file.name,
          size: fileSize,
          status: 'error',
          reason: 'Not an image',
          previewUrl: URL.createObjectURL(file),
          hue: hues[i % hues.length],
        })
        continue
      }
      const formData = new FormData()
      formData.append('files', file)

      try {
        const { data } = await api.post(`/orders/${order.id}/photos/upload/`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        const uploadedPhoto = data?.uploaded?.find((upload: { file?: string }) => upload.file === file.name)
        if (!uploadedPhoto) {
          throw new Error(data?.failed?.[0]?.error ?? 'The server did not store this photo.')
        }
        newEntries.push({
          id:     `${Date.now()}-${i}-${file.name}`,
          name:   file.name,
          size:   fileSize,
          status: 'ok',
          counted: uploadedPhoto.counted !== false,
          photoId: uploadedPhoto.photo_id,
          previewUrl: uploadedPhoto.url,
          hue:    hues[i % hues.length],
        })
      } catch (err: any) {
        const isDuplicate = err.response?.status === 409
        newEntries.push({
          id:     `${Date.now()}-${i}-${file.name}`,
          name:   file.name,
          size:   fileSize,
          status: isDuplicate ? 'duplicate' : 'error',
          reason: err.response?.data?.error ?? err.message ?? undefined,
          previewUrl: URL.createObjectURL(file),
          hue:    hues[i % hues.length],
        })
      }
    }

    onFilesAdd(newEntries)
    setUploading(false)
  }

  const handleReplaceSelected = async (replacement: File | undefined) => {
    if (!replacement || !selectedPhoto) return
    if (replacement.size > MAX_FILE_SIZE) {
      setPhotoActionError('Replacement photo must be 5 MB or smaller.')
      return
    }
    if (!replacement.type.startsWith('image/')) {
      setPhotoActionError('Choose an image file to replace this photo.')
      return
    }

    setPhotoActionBusy(true)
    setPhotoActionError(null)
    const formData = new FormData()
    formData.append('file', replacement)
    try {
      let uploadedPhoto: any
      if (selectedPhoto.photoId) {
        const { data } = await api.put(`/orders/${order.id}/photos/${selectedPhoto.photoId}/`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        uploadedPhoto = { ...data, counted: selectedPhoto.counted }
      } else {
        formData.delete('file')
        formData.append('files', replacement)
        const { data } = await api.post(`/orders/${order.id}/photos/upload/`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        uploadedPhoto = data?.uploaded?.find((upload: { file?: string }) => upload.file === replacement.name)
        if (!uploadedPhoto) throw new Error(data?.failed?.[0]?.error ?? 'The server did not store this photo.')
      }

      const nextPhoto: UploadedFile = {
        ...selectedPhoto,
        name: replacement.name,
        size: `${(replacement.size / 1024 / 1024).toFixed(1)} MB`,
        status: 'ok',
        reason: undefined,
        counted: uploadedPhoto.counted !== false,
        photoId: uploadedPhoto.photo_id ?? uploadedPhoto.id,
        previewUrl: uploadedPhoto.url,
      }
      onFileReplace(selectedPhoto, nextPhoto)
      setSelectedPhoto(nextPhoto)
    } catch (err: any) {
      setPhotoActionError(err.response?.data?.error ?? err.message ?? 'Could not replace this photo.')
    } finally {
      setPhotoActionBusy(false)
      if (replacementInputRef.current) replacementInputRef.current.value = ''
    }
  }

  const handleRemoveSelected = async () => {
    if (!selectedPhoto) return
    setPhotoActionBusy(true)
    setPhotoActionError(null)
    try {
      await onFileRemove(selectedPhoto)
      setSelectedPhoto(null)
    } catch (err: any) {
      setPhotoActionError(err.response?.data?.error ?? err.message ?? 'Could not remove this photo.')
    } finally {
      setPhotoActionBusy(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    processFiles(e.dataTransfer.files)
  }

  return (
    <div className="flex h-full min-h-0 gap-4 overflow-hidden bg-[#f7f4ff] p-4 sm:p-5">
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden">
        <section className="shrink-0 rounded-lg border border-purple-100 bg-white px-3 py-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-700"><span className="text-purple-700">{uploaded.toLocaleString()}</span> of {total.toLocaleString()} photos uploaded</p>
            <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-semibold">
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">✓ {uploaded} uploaded</span>
              <span className="rounded-full bg-amber-50 px-2 py-1 text-amber-700">△ {dups} duplicate</span>
              {tooLarge > 0 && <span className="rounded-full bg-red-50 px-2 py-1 text-red-700">× {tooLarge} too large</span>}
              {errors > tooLarge && <span className="rounded-full bg-red-50 px-2 py-1 text-red-700">× {errors - tooLarge} failed</span>}
            </div>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-purple-100">
            <div className="h-full rounded-full bg-purple-500 transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
        </section>

        <section
          onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'flex shrink-0 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center transition-colors',
            dragging ? 'border-purple-400 bg-purple-100/70' : 'border-purple-200 bg-[#faf8ff] hover:border-purple-300',
          )}
        >
          {uploading ? <Loader2 size={20} className="animate-spin text-purple-600" /> : <Upload size={18} className="text-purple-500" />}
          <div>
            <p className="text-[11px] font-semibold text-slate-700">{uploading ? 'Uploading photos…' : maxReached ? 'Photo limit reached' : 'Drag and drop subject photos'}</p>
            <p className="mt-0.5 text-[9px] text-slate-400">{maxReached ? `All ${total.toLocaleString()} required photos have been uploaded.` : 'JPG or PNG, up to 5 MB each. Use 400×500px portrait photos.'}</p>
          </div>
          {!maxReached && <span className="rounded-full bg-purple-100 px-2.5 py-1 text-[8px] font-semibold text-purple-700">Up to {MAX_FILES_PER_UPLOAD} photos per upload</span>}
          <input ref={fileInputRef} type="file" multiple accept="image/jpeg,image/png" className="hidden" onChange={(event) => processFiles(event.target.files)} />
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={maxReached || uploading} className="rounded-md border border-purple-200 bg-white px-3 py-1.5 text-[9px] font-semibold text-purple-700 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50">
            Select Files from Device
          </button>
          {limitNotice && <p role="status" className="max-w-xl text-[9px] text-amber-700">{limitNotice}</p>}
        </section>

        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-purple-100 bg-white shadow-sm">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-purple-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="mr-1 text-[11px] font-semibold text-slate-800">Photos in this upload</h3>
              {([
                ['all', `All ${files.length}`],
                ['attention', `Needs attention ${needsAttention}`],
                ['uploaded', `Uploaded ${uploadedInCurrentView}`],
              ] as const).map(([filter, label]) => (
                <button key={filter} type="button" onClick={() => setPhotoFilter(filter)} className={cn(
                  'rounded-full px-2.5 py-1 text-[8px] font-semibold transition-colors',
                  photoFilter === filter ? 'bg-purple-600 text-white' : 'border border-purple-100 bg-white text-slate-500 hover:bg-purple-50',
                )}>{label}</button>
              ))}
            </div>
            <ViewModeToggle value={view} onChange={setView} variant="purple" />
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-3">
            {filteredFiles.length === 0 ? (
              <div className="grid h-full min-h-24 place-items-center text-[10px] text-slate-400">
                {files.length === 0 ? 'Photos you add will appear here.' : 'No photos in this filter.'}
              </div>
            ) : view === 'list' ? (
              <div className="overflow-x-auto rounded-md border border-purple-100">
                <table className="w-full text-left text-[10px]">
                  <thead className="bg-purple-50 text-slate-500">
                    <tr>{['File', 'Size', 'Status', 'Actions'].map((label) => <th key={label} scope="col" className="px-3 py-2 font-semibold">{label}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-purple-50">
                    {filteredFiles.map((file) => <tr key={file.id} onClick={() => { setSelectedPhoto(file); setZoom(100); setPhotoActionError(null) }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedPhoto(file); setZoom(100); setPhotoActionError(null) } }} tabIndex={0} className="cursor-pointer hover:bg-purple-50/60 focus:outline-none focus:bg-purple-50">
                      <td className="px-3 py-2 text-slate-700">{file.name}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">{file.size}</td>
                      <td className={cn('px-3 py-2 font-medium', file.status === 'ok' ? 'text-emerald-700' : file.status === 'duplicate' ? 'text-amber-700' : 'text-red-700')}>
                        {file.status === 'ok' ? 'Uploaded' : file.status === 'too_large' ? 'Too large' : file.status === 'duplicate' ? 'Duplicate' : 'Failed'}{file.reason ? ` · ${file.reason}` : ''}
                      </td>
                      <td className="px-3 py-2 text-slate-400">Click to view</td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
                {filteredFiles.map((file) => <PhotoThumb key={file.id} file={file} onOpen={(selected) => { setSelectedPhoto(selected); setZoom(100); setPhotoActionError(null) }} />)}
              </div>
            )}
          </div>
        </section>
      </div>

      <aside className="hidden w-48 shrink-0 self-start rounded-lg border border-purple-100 bg-white p-3 sm:block">
        <h3 className="mb-2 text-[9px] font-bold uppercase tracking-wide text-purple-700">Quick tips</h3>
        <ul className="list-disc space-y-1 pl-3 text-[9px] leading-relaxed text-slate-600">
          <li>Each photo must show the subject holding their QR card.</li>
          <li>Name files using the subject ID for faster matching.</li>
          <li>Use a 400×500px portrait photo.</li>
          <li>Each file must be under 5 MB.</li>
        </ul>
      </aside>

      <input
        ref={replacementInputRef}
        type="file"
        accept="image/jpeg,image/png"
        className="hidden"
        onChange={(event) => handleReplaceSelected(event.target.files?.[0])}
      />

      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !photoActionBusy) setSelectedPhoto(null) }}
          role="presentation"
        >
          <section role="dialog" aria-modal="true" aria-labelledby="uploaded-photo-title" className="grid max-h-[92vh] w-full max-w-5xl overflow-hidden rounded-xl bg-white shadow-2xl md:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-h-[55vh] flex-col bg-slate-950">
              <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 text-white">
                <h2 id="uploaded-photo-title" className="max-w-[70%] truncate text-sm font-semibold">{selectedPhoto.name}</h2>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Zoom out" onClick={() => setZoom(value => Math.max(50, value - 25))} disabled={zoom <= 50} className="rounded-md p-2 hover:bg-white/10 disabled:opacity-40"><ZoomOut size={17} /></button>
                  <span className="min-w-10 text-center text-xs">{zoom}%</span>
                  <button type="button" aria-label="Zoom in" onClick={() => setZoom(value => Math.min(300, value + 25))} disabled={zoom >= 300} className="rounded-md p-2 hover:bg-white/10 disabled:opacity-40"><ZoomIn size={17} /></button>
                  <button type="button" aria-label="Close photo details" onClick={() => setSelectedPhoto(null)} disabled={photoActionBusy} className="ml-2 rounded-md p-2 text-white/80 hover:bg-white/10"><X size={17} /></button>
                </div>
              </header>
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
                {selectedPhoto.previewUrl ? (
                  <img src={selectedPhoto.previewUrl} alt={selectedPhoto.name} className="max-h-full max-w-full object-contain transition-transform duration-150" style={{ transform: `scale(${zoom / 100})` }} />
                ) : (
                  <div className="flex aspect-[4/5] max-h-[65vh] w-full max-w-md items-end justify-center rounded-lg bg-purple-200 pb-4" style={{ background: `linear-gradient(135deg, hsl(${selectedPhoto.hue},40%,80%), hsl(${selectedPhoto.hue},50%,65%))` }}>
                    <svg viewBox="0 0 40 50" width="45%" fill="white" aria-hidden="true"><circle cx="20" cy="14" r="10" /><ellipse cx="20" cy="42" rx="16" ry="14" /></svg>
                  </div>
                )}
              </div>
            </div>
            <aside className="flex flex-col justify-between gap-6 overflow-y-auto p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Photo actions</p>
                <div className="mt-4 rounded-lg border border-purple-100 bg-purple-50/60 p-3">
                  <p className={cn('text-sm font-semibold', selectedPhoto.status === 'ok' ? 'text-emerald-700' : selectedPhoto.status === 'duplicate' ? 'text-amber-700' : 'text-red-700')}>
                    {selectedPhoto.status === 'ok' ? 'Uploaded' : selectedPhoto.status === 'duplicate' ? 'Duplicate photo' : selectedPhoto.status === 'too_large' ? 'File too large' : 'Upload failed'}
                  </p>
                  <p className="mt-1 break-words text-xs text-slate-600">{selectedPhoto.reason ?? `${selectedPhoto.size} · ${selectedPhoto.name}`}</p>
                </div>
                {selectedPhoto.photoLinked && <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">This photo has already been processed or linked to a subject. Open Manual Review to handle it.</p>}
                {photoActionError && <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">{photoActionError}</p>}
              </div>
              <div className="space-y-2">
                <button type="button" onClick={() => { setPhotoActionError(null); replacementInputRef.current?.click() }} disabled={photoActionBusy || uploading || selectedPhoto.photoLinked} className="flex w-full items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:opacity-50">
                  {photoActionBusy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Replace photo
                </button>
                <button type="button" onClick={handleRemoveSelected} disabled={photoActionBusy || uploading || selectedPhoto.photoLinked} className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                  <Trash2 size={15} /> Remove photo
                </button>
                <p className="text-center text-[10px] text-slate-400">Replacement images must be JPG or PNG and under 5 MB.</p>
              </div>
            </aside>
          </section>
        </div>
      )}
    </div>
  )
}

// ── Step 3 — Confirm & Submit ─────────────────────────────────────────────────

function Step3({
  order,
  files,
  uploadedCount,
  onBackToDashboard,
  onBack,
}: {
  order: any
  files: UploadedFile[]
  uploadedCount: number
  onBackToDashboard: () => void
  onBack: () => void
}) {
  const navigate  = useNavigate()
  const uploaded  = uploadedCount
  const dups      = files.filter(f => f.status === 'duplicate').length
  const errors    = files.filter(f => f.status === 'error' || f.status === 'too_large').length

  const [submitting, setSubmitting] = useState(false)
  const [done,       setDone]       = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const handleSubmit = async () => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      // Kick off AI processing — photos are already uploaded in Step 2
      await api.post(`/orders/${order.id}/process/`)
      setDone(true)
    } catch (err: any) {
      setSubmitError(err.response?.data?.error || 'Failed to submit to pipeline. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  // ── Success state ──
  if (done) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 py-16">
        <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center">
          <CheckCircle2 size={32} className="text-emerald-600" />
        </div>
        <div className="text-center">
          <h2 className="text-xl font-bold text-gray-900">Batch Submitted!</h2>
        </div>
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={onBackToDashboard}
            className="text-sm text-gray-500 hover:text-gray-700 border border-gray-200 px-5 py-2.5 rounded-xl transition-colors hover:bg-gray-50"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => navigate('/operator/pipeline')}
            className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all shadow-sm shadow-purple-200"
          >
            View in Pipeline
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    )
  }

  // ── Review & confirm state ──
  const subjectsWithoutPhoto = Math.max(0, (order.student_count ?? 0) - uploaded)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-5 sm:items-center sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-3">
            <h2 className="text-[14px] font-bold text-slate-900">Confirm and Submit</h2>
            <p className="mt-0.5 text-[10px] text-slate-500">Check the summary before sending the photos to the processing pipeline.</p>
          </div>

          <section className="rounded-lg border border-purple-100 bg-white px-4 py-3 shadow-sm">
            <dl className="space-y-0.5 text-[10px]">
              {[
                ['Order', `#${order.id}`, 'text-slate-700'],
                ['Client', order.institution__name ?? order.school_name ?? '—', 'text-slate-700'],
                ['Batch', order.batch_name ?? '—', 'text-slate-700'],
                ['Subjects', (order.student_count ?? 0).toLocaleString(), 'text-slate-700'],
                ['Photos uploaded', `${uploaded.toLocaleString()} photo${uploaded === 1 ? '' : 's'}`, 'text-purple-700'],
                ['Duplicates skipped', String(dups), dups ? 'text-amber-600' : 'text-slate-700'],
                ['Errors skipped', String(errors), errors ? 'text-red-600' : 'text-slate-700'],
              ].map(([label, value, color]) => (
                <div key={label} className="flex items-center justify-between gap-4 py-1">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className={cn('text-right font-semibold', color)}>{value}</dd>
                </div>
              ))}
            </dl>

            {subjectsWithoutPhoto > 0 && <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[9px] leading-relaxed text-amber-800">
              <Info size={12} className="mt-0.5 shrink-0" />
              <p>{subjectsWithoutPhoto.toLocaleString()} {subjectsWithoutPhoto === 1 ? 'subject has' : 'subjects have'} no photo yet. You can submit now and upload the remaining photos later.</p>
            </div>}

            {submitError && <p role="alert" className="mt-2 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-[10px] text-red-700">{submitError}</p>}

            <button
              onClick={handleSubmit}
              disabled={submitting || uploaded === 0}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-md bg-purple-600 py-2.5 text-[10px] font-semibold text-white transition-colors hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <><Loader2 size={13} className="animate-spin" /> Submitting…</> : 'Submit to Pipeline'}
            </button>
          </section>
        </div>
      </div>
      <footer className="flex shrink-0 items-center border-t border-purple-100 bg-white px-4 py-2.5 sm:px-6">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 rounded-md border border-purple-100 px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-purple-50">
          <ChevronLeft size={12} /> Back
        </button>
      </footer>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function BatchUploadPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { orders, refreshOrders } = useOrders()
  const directOrderId = (location.state as { orderId?: number } | null)?.orderId

  const [step,  setStep]  = useState<Step>(directOrderId ? 2 : 1)
  const { selectedOrder: order, setSelectedOrder: setOrder } = useOrderSelection()
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [sessionUploadCounts, setSessionUploadCounts] = useState<Record<number, number>>({})
  const filesRef = useRef(files)
  filesRef.current = files

  useEffect(() => () => filesRef.current.forEach(releaseLocalPreview), [])

  useEffect(() => {
    void refreshOrders().catch(() => undefined)
  }, [refreshOrders])

  useEffect(() => {
    if (!order) return
    let active = true
    api.get(`/orders/${order.id}/photos/`).then(({ data }) => {
      if (!active || !Array.isArray(data)) return
      const storedPhotos: UploadedFile[] = data.map((photo: any, index: number) => ({
        id: `stored-${photo.id}`,
        name: photo.filename,
        size: '—',
        status: 'ok',
        counted: false,
        photoId: photo.id,
        previewUrl: photo.url,
        photoLinked: Boolean(photo.photo_linked),
        hue: [210, 160, 280, 45, 25, 190][index % 6],
      }))
      setFiles(previous => {
        const existingPhotoIds = new Set(previous.map(file => file.photoId).filter(Boolean))
        return [...storedPhotos.filter(file => !existingPhotoIds.has(file.photoId)), ...previous]
      })
    }).catch(() => undefined)
    return () => { active = false }
  }, [order?.id])

  const handleFilesAdd = (incoming: UploadedFile[]) => {
    setFiles(prev => {
      const ids = new Set(prev.map(f => f.id))
      return [...prev, ...incoming.filter(f => !ids.has(f.id))]
    })
    const addedCount = incoming.filter(file => file.status === 'ok' && file.counted !== false).length
    if (order && addedCount > 0) {
      setSessionUploadCounts(prev => ({
        ...prev,
        [order.id]: (prev[order.id] ?? 0) + addedCount,
      }))
    }
  }

  const handleFileRemove = async (file: UploadedFile) => {
    if (file.photoId && order) {
      await api.delete(`/orders/${order.id}/photos/${file.photoId}/`)
      if (file.counted) {
        setSessionUploadCounts(prev => ({ ...prev, [order.id]: Math.max(0, (prev[order.id] ?? 0) - 1) }))
      } else {
        void refreshOrders().catch(() => undefined)
      }
    }
    releaseLocalPreview(file)
    setFiles(prev => prev.filter(item => item.id !== file.id))
  }

  const handleFileReplace = (previous: UploadedFile, replacement: UploadedFile) => {
    releaseLocalPreview(previous)
    setFiles(prev => prev.map(item => item.id === previous.id ? replacement : item))
    const countDelta = Number(replacement.counted === true) - Number(previous.counted === true)
    if (order && countDelta) {
      setSessionUploadCounts(prev => ({ ...prev, [order.id]: Math.max(0, (prev[order.id] ?? 0) + countDelta) }))
    }
  }

  const uploadableOrders = orders.filter(o =>
    ['PENDING', 'FAILED', 'PROOFING'].includes(o.status),
  )

  const uploadedThisSession = order ? sessionUploadCounts[order.id] ?? 0 : 0
  const uploaded = (order?.uploaded_count ?? 0) + uploadedThisSession
  const canAdvance = !!order && uploaded > 0
  const uploadCounts = sessionUploadCounts
  const startUpload = (selected: any) => {
    if (order?.id !== selected.id) {
      files.forEach(releaseLocalPreview)
      setFiles([])
    }
    setOrder(selected)
    setStep(2)
  }

  return (
    <div className="flex flex-col h-[calc(100vh-60px)] bg-[#f7f4ff]">

      {/* ── Wizard header ── */}
      <header className="flex-shrink-0 border-b border-purple-100 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 sm:px-6">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-purple-600">Step {step} of 3</p>
            <h1 className="text-[14px] font-semibold text-slate-900">{STEPS[step - 1].label}</h1>
            {step === 3 && order && <p className="mt-0.5 text-[9px] text-slate-500">#{order.id} · {order.institution__name ?? order.school_name} · {order.batch_name}</p>}
          </div>
          <StepIndicator current={step} />
        </div>
      </header>

      {/* ── Step content ── */}
      <div className="flex-1 overflow-hidden">
        {step === 2 && !order && (
          <p role="status" className="p-8 text-sm text-gray-500">
            {orders.length ? 'The selected order is unavailable. Return to the dashboard to choose an order.' : 'Loading the selected order…'}
          </p>
        )}
        {step === 1 && (
          <Step1
            orders={uploadableOrders}
            uploadCounts={uploadCounts}
            onNext={startUpload}
            onSetupLayout={(o) => navigate('/operator/layout-builder', { state: { orderId: o.id } })}
          />
        )}
        {step === 2 && order && (
          <Step2
            order={order}
            files={files}
            uploadedCount={uploaded}
            onFilesAdd={handleFilesAdd}
            onFileRemove={handleFileRemove}
            onFileReplace={handleFileReplace}
          />
        )}
        {step === 3 && order && (
          <Step3
            order={order}
            files={files}
            uploadedCount={uploaded}
            onBackToDashboard={() => navigate('/operator/dashboard')}
            onBack={() => setStep(2)}
          />
        )}
      </div>

      {/* ── Upload step navigation ── */}
      {step === 2 && (
        <div className="flex-shrink-0 bg-white border-t border-gray-100 px-8 py-3 flex items-center justify-between shadow-sm">
          <button
            onClick={() =>
              directOrderId ? navigate('/operator/dashboard') : setStep(1)
            }
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 transition-colors"
          >
            <ChevronLeft size={15} />
            {directOrderId ? 'Back to Dashboard' : 'Back'}
          </button>

          {/* Centre: records ready count (matches QUEUEBITS reference) */}
          <span className="text-[12px] text-gray-400">
            {uploaded > 0
              ? `${uploaded} of ${order?.student_count.toLocaleString()} records ready`
              : null
            }
          </span>

          <button
            onClick={() => setStep(3)}
            disabled={!canAdvance}
            className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold px-5 py-2 rounded-xl transition-all shadow-sm shadow-purple-200"
          >
            Continue to Confirm
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
