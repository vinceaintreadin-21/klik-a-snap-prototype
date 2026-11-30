import { Bell } from 'lucide-react'

export default function InstitutionTopbar() {
  return (
    <header className="fixed left-[var(--sidebar-width)] right-0 top-0 z-10 flex h-[56px] items-center justify-end border-b border-[#e8eaed] bg-white px-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
      <button
        type="button"
        aria-label="Notifications"
        title="Notifications"
        className="flex size-9 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[#e2e8f0] hover:bg-[#f8fafc]"
      >
        <Bell size={16} className="text-[#64748b]" />
      </button>
    </header>
  )
}
