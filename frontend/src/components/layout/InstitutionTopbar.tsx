import { Bell } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import type { InstitutionHeaderAction } from './InstitutionHeaderActionContext'

const PAGE_TITLES: Record<string, string> = {
  '/client/dashboard': 'Dashboard',
  '/client/orders': 'Orders',
  '/client/orders/new': 'New Order',
  '/client/pending-actions': 'Pending Actions',
  '/client/coordinators': 'Coordinators',
  '/client/proofing': 'Proofing',
}

export default function InstitutionTopbar({ action }: { action: InstitutionHeaderAction | null }) {
  const { pathname } = useLocation()
  const title = PAGE_TITLES[pathname] ?? 'Client Workspace'

  return (
    <header className="fixed left-[var(--sidebar-width)] right-0 top-0 z-10 flex h-[56px] items-center justify-between border-b border-[#e8eaed] bg-white px-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:px-6">
      <h1 className="truncate text-[15px] font-semibold text-[#26243a]">{title}</h1>
      <div className="flex items-center gap-2">
        {action && <button type="button" onClick={action.onClick} className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#9637e8] px-3.5 py-2 text-[11px] font-semibold text-white shadow-sm hover:bg-[#8025ce"><span className="text-[15px] leading-none">＋</span>{action.label}</button>}
        <button
          type="button"
          aria-label="Notifications"
          title="Notifications"
          className="flex size-9 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[#e2e8f0] hover:bg-[#f8fafc]"
        >
          <Bell size={16} className="text-[#64748b]" />
        </button>
      </div>
    </header>
  )
}
