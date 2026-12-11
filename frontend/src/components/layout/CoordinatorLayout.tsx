import { type ReactNode, useState } from 'react'
import CoordinatorSidebar from './CoordinatorSidebar'
import CoordinatorTopbar from './CoordinatorTopbar'
import CoordinatorBottomNav from './CoordinatorBottomNav'
import { CoordinatorOrderProvider, useCoordinatorOrders } from '../../context/CoordinatorOrderContext'

export default function CoordinatorLayout({ children }: { children: ReactNode }) {
    const [collapsed, setCollapsed] = useState(false)
    const sidebarWidthClass = collapsed ? 'md:[--sidebar-width:64px]' : ''

    return (
        <CoordinatorOrderProvider>
            <CoordinatorShell collapsed={collapsed} onToggle={() => setCollapsed((previous) => !previous)} sidebarWidthClass={sidebarWidthClass}>
                {children}
            </CoordinatorShell>
        </CoordinatorOrderProvider>
    )
}

function CoordinatorShell({ children, collapsed, onToggle, sidebarWidthClass }: { children: ReactNode; collapsed: boolean; onToggle: () => void; sidebarWidthClass: string }) {
    const { activeOrder } = useCoordinatorOrders()

    return (
        <div className={`min-h-screen bg-blue-50 [--sidebar-width:200px] ${sidebarWidthClass}`}>
            <CoordinatorSidebar activeOrder={activeOrder} collapsed={collapsed} onToggle={onToggle} />
            <CoordinatorTopbar />
            <main className="min-h-screen pb-[72px] pt-[56px] md:ml-[var(--sidebar-width)] md:pb-0">
                {children}
            </main>
            <CoordinatorBottomNav />
        </div>
    )
}
