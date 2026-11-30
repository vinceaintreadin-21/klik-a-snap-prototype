import ViewModeToggle, { type ViewMode } from '../../components/shared/ViewModeToggle'
import OperatorClientIdentity from '../../components/operator/OperatorClientIdentity'
import { useOrderSelection } from '../../hooks/useOrderSelection'
/**
 * BatchUploadPage — 3-step batch upload wizard.
 * Visual design: QUEUEBITS_UI/BatchUploadView.tsx
 * Data: real API via OrderContext + axios
 */

import { useState, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useOrders } from '../../context/OrderContext'
import api from '../../utils/api'
import {
  CheckCircle2, ChevronRight, ChevronLeft, Users, Calendar,
  Upload, Copy, X, FileImage, Filter, Info, Loader2, Search,
} from 'lucide-react'
import { cn } from '../../lib/utils'

// ── Types ─────────────────────────────────────────────────────────────────────

type Step = 1 | 2 | 3

interface UploadedFile {
  id: string
  name: string
  size: string
  status: 'ok' | 'duplicate' | 'error'
  /** hue for the placeholder thumbnail gradient */
  hue: number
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

function PhotoThumb({ file, onRemove }: { file: UploadedFile; onRemove: (id: string) => void }) {
  return (
    <div className="group relative rounded-xl overflow-hidden border border-gray-100 bg-white shadow-sm hover:shadow-md transition-all">
      {/* Colour placeholder */}
      <div
        className="w-full aspect-square"
        style={{ background: `linear-gradient(135deg, hsl(${file.hue},40%,80%), hsl(${file.hue},50%,65%))` }}
      >
        <div className="w-full h-full flex items-end justify-center pb-1 opacity-30">
          {/* Silhouette */}
          <svg viewBox="0 0 40 50" width="55%" fill="white">
            <circle cx="20" cy="14" r="10" />
            <ellipse cx="20" cy="42" rx="16" ry="14" />
          </svg>
        </div>
      </div>

      {/* Status badge */}
      <div className="absolute top-1.5 right-1.5">
        {file.status === 'ok' && (
          <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center shadow">
            <CheckCircle2 size={11} className="text-white" />
          </div>
        )}
        {file.status === 'error' && (
          <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center shadow">
            <X size={10} className="text-white" strokeWidth={3} />
          </div>
        )}
        {file.status === 'duplicate' && (
          <div className="w-5 h-5 bg-amber-400 rounded-full flex items-center justify-center shadow">
            <Copy size={9} className="text-white" />
          </div>
        )}
      </div>

      {/* Hover remove */}
      <button
        onClick={() => onRemove(file.id)}
        className="absolute top-1.5 left-1.5 w-5 h-5 bg-black/50 rounded-full hidden group-hover:flex items-center justify-center"
      >
        <X size={9} className="text-white" />
      </button>

      {/* Label */}
      <div className="p-2 border-t border-gray-100">
        <p className="text-[10px] font-medium text-gray-700 truncate leading-none">{file.name}</p>
        <p className={cn('text-[9px] mt-0.5 font-medium',
          file.status === 'ok'        && 'text-gray-400',
          file.status === 'error'     && 'text-red-500',
          file.status === 'duplicate' && 'text-amber-500',
        )}>
          {file.status === 'ok' ? file.size : file.status}
        </p>
      </div>
    </div>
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
    order.uploaded_count ?? uploadCounts[order.id] ?? 0,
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

      {view === 'list' ? (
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
      ) : (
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
      )}

      <div className="mt-3 rounded-lg border border-purple-100 bg-white px-3 py-2 text-[9px] text-slate-500">Showing {filtered.length} of {orders.length} orders</div>
    </div>
  )
}

// ── Step 2 — Upload Photos ────────────────────────────────────────────────────

function Step2({
  order,
  files,
  onFilesAdd,
  onFileRemove,
}: {
  order: any
  files: UploadedFile[]
  onFilesAdd: (f: UploadedFile[]) => void
  onFileRemove: (id: string) => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging,  setDragging]  = useState(false)
  const [view, setView] = useState<ViewMode>('grid')
  const [uploading, setUploading] = useState(false)
  const [limitNotice, setLimitNotice] = useState<string | null>(null)

  const uploaded = files.filter(f => f.status === 'ok').length
  const dups     = files.filter(f => f.status === 'duplicate').length
  const errors   = files.filter(f => f.status === 'error').length
  const total    = order.student_count as number
  const pct      = total > 0 ? Math.round((uploaded / total) * 100) : 0
  const remaining = total > 0 ? Math.max(total - uploaded, 0) : Number.POSITIVE_INFINITY
  const maxReached = total > 0 && remaining === 0

  const processFiles = async (rawFiles: FileList | null) => {
    if (!rawFiles || rawFiles.length === 0) return
    if (uploading) return
    if (maxReached) {
      setLimitNotice(`This order already has all ${total.toLocaleString()} required photos.`)
      return
    }
    const selectedFiles = Array.from(rawFiles)
    const filesToUpload = selectedFiles.slice(0, remaining)
    setLimitNotice(selectedFiles.length > filesToUpload.length
      ? `Only ${remaining} more photo${remaining === 1 ? '' : 's'} fit this order's ${total.toLocaleString()} subject limit.`
      : null)
    setUploading(true)

    const newEntries: UploadedFile[] = []
    // Cycle through hues for thumbnail colours
    const hues = [210, 160, 280, 45, 25, 190, 330, 0, 120, 60]

    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i]
      const formData = new FormData()
      formData.append('files', file)

      try {
        const { data } = await api.post(`/orders/${order.id}/photos/upload/`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        if (!data?.uploaded?.some((upload: { file?: string }) => upload.file === file.name)) {
          throw new Error(data?.failed?.[0]?.error ?? 'The server did not store this photo.')
        }
        newEntries.push({
          id:     `${Date.now()}-${file.name}`,
          name:   file.name,
          size:   `${(file.size / 1024 / 1024).toFixed(1)} MB`,
          status: 'ok',
          hue:    hues[i % hues.length],
        })
      } catch (err: any) {
        const isDuplicate = err.response?.status === 409
        newEntries.push({
          id:     `${Date.now()}-${file.name}`,
          name:   file.name,
          size:   `${(file.size / 1024 / 1024).toFixed(1)} MB`,
          status: isDuplicate ? 'duplicate' : 'error',
          hue:    hues[i % hues.length],
        })
      }
    }

    onFilesAdd(newEntries)
    setUploading(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    processFiles(e.dataTransfer.files)
  }

  return (
    <div className="flex gap-5 p-6 h-full overflow-hidden bg-[#f7f4ff]">

      {/* ── Left column ── */}
      <div className="flex-1 min-w-0 flex flex-col gap-4 overflow-hidden">

        {/* Batch progress bar */}
        <div className="bg-white rounded-xl border border-purple-100 shadow-sm p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Batch Progress</h3>
            <ViewModeToggle value={view} onChange={setView} />
            <div className="flex items-center gap-4 text-[12px]">
              <span className="text-gray-400">
                Total <span className="font-semibold text-gray-700 ml-1">{total.toLocaleString()}</span>
              </span>
              <span className="text-purple-600">
                Uploaded <span className="font-bold ml-1">{uploaded}</span>
              </span>
              <span className="text-amber-500">
                Duplicates <span className="font-bold ml-1">{dups}</span>
              </span>
              <span className="text-red-500">
                Errors <span className="font-bold ml-1">{errors}</span>
              </span>
            </div>
          </div>
            <div className="w-full h-2 bg-purple-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-purple-500 rounded-full transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between mt-1.5">
            <span className="text-[11px] text-gray-400">{pct}% uploaded</span>
            <span className="text-[11px] text-gray-400">{uploaded} / {total.toLocaleString()} photos</span>
          </div>
        </div>

        {/* Drop zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'rounded-xl border-2 border-dashed flex flex-col items-center justify-center py-10 gap-3 transition-all',
            dragging
              ? 'border-purple-400 bg-purple-50 scale-[1.01]'
              : 'border-purple-200 bg-white/70 hover:border-purple-300 hover:bg-purple-50/30',
          )}
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 size={28} className="text-purple-500 animate-spin" />
              <p className="text-sm text-purple-600 font-medium">Uploading photos…</p>
            </div>
          ) : (
            <>
              <div className={cn(
                'w-12 h-12 rounded-2xl flex items-center justify-center transition-colors',
                dragging ? 'bg-purple-100' : 'bg-white border border-purple-100 shadow-sm',
              )}>
                <Upload size={22} className={dragging ? 'text-purple-600' : 'text-gray-400'} />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-gray-700">{maxReached ? 'Photo limit reached' : 'Drag and drop student photos'}</p>
                <p className="text-[12px] text-gray-400 mt-0.5">
                  {maxReached ? `All ${total.toLocaleString()} required photos have been uploaded.` : `Supports JPG, PNG up to 5 MB per file. ${Number.isFinite(remaining) ? `${remaining} remaining; ` : ''}Use 400×500px portrait aspect ratio.`}
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                className="hidden"
                onChange={(e) => processFiles(e.target.files)}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={maxReached || uploading}
                className="flex items-center gap-2 bg-white hover:bg-purple-50 text-purple-700 text-sm font-semibold border border-purple-200 hover:border-purple-400 px-4 py-2 rounded-lg transition-all shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileImage size={14} />
                Select Files from Device
              </button>
            </>
          )}
        </div>
        {limitNotice && <p role="status" className="-mt-2 rounded-md border border-amber-100 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">{limitNotice}</p>}

        {/* Photo thumbnail grid */}
        {files.length > 0 && (
          <div className="flex-1 overflow-y-auto min-h-0">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-800">Recently Uploaded</h3>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">{files.length} files</span>
                <button className="w-7 h-7 flex items-center justify-center rounded-lg border border-gray-200 text-gray-400 hover:bg-gray-100 transition-colors">
                  <Filter size={12} />
                </button>
              </div>
            </div>
            {view === 'list' ? (
              <div className="overflow-x-auto rounded-xl border border-purple-100 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-purple-50 text-xs text-slate-500">
                    <tr>{['File', 'Size', 'Status', 'Actions'].map(label => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-purple-50">
                    {files.map(file => (
                      <tr key={file.id}>
                        <td className="px-3 py-3">{file.name}</td>
                        <td className="whitespace-nowrap px-3 py-3">{file.size}</td>
                        <td className="px-3 py-3">{file.status === 'ok' ? 'Uploaded' : file.status}</td>
                        <td className="px-3 py-3">
                          <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onFileRemove(file.id)} className="text-red-600 hover:underline">Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {files.map(f => (
                <PhotoThumb key={f.id} file={f} onRemove={onFileRemove} />
              ))}
            </div>
            )}
          </div>
        )}
      </div>

      {/* ── Right column — summary + tips ── */}
      <div className="w-52 flex-shrink-0 flex flex-col gap-3">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">Upload Summary</h3>
          <div className="space-y-2">
            {[
              { label: 'Total Photos', value: total.toLocaleString(), color: 'text-gray-700',  bg: ''                     },
              { label: 'Uploaded',     value: String(uploaded),       color: 'text-purple-700',  bg: 'bg-purple-50 rounded-lg' },
              { label: 'Duplicates',   value: String(dups),           color: dups   > 0 ? 'text-amber-600' : 'text-gray-400', bg: '' },
              { label: 'Errors',       value: String(errors),         color: errors > 0 ? 'text-red-600'   : 'text-gray-400', bg: '' },
            ].map(({ label, value, color, bg }) => (
              <div key={label} className={cn('flex items-center justify-between px-2 py-1.5', bg)}>
                <span className="text-[12px] text-gray-500">{label}</span>
                <span className={cn('text-[15px] font-bold tabular-nums', color)}>{value}</span>
              </div>
            ))}
          </div>
          {(errors > 0 || dups > 0) && (
            <p className="text-[11px] text-gray-400 mt-3 px-2 leading-relaxed">
              Errors & duplicates will be reviewed in the{' '}
              <span className="font-semibold text-purple-600">Pipeline</span> after submission.
            </p>
          )}
        </div>

        <div className="bg-purple-50 border border-purple-100 rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <Info size={13} className="text-purple-500 shrink-0" />
            <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">Quick Tip</span>
          </div>
          <ul className="space-y-1.5 text-[11px] text-purple-700 list-disc list-inside leading-relaxed">
            <li>Name files using the student ID</li>
            <li>Use 400×500px portrait layout</li>
            <li>File size must be under 5 MB</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

// ── Step 3 — Confirm & Submit ─────────────────────────────────────────────────

function Step3({
  order,
  files,
  onBackToDashboard,
}: {
  order: any
  files: UploadedFile[]
  onBackToDashboard: () => void
}) {
  const navigate  = useNavigate()
  const uploaded  = files.filter(f => f.status === 'ok').length
  const dups      = files.filter(f => f.status === 'duplicate').length
  const errors    = files.filter(f => f.status === 'error').length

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
  return (
    <div className="max-w-lg mx-auto py-10 px-6 flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1">Confirm & Submit</h2>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
        <div className="flex justify-between pb-3 border-b border-gray-100">
          <span className="text-sm text-gray-500">Order</span>
          <span className="text-sm font-semibold text-gray-800">#{order.id}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-sm text-gray-500">Client</span>
          <span className="text-sm font-semibold text-gray-800">{order.school_name}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-sm text-gray-500">Total Students</span>
          <span className="text-sm font-semibold text-gray-800">{order.student_count.toLocaleString()}</span>
        </div>
        <div className="flex justify-between pt-3 border-t border-gray-100">
          <span className="text-sm text-gray-500">Photos Uploaded</span>
          <span className="text-sm font-bold text-purple-600">{uploaded} photos</span>
        </div>
        {dups > 0 && (
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">Duplicates detected</span>
            <span className="text-sm font-medium text-amber-500">{dups} photos</span>
          </div>
        )}
        {errors > 0 && (
          <div className="flex justify-between">
            <span className="text-sm text-gray-500">File errors detected</span>
            <span className="text-sm font-medium text-red-500">{errors} photos</span>
          </div>
        )}
      </div>

      {(errors > 0 || dups > 0) && (
        <div className="flex items-start gap-3 bg-purple-50 border border-purple-100 rounded-xl p-3.5">
          <Info size={14} className="text-purple-500 mt-0.5 shrink-0" />
          <p className="text-[12px] text-purple-700">
            Errors and duplicates will be flagged for review in the{' '}
            <strong>Processing Pipeline</strong>. You can resolve them there without re-uploading.
          </p>
        </div>
      )}

      {submitError && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
          {submitError}
        </p>
      )}

      <button
        onClick={handleSubmit}
        disabled={submitting || uploaded === 0}
        className="flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-all shadow-sm shadow-purple-200 w-full"
      >
        {submitting
          ? <><Loader2 size={16} className="animate-spin" /> Submitting…</>
          : 'Submit to Pipeline'
        }
      </button>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function BatchUploadPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { orders } = useOrders()
  const directOrderId = (location.state as { orderId?: number } | null)?.orderId

  const [step,  setStep]  = useState<Step>(directOrderId ? 2 : 1)
  const { selectedOrder: order, setSelectedOrder: setOrder } = useOrderSelection()
  const [files, setFiles] = useState<UploadedFile[]>([])

  const handleFilesAdd = (incoming: UploadedFile[]) => {
    setFiles(prev => {
      const ids = new Set(prev.map(f => f.id))
      return [...prev, ...incoming.filter(f => !ids.has(f.id))]
    })
  }

  const handleFileRemove = (id: string) => setFiles(prev => prev.filter(f => f.id !== id))

  const uploadableOrders = orders.filter(o =>
    ['PENDING', 'FAILED', 'PROOFING'].includes(o.status),
  )

  const uploaded = files.filter(f => f.status === 'ok').length
  const canAdvance = !!order && uploaded > 0
  const uploadCounts = order ? { [order.id]: uploaded } : {}
  const startUpload = (selected: any) => {
    if (order?.id !== selected.id) setFiles([])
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
            onFilesAdd={handleFilesAdd}
            onFileRemove={handleFileRemove}
          />
        )}
        {step === 3 && order && (
          <Step3
            order={order}
            files={files}
            onBackToDashboard={() => navigate('/operator/dashboard')}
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
