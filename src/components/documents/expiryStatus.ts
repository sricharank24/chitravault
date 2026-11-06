import type { StatusType } from '../ui/StatusBadge'

export type ExpiryStatus = 'expired' | 'expiring-soon' | 'valid' | 'none'

const EXPIRING_SOON_WINDOW_DAYS = 30

/** Whole days between today and a YYYY-MM-DD date string — negative once it's in the past. */
export function getDaysUntil(dateStr: string): number {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(dateStr)
  target.setHours(0, 0, 0, 0)

  const msPerDay = 1000 * 60 * 60 * 24
  return Math.round((target.getTime() - today.getTime()) / msPerDay)
}

/** Classifies a document's expiry state relative to today. */
export function getExpiryStatus(expiryDate: string | null): ExpiryStatus {
  if (!expiryDate) return 'none'

  const daysUntilExpiry = getDaysUntil(expiryDate)

  if (daysUntilExpiry < 0) return 'expired'
  if (daysUntilExpiry <= EXPIRING_SOON_WINDOW_DAYS) return 'expiring-soon'
  return 'valid'
}

export const EXPIRY_STATUS_LABELS: Record<ExpiryStatus, string> = {
  expired: 'Expired',
  'expiring-soon': 'Expiring Soon',
  valid: 'Valid',
  none: 'No Expiry',
}

/** Maps an expiry classification onto the shared StatusBadge visual variant. */
export const EXPIRY_TO_STATUS_TYPE: Record<ExpiryStatus, StatusType> = {
  expired: 'expired',
  'expiring-soon': 'expiring',
  valid: 'valid',
  none: 'neutral',
}
