import { StatusBadge } from '../ui/StatusBadge'
import { EXPIRY_STATUS_LABELS, EXPIRY_TO_STATUS_TYPE, getExpiryStatus } from './expiryStatus'

interface ExpiryBadgeProps {
  expiryDate: string | null
}

export function ExpiryBadge({ expiryDate }: ExpiryBadgeProps) {
  const status = getExpiryStatus(expiryDate)

  return (
    <StatusBadge status={EXPIRY_TO_STATUS_TYPE[status]} label={EXPIRY_STATUS_LABELS[status]} />
  )
}
