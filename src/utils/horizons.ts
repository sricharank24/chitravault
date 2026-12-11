import { getCurrentCycleWindow, getNextCycleWindow, formatCycleRange } from './radarCycles'

/**
 * Track A6: the four Vault Horizons of the Schedule dial, anchored to the household's Billing Cycle Start Day.
 * overdue: strictly before today. current: today through the end of the active cycle. next: the following cycle.
 * year: the rest of the calendar year of the next cycle's end. Anything later is `beyond` and not listed.
 */
export type HorizonId = 'overdue' | 'current' | 'next' | 'year'

export interface Horizon {
  id: HorizonId
  label: string
}

export const HORIZONS: Horizon[] = [
  { id: 'overdue', label: 'Overdue' },
  { id: 'current', label: 'Current Cycle' },
  { id: 'next', label: 'Next Cycle' },
  { id: 'year', label: 'This Year' },
]

export interface HorizonWindows {
  todayIso: string
  currentStart: string
  currentEnd: string
  nextStart: string
  nextEnd: string
  yearStart: string
  yearEnd: string
}

const dayAfter = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number)
  const next = new Date(y, m - 1, d + 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

export function buildWindows(anchorDay: number, today: Date = new Date()): HorizonWindows {
  const current = getCurrentCycleWindow(anchorDay, today)
  const next = getNextCycleWindow(anchorDay, today)
  // Dec 31 of the year the next cycle ends in: once that cycle runs into January, "this year" is the upcoming year.
  const yearEnd = `${next.endIso.slice(0, 4)}-12-31`
  return {
    todayIso: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    currentStart: current.startIso,
    currentEnd: current.endIso,
    nextStart: next.startIso,
    nextEnd: next.endIso,
    yearStart: dayAfter(next.endIso),
    yearEnd,
  }
}

export function horizonOf(dueIso: string, w: HorizonWindows): HorizonId | 'beyond' {
  if (dueIso < w.todayIso) return 'overdue'
  if (dueIso <= w.currentEnd) return 'current'
  if (dueIso <= w.nextEnd) return 'next'
  if (dueIso <= w.yearEnd) return 'year'
  return 'beyond'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`

/** The date window shown under a horizon's count, e.g. "Nov 26 – Dec 25". */
export function windowLabel(id: HorizonId, w: HorizonWindows): string {
  switch (id) {
    case 'overdue':
      return `Before ${short(w.todayIso)}`
    case 'current':
      return formatCycleRange({ startIso: w.currentStart, endIso: w.currentEnd })
    case 'next':
      return formatCycleRange({ startIso: w.nextStart, endIso: w.nextEnd })
    case 'year':
      return `${short(w.yearStart)} – ${short(w.yearEnd)}`
  }
}

/** Segment index (0..3) for a pointer angle in degrees on the upper half circle: 180 = far left, 0 = far right. */
export function segmentForAngle(angleDeg: number): number {
  return Math.min(HORIZONS.length - 1, Math.max(0, Math.floor((180 - angleDeg) / (180 / HORIZONS.length))))
}
