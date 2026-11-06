import { getCurrentCycleWindow, getNextCycleWindow } from './radarCycles'

export type CycleBucket = 'THIS_CYCLE' | 'NEXT_CYCLE' | 'DORMANT_FUTURE'

export interface RecurringItem {
  id: string
  title: string
  amount: number
  frequencyMonths: number // 1 (Monthly), 3 (Quarterly), 6 (Half-Yearly), 12 (Annual)
  leadTimeDays?: number // Defaults: 30 for 1M, 60 for 6M/12M
  nextDueDate: string // ISO 'YYYY-MM-DD'
  lastPaidDate?: string
  isCompletedForCycle?: boolean
  category?: string
  type?: 'OUTGO' | 'INCOMING'
}

const DAY_MS = 1000 * 60 * 60 * 24

/**
 * Parses 'YYYY-MM-DD' into a local-midnight Date. `new Date('YYYY-MM-DD')` would
 * parse as UTC midnight, which reads back as the previous day in any timezone
 * west of UTC.
 */
function parseLocalDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function toLocalIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Decides which Radar horizon a recurring item belongs in on the given day.
 *
 * With an `anchorDay` the cycles are pay cycles (e.g. Oct 26 – Nov 25) rather
 * than calendar months; without one they fall back to calendar months.
 */
export function resolveRadarBucket(item: RecurringItem, referenceDate: Date = new Date(), anchorDay?: number): CycleBucket {
  // Normalize both sides to local midnight for clean day diffs.
  const refMidnight = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate())
  const dueMidnight = parseLocalDate(item.nextDueDate)
  const diffDays = Math.round((dueMidnight.getTime() - refMidnight.getTime()) / DAY_MS)
  const dueIso = toLocalIso(dueMidnight)

  const lastDayOfMonth = (monthsAhead: number) =>
    toLocalIso(new Date(refMidnight.getFullYear(), refMidnight.getMonth() + monthsAhead + 1, 0))
  const thisCycleEnd = anchorDay ? getCurrentCycleWindow(anchorDay, refMidnight).endIso : lastDayOfMonth(0)
  const nextCycleEnd = anchorDay ? getNextCycleWindow(anchorDay, refMidnight).endIso : lastDayOfMonth(1)

  // Rule 1: past-due or due within the current cycle, and not yet handled => THIS_CYCLE.
  if (dueIso <= thisCycleEnd && !item.isCompletedForCycle) {
    return 'THIS_CYCLE'
  }

  // Rule 2: due within the next cycle.
  const isNextCycle = dueIso > thisCycleEnd && dueIso <= nextCycleEnd

  // Rule 3: inside the lead-time window (default 60d for >= 6M, 30d otherwise).
  const leadLimit = item.leadTimeDays ?? (item.frequencyMonths >= 6 ? 60 : 30)
  if ((isNextCycle || diffDays <= leadLimit) && diffDays > 0) {
    return 'NEXT_CYCLE'
  }

  return 'DORMANT_FUTURE'
}

/**
 * Moves a due date forward by the item's frequency (monthly if unset). Clamps
 * to the target month's last day so a 31st doesn't spill into the following
 * month (Jan 31 + 1M = Feb 28, not Mar 3). Pass the item's original
 * day-of-month as `anchorDay` and the clamp never sticks: Feb 28 advances to
 * Mar 31, not Mar 28.
 */
export function advanceRecurringDueDate(currentDueDateStr: string, frequencyMonths: number, anchorDay?: number): string {
  const current = parseLocalDate(currentDueDateStr)
  const targetFirst = new Date(current.getFullYear(), current.getMonth() + (frequencyMonths || 1), 1)
  const lastDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate()
  targetFirst.setDate(Math.min(anchorDay ?? current.getDate(), lastDay))
  return toLocalIso(targetFirst)
}
