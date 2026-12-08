import ViewModeToggle, { type ViewMode } from '../../components/shared/ViewModeToggle'
import OperatorOrderTable from '../../components/operator/OperatorOrderTable'
import OperatorClientIdentity from '../../components/operator/OperatorClientIdentity'
import { useOrderSelection } from '../../hooks/useOrderSelection'
import LayoutLoading from '../../components/operator/LayoutLoading'
import { useState, useRef, useCallback } from 'react'
import {
  Users, Calendar, Clock, Search, ChevronLeft, ChevronRight,
  ZoomIn, ZoomOut, Grid3x3, Eye, Save,
  ImageIcon, X, User, QrCode, Type,
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  Layers,
  LayoutTemplate, ArrowLeft, Plus, Trash2,
} from 'lucide-react'
import { useOrders } from '../../context/OrderContext'
import { isLayoutTextField, useLayoutConfig } from '../../hooks/useLayoutConfig'
import type { ElementKey, ElementProps } from '../../hooks/useLayoutConfig'
import { cn } from '../../lib/utils'

// ── Order selection ────────────────────────────────────────────────────────────

const ORDER_STAGE_BADGES: Record<string, string> = {
  PENDING: 'border-slate-200 bg-slate-100 text-slate-700',
  AWAITING_LAYOUT: 'border-slate-300 bg-slate-100 text-slate-700',
  PROCESSING: 'border-blue-300 bg-blue-100 text-blue-800',
  NEEDS_REVIEW: 'border-amber-300 bg-amber-100 text-amber-800',
  PROOFING: 'border-pink-300 bg-pink-100 text-pink-800',
  APPROVED: 'border-emerald-300 bg-emerald-100 text-emerald-800',
  PRINTING: 'border-orange-300 bg-orange-100 text-orange-800',
  COMPLETED: 'border-green-300 bg-green-100 text-green-800',
  FAILED: 'border-red-300 bg-red-100 text-red-800',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-600',
}

const orderStage = (order: any) => order.stage ?? order.status ?? 'PENDING'
const orderStageBadge = (order: any) => ORDER_STAGE_BADGES[orderStage(order)] ?? ORDER_STAGE_BADGES.PENDING

function OrderSelectionView({ onSelect }: { onSelect: (order: any) => void }) {
  const { orders } = useOrders()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<ViewMode>('grid')
  const [page, setPage] = useState(1)
  const perPage = 7

  const eligible = orders.filter((o) => !['COMPLETED', 'CANCELLED'].includes(o.status))
  const filtered = eligible.filter((o) => {
    const q = query.toLowerCase()
    return String(o.id).includes(q) ||
      (o.institution__name ?? '').toLowerCase().includes(q) ||
      (o.school_name ?? '').toLowerCase().includes(q) ||
      (o.batch_name ?? '').toLowerCase().includes(q)
  })
  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const visible = filtered.slice((currentPage - 1) * perPage, currentPage * perPage)
  const firstVisible = filtered.length ? (currentPage - 1) * perPage + 1 : 0
  const lastVisible = Math.min(currentPage * perPage, filtered.length)

  return (
    <div className="mx-auto w-full max-w-6xl rounded-xl bg-[#f8f5ff] px-4 py-6 sm:px-6 sm:py-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-bold text-gray-900 mb-1 tracking-tight">Select an Order</h2>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search orders…"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1) }}
              className="w-full rounded-lg border border-purple-100 bg-white py-2 pl-8 pr-3 text-sm outline-none transition-all placeholder:text-gray-400 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
            />
          </div>
          <ViewModeToggle value={view} onChange={setView} variant="purple" />
        </div>
      </div>

      {filtered.length === 0 && view === 'grid' && (
        <div className="py-12 text-center text-[14px] text-gray-400">
          {query ? `No orders match "${query}"` : 'No eligible orders found.'}
        </div>
      )}

      {view === 'list' ? (
        <OperatorOrderTable
          orders={visible}
          onSelect={onSelect}
          actionLabel={(order) => order.has_layout ? 'Open Layout' : 'Set Up Layout'}
          headerClassName="bg-[#eee8fa] text-purple-800"
          statusClassName={(order) => orderStageBadge(order)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((order) => {
            const hasLayout = Boolean(order.has_layout)
            return (
            <div key={order.id} className="group flex min-w-0 flex-col justify-between rounded-xl border border-purple-100 bg-white p-4 shadow-sm transition-all hover:border-purple-300 hover:shadow-md">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-800">#{order.id}</span>
                  <span className={cn(
                    'rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
                    orderStageBadge(order),
                  )}>
                    {orderStage(order).replaceAll('_', ' ')}
                  </span>
                </div>
                <OperatorClientIdentity
                  name={order.institution__name ?? order.school_name ?? 'Unnamed client'}
                  logoUrl={order.institution__logo_url}
                />
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
                  <span className="flex items-center gap-1"><Users size={11} />{order.student_count?.toLocaleString()} students</span>
                  <span className="flex items-center gap-1"><Clock size={11} />{order.batch_name}</span>
                  {order.deadline && <span className="flex items-center gap-1"><Calendar size={11} />Due {new Date(order.deadline).toLocaleDateString()}</span>}
                </div>
              </div>
              <div className="mt-4 border-t border-purple-50 pt-3">
                <button
                  onClick={() => onSelect(order)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-purple-700"
                >
                  {hasLayout ? 'Open Layout' : 'Set Up Layout'} <ChevronRight size={14} />
                </button>
              </div>
            </div>
            )
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-purple-100 bg-white px-3 py-2 text-[10px] text-gray-500">
        <span>Showing {firstVisible}–{lastVisible} of {filtered.length} orders</span>
        <div className="flex items-center gap-1">
          <button
            aria-label="Previous page"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
            className="flex h-7 items-center gap-1 rounded-md border border-purple-100 px-2 disabled:opacity-40"
          ><ChevronLeft size={12} />Prev</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
            <button
              key={pageNumber}
              aria-label={`Page ${pageNumber}`}
              aria-current={currentPage === pageNumber ? 'page' : undefined}
              onClick={() => setPage(pageNumber)}
              className={cn(
                'h-7 min-w-7 rounded-md border px-2 text-[10px]',
                currentPage === pageNumber ? 'border-purple-600 bg-purple-600 font-semibold text-white' : 'border-purple-100 text-gray-600 hover:bg-purple-50',
              )}
            >{pageNumber}</button>
          ))}
          <button
            aria-label="Next page"
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
            className="flex h-7 items-center gap-1 rounded-md border border-purple-100 px-2 disabled:opacity-40"
          >Next<ChevronRight size={12} /></button>
        </div>
      </div>
    </div>
  )
}

// ── Element metadata ───────────────────────────────────────────────────────────

const ELEMENT_LABELS: Partial<Record<ElementKey, string>> = {
  photo: 'Subject Photo',
  name: 'Full Name',
  section: 'Grade - Section',
  qr: 'QR Code',
  barcode: 'Barcode',
  // `student_id` is a legacy stored key. Keep rendering saved layouts until
  // the planned database/role naming cleanup; do not offer it for new layouts.
  student_id: 'Internal ID',
  school_name: 'School Name',
  batch_name: 'Batch Name',
  signature_line: 'Signature Line',
}

const fieldLabel = (key: ElementKey, importedLabels?: Map<ElementKey, string>) =>
  ELEMENT_LABELS[key] ?? importedLabels?.get(key) ?? key.slice('extra:'.length).replace(/_/g, ' ')

const PALETTE: { key: ElementKey; icon: React.ElementType; label: string }[] = [
  { key: 'photo', icon: User, label: 'Subject Photo' },
  { key: 'name', icon: Type, label: 'Full Name' },
  { key: 'qr', icon: QrCode, label: 'QR Code' },
  { key: 'barcode', icon: LayoutTemplate, label: 'Barcode' },
]

// ── Resizable canvas element ──────────────────────────────────────────────────
//
// Wraps a Draggable. When selected it shows 8 resize handles (corners + edges).
// Resize uses pointer capture so dragging outside the card still works.

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: 'nw-resize', n: 'n-resize', ne: 'ne-resize',
  e: 'e-resize', se: 'se-resize', s: 's-resize', sw: 'sw-resize', w: 'w-resize',
}

type ElementGesture = {
  pointerId: number
  mode: 'drag' | ResizeHandle
  startX: number
  startY: number
  zoom: number
  original: ElementProps
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, Math.max(min, max)))

function ResizableElement({
  elementKey,
  el,
  selected,
  zoom,
  label,
  cardWidth,
  cardHeight,
  onSelect,
  onDragStop,
  onResize,
}: {
  elementKey: ElementKey
  el: ElementProps
  selected: boolean
  zoom: number
  label: string
  cardWidth: number
  cardHeight: number
  onSelect: () => void
  onDragStop: (x: number, y: number) => void
  onResize: (patch: Partial<ElementProps>) => void
}) {
  const gesture = useRef<ElementGesture | null>(null)

  // These values stay in screen pixels regardless of canvas zoom.
  const handleHitSize = 22 / zoom
  const handleVisualSize = 9 / zoom

  const beginGesture = (
    event: React.PointerEvent<HTMLDivElement>,
    mode: ElementGesture['mode'],
  ) => {
    if (!event.isPrimary || event.button !== 0) return

    event.preventDefault()
    event.stopPropagation()
    onSelect()

    // Capture on the stable element wrapper, including handle gestures.
    event.currentTarget.setPointerCapture(event.pointerId)

    gesture.current = {
      pointerId: event.pointerId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      zoom,
      original: { ...el },
    }
  }

  const calculatePatch = (
    event: React.PointerEvent<HTMLDivElement>,
    current: ElementGesture,
  ): Partial<ElementProps> => {
    const dx = (event.clientX - current.startX) / current.zoom
    const dy = (event.clientY - current.startY) / current.zoom
    const original = current.original

    if (current.mode === 'drag') {
      return {
        x: Math.round(
          clamp(original.x + dx, 0, cardWidth - original.w),
        ),
        y: Math.round(
          clamp(original.y + dy, 0, cardHeight - original.h),
        ),
      }
    }

    // Text fields can be shorter than photos or codes.
    const isText = isLayoutTextField(elementKey)
    const minWidth = Math.min(20, cardWidth)
    const minHeight = Math.min(isText ? 12 : 20, cardHeight)

    let left = original.x
    let top = original.y
    let right = original.x + original.w
    let bottom = original.y + original.h

    const handle = current.mode

    if (handle.includes('w')) {
      left = clamp(original.x + dx, 0, right - minWidth)
    }

    if (handle.includes('e')) {
      right = clamp(
        original.x + original.w + dx,
        left + minWidth,
        cardWidth,
      )
    }

    if (handle.includes('n')) {
      top = clamp(original.y + dy, 0, bottom - minHeight)
    }

    if (handle.includes('s')) {
      bottom = clamp(
        original.y + original.h + dy,
        top + minHeight,
        cardHeight,
      )
    }

    return {
      x: Math.round(left),
      y: Math.round(top),
      w: Math.round(right - left),
      h: Math.round(bottom - top),
    }
  }

  const moveGesture = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return

    event.preventDefault()
    event.stopPropagation()
    onResize(calculatePatch(event, current))
  }

  const finishGesture = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return

    event.preventDefault()
    event.stopPropagation()

    const patch = calculatePatch(event, current)
    onResize(patch)

    if (current.mode === 'drag') {
      onDragStop(
        patch.x ?? current.original.x,
        patch.y ?? current.original.y,
      )
    }

    gesture.current = null

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const cancelGesture = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (gesture.current?.pointerId !== event.pointerId) return

    gesture.current = null

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handlePositions: Record<
    ResizeHandle,
    { left: string; top: string }
  > = {
    nw: { left: '0%', top: '0%' },
    n: { left: '50%', top: '0%' },
    ne: { left: '100%', top: '0%' },
    e: { left: '100%', top: '50%' },
    se: { left: '100%', top: '100%' },
    s: { left: '50%', top: '100%' },
    sw: { left: '0%', top: '100%' },
    w: { left: '0%', top: '50%' },
  }

  return (
    <div
      tabIndex={0}
      aria-label={`${label}: drag to move, arrow keys to reposition`}
      onPointerDown={(event) => {
        const target = event.target as HTMLElement
        const handle = target
          .closest<HTMLElement>('[data-resize-handle]')
          ?.dataset.resizeHandle as ResizeHandle | undefined

        beginGesture(event, handle ?? 'drag')
      }}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={cancelGesture}
      onLostPointerCapture={() => {
        gesture.current = null
      }}
      onFocus={onSelect}
      onClick={(event) => {
        event.stopPropagation()
        onSelect()
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 10 : 1
        const offsets: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        }

        const offset = offsets[event.key]
        if (!offset) return

        event.preventDefault()
        event.stopPropagation()

        const x = Math.round(
          clamp(el.x + offset[0], 0, cardWidth - el.w),
        )
        const y = Math.round(
          clamp(el.y + offset[1], 0, cardHeight - el.h),
        )

        onResize({ x, y })
      }}
      className={cn(
        'absolute flex items-center justify-center',
        'select-none outline-none ring-1 ring-inset',
        selected
          ? 'ring-purple-500 bg-purple-50/40 z-20'
          : 'ring-gray-300 hover:ring-purple-400 z-10',
      )}
      style={{
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        boxSizing: 'border-box',
        color: el.color ?? '#000000',
        fontSize: el.fontSize ?? 16,
        fontFamily: el.fontFamily ?? 'Inter, sans-serif',
        fontWeight: el.bold ? 700 : 400,
        fontStyle: el.italic ? 'italic' : 'normal',
        textDecoration: el.underline ? 'underline' : 'none',
        textAlign: el.textAlign ?? 'left',
        letterSpacing: el.letterSpacing ?? 0,
        lineHeight: el.lineHeight ?? 1.15,
        opacity: el.opacity ?? 1,
        cursor: 'move',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      <span
        className={cn('pointer-events-none', isLayoutTextField(elementKey)
          ? 'absolute left-0 right-0 top-0 whitespace-nowrap'
          : 'px-1 text-center')}
        style={{
          fontSize: 'inherit',
          color: 'inherit',
          lineHeight: 'inherit',
          maxWidth: '100%',
          overflow: 'hidden',
        }}
      >
        {label}
      </span>

      {selected && (
        <>
          <div
            className="absolute bg-purple-600 text-white rounded px-1.5 py-0.5 whitespace-nowrap pointer-events-none"
            style={{
              left: 0,
              top: -24 / zoom,
              fontSize: 10 / zoom,
            }}
          >
            {label}
          </div>

          {(Object.keys(handlePositions) as ResizeHandle[]).map(
            (handle) => (
              <div
                key={handle}
                data-resize-handle={handle}
                style={{
                  position: 'absolute',
                  ...handlePositions[handle],
                  width: handleHitSize,
                  height: handleHitSize,
                  transform: 'translate(-50%, -50%)',
                  cursor: HANDLE_CURSORS[handle],
                  touchAction: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 30,
                }}
              >
                <span
                  style={{
                    width: handleVisualSize,
                    height: handleVisualSize,
                    background: '#ffffff',
                    border: `${1.5 / zoom}px solid #a855f7`,
                    borderRadius: 2 / zoom,
                    pointerEvents: 'none',
                  }}
                />
              </div>
            ),
          )}
        </>
      )}
    </div>
  )
}

// ── Layout builder view ────────────────────────────────────────────────────────

function LayoutBuilderView({ order, onBack }: { order: any; onBack: () => void }) {
  const [showGrid, setShowGrid] = useState(true)
  const [templateInputKey, setTemplateInputKey] = useState(0)
  const [side, setSide] = useState<'FRONT' | 'BACK'>('FRONT')

  const {
    bgImage, loading, loadingLayouts, layoutLoadError, saved,
    selectedElement, setSelectedElement,
    previewImage, setPreviewImage, previewing,
    cardWidth, setCardWidth,
    cardHeight, setCardHeight,
    zoom, setZoom,
    elements, presets, importedFields, fieldLoadError,
    activeFields,
    addField, removeField,
    updateProp, handleElementDrag, handleFileChange,
    patchElement,
    publishLayouts, handlePreview,
  } = useLayoutConfig({ orderId: order.id, side, onClose: onBack })

  const importedLabels = new Map(importedFields.map(({ key, label }) => [key, label]))
  const getFieldLabel = (key: ElementKey) => fieldLabel(key, importedLabels)
  const palette = [
    ...PALETTE,
    ...importedFields.map(({ key, label }) => ({ key, icon: Type, label })),
  ]
  const sel = selectedElement ? elements[selectedElement] : null

  const handleResize = useCallback((key: ElementKey, patch: Partial<ElementProps>) => {
    if (selectedElement !== key) setSelectedElement(key)
    patchElement(key, patch)
  }, [selectedElement, setSelectedElement, patchElement])

  if (loadingLayouts || layoutLoadError) {
    return (
      <div className="relative grid h-[calc(100dvh-60px)] place-items-center">
        {layoutLoadError ? (
          <p role="alert" className="px-6 text-center text-sm text-slate-600">
            Could not load the layouts. Reopen the order to retry.
          </p>
        ) : <LayoutLoading />}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-60px)] bg-white overflow-hidden">

      {/* ── Toolbar ─────────────────────────────────────────────────────────── */}
      <div className="flex min-h-[58px] items-center justify-between gap-4 border-b border-purple-100 bg-white px-4 py-2.5 z-10 flex-shrink-0">
        <div className="flex min-w-0 items-center gap-3">
          <button onClick={onBack} aria-label="Back to orders" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:bg-purple-50 hover:text-purple-700">
            <ArrowLeft size={14} />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-semibold text-slate-800">
              <span className="text-purple-700">#{order.id}</span> · {order.institution__name ?? order.school_name}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-slate-400">
              <span className={cn('h-1.5 w-1.5 rounded-full', saved ? 'bg-emerald-500' : 'bg-amber-500')} />
              {saved ? 'Layout saved' : 'Unsaved changes'}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button onClick={handlePreview} disabled={previewing} className="flex h-8 items-center gap-1.5 rounded-md border border-gray-200 px-3 text-[11px] font-medium text-gray-700 hover:border-purple-200 hover:bg-purple-50 disabled:opacity-50">
            <Eye size={13} /> {previewing ? 'Rendering…' : 'Preview'}
          </button>
          <button onClick={publishLayouts} disabled={loading} className="flex h-8 items-center gap-1.5 rounded-md bg-purple-600 px-3 text-[11px] font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-60">
            <Save size={13} /> {loading ? 'Publishing…' : 'Publish Layout (Front + Back)'}
          </button>
        </div>
      </div>

      {/* ── Body ───────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left panel: Palette ────────────────────────────────────────── */}
        <aside className="w-[252px] border-r border-purple-100 bg-white flex flex-col overflow-y-auto flex-shrink-0">
          <div className="px-4 pt-4 pb-3 border-b border-purple-100">
            <h3 className="text-[13px] font-semibold text-slate-800">Fields</h3>
          </div>

          <section className="px-3 pt-3 pb-2">
            <h4 className="px-1 mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">On this side</h4>
            {activeFields.length === 0 ? (
              <div className="rounded-md border border-dashed border-purple-100 px-2.5 py-3 text-center text-[10px] text-slate-400">No fields on this side yet</div>
            ) : (
              <div className="space-y-1">
                {activeFields.map((key) => {
                  const item = palette.find((field) => field.key === key)
                  const Icon = item?.icon ?? Type
                  return <div key={key} className={cn('flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors', selectedElement === key ? 'border-purple-200 bg-purple-50 text-purple-800' : 'border-transparent hover:bg-slate-50')}>
                    <button onClick={() => setSelectedElement(key)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <Icon size={12} className="shrink-0 text-purple-600" />
                      <span className="truncate text-[10px] font-medium">{getFieldLabel(key)}</span>
                    </button>
                    <button onClick={() => removeField(key)} title="Remove field" aria-label={`Remove ${getFieldLabel(key)}`} className="rounded p-0.5 text-purple-400 hover:bg-white hover:text-red-500"><X size={11} /></button>
                  </div>
                })}
              </div>
            )}
          </section>

          <section className="px-3 pt-2 pb-4">
            <h4 className="px-1 mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Add a field</h4>
            {fieldLoadError && <p role="alert" className="px-2 pb-2 text-[10px] text-red-700">Could not load imported fields.</p>}
            <div className="space-y-0.5">
              {palette.filter(({ key }) => !activeFields.includes(key)).map(({ key, icon: Icon, label }) => (
                <button key={key} onClick={() => addField(key)} className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-purple-50">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-purple-50 text-purple-600"><Icon size={11} /></span>
                  <span className="min-w-0 flex-1 truncate text-[10px] text-slate-600 group-hover:text-purple-800">{label}</span>
                  <Plus size={11} className="shrink-0 text-purple-300 group-hover:text-purple-700" />
                </button>
              ))}
            </div>
          </section>
        </aside>

        {/* ── Canvas ──────────────────────────────────────────────────────── */}
        <div
          className="relative flex-1 flex flex-col overflow-hidden"
          style={{
            background: '#f7f5fb',
            backgroundImage: showGrid ? 'radial-gradient(circle, #d8d1e5 1px, transparent 1px)' : 'none',
            backgroundSize: '20px 20px',
          }}
        >
          <div className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-purple-100 bg-white px-1.5 py-1 shadow-md">
            <div className="flex items-center rounded-md bg-purple-50 p-0.5">
              {(['FRONT', 'BACK'] as const).map((s) => (
                <button key={s} onClick={() => setSide(s)} className={cn(
                  'flex items-center gap-1 rounded px-2.5 py-1 text-[10px] font-semibold transition-colors',
                  side === s ? 'bg-purple-600 text-white shadow-sm' : 'text-slate-500 hover:text-purple-700',
                )}>
                  {s === 'FRONT' ? 'Front' : 'Back'}
                </button>
              ))}
            </div>
            <span className="mx-1 h-5 w-px bg-slate-200" />
            <button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(1)))} className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-purple-50 hover:text-purple-700"><ZoomOut size={13} /></button>
            <span className="min-w-9 text-center text-[10px] font-medium tabular-nums text-slate-700">{Math.round(zoom * 100)}%</span>
            <button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(1)))} className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-purple-50 hover:text-purple-700"><ZoomIn size={13} /></button>
            <span className="mx-1 h-5 w-px bg-slate-200" />
            <button aria-label="Toggle canvas grid" onClick={() => setShowGrid((v) => !v)} className={cn('flex h-7 w-7 items-center justify-center rounded transition-colors', showGrid ? 'bg-purple-50 text-purple-700' : 'text-slate-500 hover:bg-purple-50')}><Grid3x3 size={13} /></button>
            <span className="mx-1 h-5 w-px bg-slate-200" />
            <label className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[10px] font-medium text-slate-600 hover:bg-purple-50 hover:text-purple-700">
              <ImageIcon size={12} /> Background
              <input key={templateInputKey} type="file" accept="image/*" className="hidden" onChange={(e) => { handleFileChange(e); setTemplateInputKey((k) => k + 1) }} />
            </label>
          </div>
          <div
            className="relative flex-1 overflow-auto flex items-start justify-center px-10 pb-10 pt-24"
            onClick={() => setSelectedElement(null)}
          >
            {/* Preview overlay */}
            {previewImage && (
              <div className="absolute inset-0 bg-black/70 z-50 flex items-center justify-center">
                <div className="bg-white rounded-xl p-4 shadow-2xl max-h-[90vh] overflow-auto">
                  <div className="flex justify-between items-center mb-3">
                    <p className="text-sm font-semibold text-gray-800">Preview (Sample Subject)</p>
                    <button onClick={() => setPreviewImage(null)} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
                  </div>
                  <img src={previewImage} alt="ID Preview" className="max-w-full rounded" />
                </div>
              </div>
            )}

            {/* Empty state hint */}
            {activeFields.length === 0 && !bgImage && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className="text-center">
                  <p className="text-[13px] font-semibold text-gray-400">Canvas is empty</p>
                  <p className="text-[12px] text-gray-300 mt-1">Add a background and click + on elements to begin</p>
                </div>
              </div>
            )}

            {/* Card info pill */}
            <div className="absolute top-14 left-1/2 -translate-x-1/2 flex items-center gap-2 text-[11px] font-medium text-gray-500 bg-white/90 backdrop-blur-sm px-3 py-1 rounded-full border border-gray-200 shadow-sm pointer-events-none z-20">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
              {side === 'FRONT' ? 'Front Side' : 'Back Side'}
              <span className="text-gray-300">·</span>
              <span className="text-gray-700 font-semibold">{order.school_name}</span>
              <span className="text-gray-300">·</span>
              <span className="text-gray-400">{cardWidth}×{cardHeight}px</span>
              {saved && <><span className="text-gray-300">·</span><span className="text-emerald-600 font-semibold">Saved</span></>}
            </div>

            {/* Card canvas */}
            <div 
              style={{ 
                width: cardWidth * zoom,
                height: cardHeight * zoom,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <div
                className="relative bg-white shadow-2xl shrink-0 overflow-visible"
                style={{
                  width: cardWidth,
                  height: cardHeight,
                  backgroundImage: bgImage ? `url(${bgImage})` : 'none',
                  backgroundSize: '100% 100%',
                  transform: `scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                {activeFields.map((key) => {
                  const el = elements[key]
                  if (!el) return null
                  return (
                    <ResizableElement
                      key={`${side}-${key}`}
                      elementKey={key}
                      el={el}
                      selected={selectedElement === key}
                      zoom={zoom}
                      label={getFieldLabel(key)}
                      cardWidth={cardWidth}
                      cardHeight={cardHeight}
                      onSelect={() => setSelectedElement(key)}
                      onDragStop={(x, y) => handleElementDrag(key, x, y)}
                      onResize={(patch) => handleResize(key, patch)}
                    />
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── Right panel: Properties ──────────────────────────────────────── */}
        <aside className="w-[286px] border-l border-purple-100 bg-white flex flex-col overflow-y-auto flex-shrink-0">
          <div className="px-4 pt-4 pb-3 border-b border-purple-100">
            <h3 className="text-[13px] font-semibold text-slate-800">Properties</h3>
          </div>

          {sel && selectedElement ? <>
            <section className="px-4 py-3 border-b border-purple-100">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="truncate text-[12px] font-semibold text-slate-800">{getFieldLabel(selectedElement)}</span>
                <button onClick={() => removeField(selectedElement)} title="Remove field" className="rounded-md border border-red-100 p-1.5 text-red-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={13} /></button>
              </div>
              <h4 className="mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Position and size</h4>
              <div className="grid grid-cols-2 gap-2">
                {([['Left', 'x'], ['Top', 'y'], ['Width', 'w'], ['Height', 'h']] as const).map(([label, field]) => (
                  <label key={field} className="block">
                    <span className="mb-1 block text-[9px] text-slate-400">{label}</span>
                    <input type="number" value={Math.round(sel[field])} min={field === 'w' || field === 'h' ? 12 : 0}
                      onChange={(event) => {
                        const value = event.currentTarget.valueAsNumber
                        if (!Number.isFinite(value)) return
                        if (field === 'w') {
                          const width = Math.round(clamp(value, 20, cardWidth))
                          patchElement(selectedElement, { w: width, x: Math.round(clamp(sel.x, 0, cardWidth - width)) })
                        } else if (field === 'h') {
                          const height = Math.round(clamp(value, 12, cardHeight))
                          patchElement(selectedElement, { h: height, y: Math.round(clamp(sel.y, 0, cardHeight - height)) })
                        } else {
                          const max = field === 'x' ? cardWidth - sel.w : cardHeight - sel.h
                          patchElement(selectedElement, { [field]: Math.round(clamp(value, 0, max)) })
                        }
                      }}
                      className="w-full rounded-md border border-purple-100 bg-white px-2 py-1.5 text-[10px] outline-none focus:border-purple-400" />
                  </label>
                ))}
              </div>
            </section>

            {isLayoutTextField(selectedElement) && <section className="px-4 py-3 border-b border-purple-100">
              <h4 className="mb-2 text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">Text</h4>
              <div className="grid grid-cols-[1fr_70px] gap-2">
                <label className="block text-[9px] text-slate-400">Font
                  <select value={sel.fontFamily ?? 'Inter'} onChange={(e) => updateProp('fontFamily', e.target.value)} className="mt-1 w-full rounded-md border border-purple-100 bg-white px-2 py-1.5 text-[10px] text-slate-700 outline-none focus:border-purple-400">
                    {['Inter', 'Arial', 'Roboto', 'Georgia', 'Times New Roman', 'Courier New'].map((font) => <option key={font} value={font}>{font}</option>)}
                  </select>
                </label>
                <label className="block text-[9px] text-slate-400">Size (px)
                  <input type="number" min="6" max="120" value={sel.fontSize ?? 16} onChange={(e) => updateProp('fontSize', clamp(+e.target.value || 6, 6, 120))} className="mt-1 w-full rounded-md border border-purple-100 px-2 py-1.5 text-[10px] text-slate-700 outline-none focus:border-purple-400" />
                </label>
              </div>

              <div className="mt-2 flex items-center gap-1">
                <label title="Font color" className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded border border-slate-100 p-1">
                  <input type="color" value={sel.color ?? '#000000'} onChange={(e) => updateProp('color', e.target.value)} className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" />
                </label>
                {([{ prop: 'bold', icon: Bold, label: 'Bold' }, { prop: 'italic', icon: Italic, label: 'Italic' }, { prop: 'underline', icon: Underline, label: 'Underline' }] as const).map(({ prop, icon: Icon, label }) => (
                  <button key={prop} type="button" aria-label={label} aria-pressed={Boolean(sel[prop])} onClick={() => updateProp(prop, !sel[prop])} className={cn('flex h-7 w-7 items-center justify-center rounded border transition-colors', sel[prop] ? 'border-purple-200 bg-purple-100 text-purple-800' : 'border-slate-100 text-slate-500 hover:bg-purple-50')}><Icon size={12} /></button>
                ))}
                <span className="mx-1 h-5 w-px bg-slate-200" />
                {([{ value: 'left', icon: AlignLeft }, { value: 'center', icon: AlignCenter }, { value: 'right', icon: AlignRight }] as const).map(({ value, icon: Icon }) => (
                  <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={(sel.textAlign ?? 'left') === value} onClick={() => updateProp('textAlign', value)} className={cn('flex h-7 w-7 items-center justify-center rounded border transition-colors', (sel.textAlign ?? 'left') === value ? 'border-purple-200 bg-purple-100 text-purple-800' : 'border-slate-100 text-slate-500 hover:bg-purple-50')}><Icon size={12} /></button>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <label className="text-[9px] text-slate-400">Letter spacing
                  <input type="number" step="0.1" value={sel.letterSpacing ?? 0} onChange={(e) => updateProp('letterSpacing', +e.target.value || 0)} className="mt-1 w-full rounded-md border border-purple-100 px-1.5 py-1.5 text-[10px] text-slate-700" />
                </label>
                <label className="text-[9px] text-slate-400">Line height
                  <input type="number" min="0.5" max="3" step="0.05" value={sel.lineHeight ?? 1.15} onChange={(e) => updateProp('lineHeight', clamp(+e.target.value || 1.15, 0.5, 3))} className="mt-1 w-full rounded-md border border-purple-100 px-1.5 py-1.5 text-[10px] text-slate-700" />
                </label>
                <label className="text-[9px] text-slate-400">Opacity
                  <input type="number" min="0" max="100" value={Math.round((sel.opacity ?? 1) * 100)} onChange={(e) => updateProp('opacity', clamp(+e.target.value || 0, 0, 100) / 100)} className="mt-1 w-full rounded-md border border-purple-100 px-1.5 py-1.5 text-[10px] text-slate-700" />
                </label>
              </div>
            </section>}
          </> : <div className="mx-4 my-4 rounded-lg border border-purple-100 bg-[#faf8ff] px-4 py-6 text-center">
            <Type size={18} className="mx-auto mb-2 text-purple-300" />
            <p className="text-[10px] font-semibold text-purple-800">Select a field to edit it</p>
            <p className="mt-1 text-[9px] leading-4 text-slate-400">Click a field on the card or in this side list.</p>
          </div>}

          <section className="px-4 py-3 border-b border-purple-100">
            <div className="mb-2 flex items-center gap-2"><Layers size={12} className="text-purple-600" /><h4 className="text-[10px] font-semibold text-slate-700">Layers</h4></div>
            {activeFields.length === 0 ? <p className="text-[10px] text-slate-400">No fields on this side</p> : <div className="space-y-1">
              {[...activeFields].reverse().map((key) => <div key={key} onClick={() => setSelectedElement(key)} className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5', selectedElement === key ? 'border-purple-200 bg-purple-50' : 'border-transparent hover:bg-slate-50')}>
                <span className={cn('min-w-0 flex-1 truncate text-[10px]', selectedElement === key ? 'font-medium text-purple-800' : 'text-slate-600')}>{getFieldLabel(key)}</span>
                <button aria-label={`Remove ${getFieldLabel(key)}`} onClick={(e) => { e.stopPropagation(); removeField(key) }} className="text-slate-300 hover:text-red-500"><X size={11} /></button>
              </div>)}
            </div>}
          </section>

          <section className="px-4 py-3">
            <h4 className="mb-1 text-[10px] font-semibold text-slate-700">Card size</h4>
            <p className="mb-2 text-[9px] text-slate-400">Same for front and back</p>
            <select value={`${cardWidth}x${cardHeight}`} onChange={(e) => {
              const preset = presets.find((item) => `${item.width}x${item.height}` === e.target.value)
              if (preset) { setCardWidth(preset.width); setCardHeight(preset.height) }
            }} className="w-full rounded-md border border-purple-100 bg-white px-2 py-2 text-[10px] text-slate-700 outline-none focus:border-purple-400">
              {presets.map((preset) => <option key={preset.label} value={`${preset.width}x${preset.height}`}>{preset.label}</option>)}
              {!presets.some((preset) => preset.width === cardWidth && preset.height === cardHeight) && <option value={`${cardWidth}x${cardHeight}`}>{cardWidth}×{cardHeight} custom</option>}
            </select>
          </section>
        </aside>
      </div>
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function LayoutBuilderPage() {
  const { selectedOrder, setSelectedOrder } = useOrderSelection()

  return selectedOrder
    ? <LayoutBuilderView order={selectedOrder} onBack={() => setSelectedOrder(null)} />
    : <OrderSelectionView onSelect={setSelectedOrder} />
}
