/** Track A6: the four Vault Horizons the Schedule dial is split into. Pure, so it is easy to reason about. */
export type HorizonId = 'overdue' | 'd30' | 'd90' | 'd365'

export interface Horizon {
  id: HorizonId
  label: string
  short: string
}

export const HORIZONS: Horizon[] = [
  { id: 'overdue', label: 'Overdue', short: 'OVERDUE' },
  { id: 'd30', label: 'Next 30 Days', short: '30 D' },
  { id: 'd90', label: 'Next 90 Days', short: '90 D' },
  { id: 'd365', label: 'This Year (365 Days)', short: '365 D' },
]

const MS_PER_DAY = 86_400_000

/** Whole calendar days from `now` (local midnight) to a YYYY-MM-DD date. Negative = past. */
export function daysFromToday(iso: string, now: Date = new Date()): number {
  const [y, m, d] = iso.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / MS_PER_DAY)
}

/**
 * overdue: before today. d30: today..30. d90: 31..90. d365: 91..365. Anything later is `beyond`,
 * deliberately not a horizon (reachable only through the "Beyond 365d" pill).
 */
export function horizonOf(days: number): HorizonId | 'beyond' {
  if (days < 0) return 'overdue'
  if (days <= 30) return 'd30'
  if (days <= 90) return 'd90'
  if (days <= 365) return 'd365'
  return 'beyond'
}

/** Segment index (0..3) for a pointer angle in degrees on the upper half circle: 180 = far left, 0 = far right. */
export function segmentForAngle(angleDeg: number): number {
  return Math.min(HORIZONS.length - 1, Math.max(0, Math.floor((180 - angleDeg) / (180 / HORIZONS.length))))
}
