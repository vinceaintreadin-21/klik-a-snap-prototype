import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Edit3, Mail, MapPin, Phone, UserRound, X } from 'lucide-react'
import { useInstitutionDetail, useInstitutionOrders, useUpdateInstitution } from '../../hooks/useInstitutions'
import type { InstitutionDetail } from '../../hooks/useInstitutions'
import { cn } from '../../lib/utils'

const PAGE_SIZE = 5

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function statusStyle(status: string) {
  const config: Record<string, string> = {
    ACTIVE: 'bg-emerald-100 text-emerald-800',
    INACTIVE: 'bg-slate-100 text-slate-700',
    SUSPENDED: 'bg-amber-100 text-amber-800',
    DEACTIVATED: 'bg-rose-100 text-rose-800',
    PENDING: 'bg-slate-100 text-slate-700',
    PROCESSING: 'bg-purple-100 text-purple-800',
    PROOFING: 'bg-amber-100 text-amber-800',
    APPROVED: 'bg-emerald-100 text-emerald-800',
    PRINTING: 'bg-orange-100 text-orange-800',
    COMPLETED: 'bg-emerald-100 text-emerald-800',
    CANCELLED: 'bg-rose-100 text-rose-800',
    FAILED: 'bg-rose-100 text-rose-800',
  }
  return config[status] ?? 'bg-slate-100 text-slate-700'
}

function EditClientModal({
  client,
  saving,
  error,
  onClose,
  onSave,
}: {
  client: InstitutionDetail
  saving: boolean
  error: string | null
  onClose: () => void
  onSave: (values: Pick<InstitutionDetail, 'name' | 'address' | 'contact_person' | 'contact_email' | 'contact_phone'>) => Promise<void>
}) {
  const [values, setValues] = useState({
    name: client.name,
    address: client.address,
    contact_person: client.contact_person,
    contact_email: client.contact_email,
    contact_phone: client.contact_phone,
  })
  const update = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: value }))
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void onSave(values)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Close edit client details" className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-xl space-y-4 rounded-2xl border border-purple-100 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-wide text-purple-700">Client profile</p><h2 className="mt-1 text-xl font-bold text-slate-900">Edit Details</h2></div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={17} /></button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-600 sm:col-span-2">Client name<input required value={values.name} onChange={(event) => update('name', event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600">Contact person<input required value={values.contact_person} onChange={(event) => update('contact_person', event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600">Client Admin email<input required type="email" value={values.contact_email} onChange={(event) => update('contact_email', event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600">Phone<input value={values.contact_phone} onChange={(event) => update('contact_phone', event.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100" /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-600 sm:col-span-2">Address<textarea rows={2} value={values.address} onChange={(event) => update('address', event.target.value)} className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100" /></label>
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-purple-100 pt-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:cursor-wait disabled:opacity-60">{saving ? 'Saving…' : 'Save Details'}</button>
        </div>
      </form>
    </div>
  )
}

export default function AdminClientDetail() {
  const { id: idParam } = useParams()
  const id = Number(idParam)
  const navigate = useNavigate()
  const { institution, loading, error, refetch } = useInstitutionDetail(id)
  const { orders, loading: ordersLoading, error: ordersError } = useInstitutionOrders(id)
  const updater = useUpdateInstitution()
  const [editing, setEditing] = useState(false)
  const [page, setPage] = useState(1)

  const pageCount = Math.max(1, Math.ceil(orders.length / PAGE_SIZE))
  const visibleOrders = useMemo(() => orders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [orders, page])

  const saveDetails = async (values: Pick<InstitutionDetail, 'name' | 'address' | 'contact_person' | 'contact_email' | 'contact_phone'>) => {
    const result = await updater.updateInstitution(id, values)
    if (result) {
      await refetch()
      setEditing(false)
    }
  }

  if (loading) return <div className="rounded-xl border border-purple-100 bg-white p-12 text-center text-sm text-slate-500">Loading client details…</div>
  if (error || !institution) return (
    <div className="space-y-4">
      <Link to="/admin/institutions" className="inline-flex items-center gap-2 text-sm font-semibold text-purple-700 hover:text-purple-900"><ArrowLeft size={15} />Clients</Link>
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">{error || 'Client not found.'}</div>
    </div>
  )

  const status = institution.status.toLowerCase()
  const countText = `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}`

  return (
    <div className="space-y-5 text-slate-800">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500"><Link to="/admin/institutions" className="font-semibold text-purple-700 hover:text-purple-900">Clients</Link><span className="px-2 text-slate-300">›</span>{institution.name}</nav>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-purple-100 text-lg font-bold text-purple-700">
            {institution.logo_url ? <img src={institution.logo_url} alt={`${institution.name} logo`} className="h-full w-full object-cover" /> : institution.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold tracking-tight text-slate-900">{institution.name}</h1><span className={cn('rounded-full px-2.5 py-1 text-xs font-bold capitalize', statusStyle(institution.status))}>{status}</span></div>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500"><MapPin size={14} />{institution.address || 'Address not provided'} · Client since {formatDate(institution.created_at)}</p>
          </div>
        </div>
        <button type="button" onClick={() => { updater.clearError(); setEditing(true) }} className="inline-flex items-center gap-2 rounded-lg border border-purple-300 bg-white px-4 py-2.5 text-sm font-semibold text-purple-800 hover:bg-purple-50"><Edit3 size={15} />Edit Details</button>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.5fr)]">
        <section className="rounded-xl border border-purple-200 bg-white p-5 shadow-sm">
          <h2 className="border-b-2 border-purple-100 pb-3 text-lg font-bold text-slate-900">Client Admin</h2>
          <dl className="divide-y divide-purple-50">
            <div className="flex items-center justify-between gap-3 py-3 text-sm"><dt className="text-slate-500">Contact person</dt><dd className="text-right font-semibold text-slate-800">{institution.contact_person}</dd></div>
            <div className="flex items-center justify-between gap-3 py-3 text-sm"><dt className="flex items-center gap-1.5 text-slate-500"><UserRound size={13} />Username</dt><dd className="text-right font-semibold text-slate-800">{institution.client_admin.username}</dd></div>
            <div className="flex items-center justify-between gap-3 py-3 text-sm"><dt className="flex items-center gap-1.5 text-slate-500"><Mail size={13} />Email</dt><dd className="max-w-[60%] truncate text-right font-semibold text-slate-800">{institution.client_admin.email}</dd></div>
            <div className="flex items-center justify-between gap-3 py-3 text-sm"><dt className="flex items-center gap-1.5 text-slate-500"><Phone size={13} />Phone</dt><dd className="text-right font-semibold text-slate-800">{institution.contact_phone || '—'}</dd></div>
          </dl>
          <div className="mt-1 flex items-center justify-between border-t border-purple-100 pt-3 text-xs"><span className="text-slate-500">Account status</span><span className={cn('rounded-full px-2 py-1 font-bold', institution.client_admin.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{institution.client_admin.is_active ? 'Active' : 'Inactive'}</span></div>
        </section>

        <section className="overflow-hidden rounded-xl border border-purple-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 px-5 py-4"><div><h2 className="text-lg font-bold text-slate-900">Orders</h2><p className="mt-0.5 text-xs text-slate-500">{countText} for this client</p></div><span className="rounded-full bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-800">{orders.length}</span></div>
          {ordersError ? <p role="alert" className="p-5 text-sm text-rose-700">{ordersError}</p> : ordersLoading ? <p className="p-8 text-center text-sm text-slate-500">Loading orders…</p> : orders.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">This client has no orders yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead className="bg-purple-50 text-[10px] font-bold uppercase tracking-wider text-purple-800"><tr>{['Order', 'Batch', 'Status', 'Subjects', 'Created', 'Action'].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead>
                <tbody className="divide-y divide-purple-50">{visibleOrders.map((order) => <tr key={order.id} className="hover:bg-purple-50/40">
                  <td className="whitespace-nowrap px-3 py-3 text-xs font-bold text-purple-700">#{order.id}</td>
                  <td className="max-w-[220px] px-3 py-3"><p className="truncate text-xs font-semibold text-slate-800">{order.batch_name}</p><p className="truncate text-[11px] text-slate-500">{order.school_name}</p></td>
                  <td className="px-3 py-3"><span className={cn('rounded-full px-2 py-1 text-[10px] font-bold uppercase', statusStyle(order.status))}>{order.status.replaceAll('_', ' ')}</span></td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{order.student_count.toLocaleString()}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{formatDate(order.created_at)}</td>
                  <td className="px-3 py-3"><button type="button" onClick={() => navigate('/admin/orders')} className="whitespace-nowrap rounded-lg border border-purple-200 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-50">View Order</button></td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-purple-100 px-5 py-3 text-xs text-slate-500">
            <span>Showing {orders.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, orders.length)} of {orders.length} orders</span>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-md border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft size={14} /></button>
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} className={cn('min-w-8 rounded-md border px-2.5 py-1.5', page === number ? 'border-purple-600 bg-purple-600 font-semibold text-white' : 'border-slate-200 text-slate-600 hover:bg-purple-50')}>{number}</button>)}
              <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="rounded-md border border-slate-200 p-2 disabled:opacity-40"><ChevronRight size={14} /></button>
            </div>
          </div>
        </section>
      </div>

      {editing && <EditClientModal client={institution} saving={updater.loading} error={updater.error} onClose={() => setEditing(false)} onSave={saveDetails} />}
    </div>
  )
}
