import CollapsibleSidebar, { type SidebarToggleProps } from './CollapsibleSidebar'
import { useNavigate, useLocation } from 'react-router-dom'
import { useOrders } from '../../context/OrderContext'
import {
    LayoutDashboard, Search, Users, UserPlus, CheckSquare,
} from 'lucide-react'
import SidebarNavButton from './SidebarNavButton'
import { cn } from '../../lib/utils'
import { useCoordinatorOrders, type CoordinatorOrder } from '../../context/CoordinatorOrderContext'

interface NavItem {
    key: string
    icon: React.ElementType
    label: string
    path: string
}

const NAV_ITEMS: NavItem[] = [
    { key: 'dashboard', icon: LayoutDashboard, label: 'Dashboard', path: '/coordinator/dashboard' },
    { key: 'lookup', icon: Search, label: 'Subject Lookup', path: '/coordinator/lookup' },
    { key: 'students', icon: Users, label: 'Subjects', path: '/coordinator/students' },
    { key: 'quick-add', icon: UserPlus, label: 'Quick Add', path: '/coordinator/quick-add' },
    { key: 'proofing', icon: CheckSquare, label: 'Proofing', path: '/coordinator/proofing' },
]

interface CoordinatorSidebarProps extends SidebarToggleProps {
    activeOrder: CoordinatorOrder | null
}

export default function CoordinatorSidebar({ activeOrder, ...toggleProps }: CoordinatorSidebarProps) {
    const navigate = useNavigate()
    const location = useLocation()
    const { clearOrders } = useOrders()
    const { orders, activeOrderId, setActiveOrderId } = useCoordinatorOrders()

    const isActive = (path: string) =>
        location.pathname === path ||
        (path !== '/coordinator/dashboard' && location.pathname.startsWith(path))

    return (
        <CollapsibleSidebar
            {...toggleProps}
            brand="QueueBits"
            role="Coordinator"
            avatarClassName="bg-[#7e22ce]"
            onLogout={clearOrders}
            desktopOnly
        >
            {/* Active batch badge */}
            <div className={cn('mx-3 mb-1 mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3', toggleProps.collapsed && 'md:hidden')}>
                <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-blue-800">Active order</span>
                    {activeOrder && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-blue-800">#{activeOrder.id}</span>}
                </div>
                <div className="truncate text-xs font-semibold leading-tight text-[var(--text-h)]">{activeOrder?.school_name ?? 'No assigned orders'}</div>
                <div className="mt-0.5 truncate text-[10px] text-[var(--text)]">{activeOrder?.batch_name ?? 'An assigned order will appear here'}</div>
                <label className="mt-2 block">
                    <span className="mb-1 block text-[10px] font-semibold text-[var(--text)]">Change order</span>
                    <select aria-label="Change active order" value={activeOrderId ?? ''} disabled={orders.length <= 1} onChange={(event) => setActiveOrderId(Number(event.target.value))} className="h-8 w-full rounded-md border border-blue-200 bg-white px-2 text-[11px] font-semibold text-blue-800 outline-none focus:border-blue-500 disabled:cursor-default disabled:opacity-70">
                        {orders.length === 0 ? <option value="">No assigned orders</option> : orders.map((order) => <option key={order.id} value={order.id}>#{order.id} · {order.school_name} · {order.batch_name}</option>)}
                    </select>
                </label>
            </div>

            {/* Nav */}
            <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                    const active = isActive(item.path)
                    return (
                        <SidebarNavButton
                            key={item.key}
                            collapsed={toggleProps.collapsed}
                            label={item.label}
                            aria-current={active ? 'page' : undefined}
                            onClick={() => navigate(item.path)}
                            className={cn(
                                'gap-2.5 px-3 py-2.5 rounded-lg text-[13px] transition-all duration-150',
                                active
                                    ? 'bg-[#f3e8ff] text-[#7e22ce] font-semibold'
                                    : 'text-[#64748b] hover:bg-[#f8fafc] font-normal'
                            )}>
                            {active && (
                                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-[#7e22ce] rounded-full" />
                            )}
                            <item.icon
                                size={15}
                                className={cn('shrink-0', active ? 'text-[#7e22ce]' : 'text-[#9ba3af]')}
                            />
                        </SidebarNavButton>
                    )
                })}
            </nav>
        </CollapsibleSidebar>
    )
}
