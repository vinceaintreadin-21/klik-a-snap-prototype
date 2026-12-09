import { useState, useEffect, useMemo, useCallback } from "react"
import api from "../utils/api"

// -- Types

export interface ProcessingLog {
    id: string
    order_id: number 
    level: string 
    message: string 
    details: Record<string, unknown> | null
    fail_reason: string
    photo: string
    photo_url: string
    created_at: string 
    created_by: string | null 
}

interface ProcessingLogResponse {
    logs: ProcessingLog[]
    count: number
    page: number
    page_size: number
    total_pages: number
    summary: { total: number; info: number; warning: number; error: number }
    fail_reasons: string[]
}

interface ErrorLog extends ProcessingLog {
    order_name: string
}

export interface AuditLog {
    id: number 
    admin_user: string | null 
    action: string 
    target_model: string
    target_id: number 
    details: Record<string, unknown> | null
    created_at: string
}

interface PaginatedAuditLogResponse {
    logs: AuditLog[]
    count: number
    page: number
    page_size: number
    total_pages: number
    available_actions: string[]
    available_admins: string[]
}

interface ProcessingLogFilters {
    order_id?: string 
    level?: string 
    fail_reason?: string
    search?: string
    date_from?: string
    date_to?: string
    page?: number
    page_size?: number
}

interface AuditLogFilters {
    admin_user?: string 
    action?: string 
    target_model?: string 
    date_from?: string 
    date_to?: string 
    search?: string
    page?: number
    page_size?: number
}

export const useProcessingLogs = (filters?: ProcessingLogFilters) => {
    const [data, setData] = useState<ProcessingLog[]>([])
    const [count, setCount] = useState(0)
    const [totalPages, setTotalPages] = useState(1)
    const [summary, setSummary] = useState({ total: 0, info: 0, warning: 0, error: 0 })
    const [failReasons, setFailReasons] = useState<string[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const filtersKey = JSON.stringify(filters ?? {})
    const parsedFilters = useMemo(() => JSON.parse(filtersKey) as ProcessingLogFilters, [filtersKey])

    const fetchProcessingLogs = useCallback(async () => {
        setLoading(true)
        setError(null)

        try {
            const res = await api.get<ProcessingLogResponse>('/admin/logs/processing/', {
                params: parsedFilters
            })
            setData(res.data.logs ?? [])
            setCount(res.data.count ?? 0)
            setTotalPages(res.data.total_pages ?? 1)
            setSummary(res.data.summary ?? { total: 0, info: 0, warning: 0, error: 0 })
            setFailReasons(res.data.fail_reasons ?? [])
        } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to fetch processing logs')
        } finally {
            setLoading(false)
        }
    }, [parsedFilters])

    const fetchAllProcessingLogs = useCallback(async () => {
        const all: ProcessingLog[] = []
        let page = 1
        let totalPagesForExport = 1
        do {
            const res = await api.get<ProcessingLogResponse>('/admin/logs/processing/', {
                params: { ...parsedFilters, page, page_size: 100 },
            })
            all.push(...(res.data.logs ?? []))
            totalPagesForExport = res.data.total_pages ?? 1
            page += 1
        } while (page <= totalPagesForExport)
        return all
    }, [parsedFilters])

    useEffect(() => {
        fetchProcessingLogs()
    }, [fetchProcessingLogs])

    return {
        data, count, totalPages, summary, failReasons, loading, error,
        refetch: fetchProcessingLogs,
        fetchAll: fetchAllProcessingLogs,
    }
}

export const useErrorLogs = (filters?: ProcessingLogFilters) => {
    const [data, setData] = useState<ErrorLog[]>([])
    const [errorCount, setErrorCount] = useState(0)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const fetchErrorLogs = async () => {
        setLoading(true)
        setError(null)

        try {
            const res = await api.get('/admin/logs/errors/', {
                params: filters
            })
            setData(res.data.logs)
            setErrorCount(res.data.error_count)
        } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to fetch error logs')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        fetchErrorLogs()
    }, [])

    return {
        data, errorCount, loading, error, refetch: fetchErrorLogs
    }
}

export const useAuditLogs = (filters?: AuditLogFilters) => {
    const [data, setData] = useState<AuditLog[]>([])
    const [count, setCount] = useState(0)
    const [totalPages, setTotalPages] = useState(1)
    const [availableActions, setAvailableActions] = useState<string[]>([])
    const [availableAdmins, setAvailableAdmins] = useState<string[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const filtersKey = JSON.stringify(filters ?? {})
    const parsedFilters = useMemo(() => JSON.parse(filtersKey) as AuditLogFilters, [filtersKey])

    const fetchAuditLogs = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const res = await api.get<PaginatedAuditLogResponse>('/admin/logs/audit/', {
                params: parsedFilters
            })
            setData(res.data.logs ?? [])
            setCount(res.data.count ?? 0)
            setTotalPages(res.data.total_pages ?? 1)
            setAvailableActions(res.data.available_actions ?? [])
            setAvailableAdmins(res.data.available_admins ?? [])
        } catch (err: any) {
            setError(err.response?.data?.error || 'Failed to fetch audit logs')
        } finally {
            setLoading(false)
        }
    }, [parsedFilters])

    const fetchAllAuditLogs = useCallback(async () => {
        const all: AuditLog[] = []
        let page = 1
        let totalPagesForExport = 1
        do {
            const res = await api.get<PaginatedAuditLogResponse>('/admin/logs/audit/', {
                params: { ...parsedFilters, page, page_size: 100 },
            })
            all.push(...(res.data.logs ?? []))
            totalPagesForExport = res.data.total_pages ?? 1
            page += 1
        } while (page <= totalPagesForExport)
        return all
    }, [parsedFilters])

    useEffect(() => {
        fetchAuditLogs()
    }, [fetchAuditLogs])

    return {
        data, count, totalPages, availableActions, availableAdmins, loading, error,
        refetch: fetchAuditLogs,
        fetchAll: fetchAllAuditLogs,
    }
}
