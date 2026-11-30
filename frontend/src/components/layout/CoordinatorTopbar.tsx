import { Bell } from 'lucide-react'
import QueueBitsLogo from '../shared/QueueBitsLogo'

export default function CoordinatorTopbar() {
  return (
    <header className="fixed left-0 right-0 top-0 z-10 flex h-[56px] items-center justify-between border-b border-[#e8eaed] bg-white px-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] md:left-[var(--sidebar-width)] md:px-6">
      <div className="flex items-center gap-2 md:hidden">
        <QueueBitsLogo className="size-7 shrink-0" />
        <span className="text-[13px] font-bold text-[#0b1c30]">Photo Day</span>
      </div>
      <div className="hidden md:block" />
      <button
        type="button"
        aria-label="Notifications"
        title="Notifications"
        className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-[#f8fafc]"
      >
        <Bell size={15} className="text-[#64748b]" />
      </button>
    </header>
  )
}
