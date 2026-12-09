const STATUS_CFG: Record<string, { bg: string; dot: string; text: string }> = {
  PENDING:    { bg: '#f1f5f9', dot: '#64748b', text: '#475569' },
  PROCESSING: { bg: '#e0f2fe', dot: '#0369a1', text: '#0369a1' },
  PROOFING:   { bg: '#fff7ed', dot: '#c2410c', text: '#c2410c' },
  APPROVED:   { bg: '#dcfce7', dot: '#166534', text: '#166534' },
  PRINTING:   { bg: '#ede9fe', dot: '#6d28d9', text: '#6d28d9' },
  COMPLETED:  { bg: '#dcfce7', dot: '#166534', text: '#166534' },
  CANCELLED:  { bg: '#fee2e2', dot: '#b91c1c', text: '#b91c1c' },
  FAILED:     { bg: '#fee2e2', dot: '#b91c1c', text: '#b91c1c' },
  'NEEDS REVIEW': { bg: '#fef3c7', dot: '#b45309', text: '#92400e' },
  'AWAITING LAYOUT': { bg: '#f1f5f9', dot: '#64748b', text: '#475569' },
}

const AdminOrderStatusBadge = ({ status, compact = false, manualReviewCount = 0, hasLayout }: {
  status: string
  compact?: boolean
  manualReviewCount?: number
  hasLayout?: boolean
}) => {
  const displayStatus = manualReviewCount > 0 && ['PROCESSING', 'PROOFING'].includes(status)
    ? 'NEEDS REVIEW'
    : status === 'PENDING' && hasLayout === false
      ? 'AWAITING LAYOUT'
      : status
  const cfg = STATUS_CFG[displayStatus] ?? STATUS_CFG['PENDING']
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold whitespace-nowrap ${compact ? 'gap-1 px-1.5 py-0.5 text-[7px]' : 'gap-1.5 px-2.5 py-1 text-[12px]'}`}
      style={{ background: cfg.bg, color: cfg.text }}
    >
      <span className={`${compact ? 'h-1 w-1' : 'h-1.5 w-1.5'} shrink-0 rounded-full`} style={{ background: cfg.dot }} />
      {displayStatus}
    </span>
  )
}

export default AdminOrderStatusBadge
export { STATUS_CFG }
