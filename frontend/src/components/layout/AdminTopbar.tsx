import { Bell } from 'lucide-react'

export default function AdminTopbar() {
  return (
    <header className="fixed left-[var(--sidebar-width)] right-0 top-0 z-10 flex h-[60px] items-center justify-between border-b border-gray-100 bg-white px-8 shadow-sm">
      <h2 className="text-[15px] font-semibold leading-none text-gray-900">Operations Dashboard</h2>
      <button
        type="button"
        aria-label="Notifications"
        title="Notifications"
        className="relative flex size-9 items-center justify-center rounded-xl border border-gray-100 text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700"
      >
        <Bell size={16} />
        <span className="absolute right-1.5 top-1.5 size-2 rounded-full border border-white bg-red-500" />
      </button>
    </header>
  )
}
