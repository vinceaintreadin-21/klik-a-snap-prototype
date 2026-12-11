import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import api from '../utils/api'

export interface CoordinatorOrder {
    id: number
    school_name: string
    batch_name: string
    student_count: number
    status: string
    created_at?: string
    quick_add_fields?: Array<{ key: string; label: string }>
}

interface CoordinatorOrderContextValue {
    orders: CoordinatorOrder[]
    activeOrder: CoordinatorOrder | null
    activeOrderId: number | null
    setActiveOrderId: (orderId: number) => void
    loadingOrders: boolean
}

const STORAGE_KEY = 'queuebits_coordinator_active_order'
const CoordinatorOrderContext = createContext<CoordinatorOrderContextValue | null>(null)

export function CoordinatorOrderProvider({ children }: { children: ReactNode }) {
    const [orders, setOrders] = useState<CoordinatorOrder[]>([])
    const [activeOrderId, setActiveOrderIdState] = useState<number | null>(null)
    const [loadingOrders, setLoadingOrders] = useState(true)

    useEffect(() => {
        let mounted = true
        api.get('/coordinator/orders/')
            .then((response) => {
                if (!mounted || !Array.isArray(response.data)) return
                const nextOrders = response.data as CoordinatorOrder[]
                setOrders(nextOrders)
                const savedId = Number(localStorage.getItem(STORAGE_KEY))
                const nextId = nextOrders.some((order) => order.id === savedId)
                    ? savedId
                    : nextOrders[0]?.id ?? null
                setActiveOrderIdState(nextId)
            })
            .catch(() => {
                if (mounted) setOrders([])
            })
            .finally(() => {
                if (mounted) setLoadingOrders(false)
            })

        return () => { mounted = false }
    }, [])

    const setActiveOrderId = useCallback((orderId: number) => {
        setActiveOrderIdState(orderId)
        localStorage.setItem(STORAGE_KEY, String(orderId))
    }, [])

    const activeOrder = orders.find((order) => order.id === activeOrderId) ?? null
    const value = useMemo(() => ({ orders, activeOrder, activeOrderId, setActiveOrderId, loadingOrders }), [orders, activeOrder, activeOrderId, setActiveOrderId, loadingOrders])

    return <CoordinatorOrderContext.Provider value={value}>{children}</CoordinatorOrderContext.Provider>
}

export function useCoordinatorOrders() {
    const context = useContext(CoordinatorOrderContext)
    if (!context) throw new Error('useCoordinatorOrders must be used inside CoordinatorOrderProvider')
    return context
}
