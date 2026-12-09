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
    <header className="fixed left-[var(--sidebar-width)] right-0 top-0 z-10 flex h-[56px] items-center justify-between border-b border-gray-100 bg-white px-4 shadow-sm sm:px-6">
      <h1 className="truncate text-base font-semibold text-[var(--text-h)]">{title}</h1>
      <div className="flex items-center gap-2">
        {action && <button type="button" onClick={action.onClick} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"><span className="text-base leading-none">＋</span>{action.label}</button>}
        <button
          type="button"
          aria-label="Notifications"
          title="Notifications"
          className="flex size-9 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[var(--border)] hover:bg-blue-50"
        >
          <Bell size={16} className="text-[var(--text)]" />
        </button>
      </div>
    </header>
  )
}
