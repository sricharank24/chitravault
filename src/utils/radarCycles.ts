/**
 * Pay-cycle window maths (anchor day → the day before the next anchor day) and
 * the stored anchor-day preference. `radarLifecycle.ts` buckets items against
 * these windows; the old rolling-horizon mode helpers are no longer used.
 */
import { getDaysUntil } from '../components/documents/expiryStatus'
import { addDaysIso, todayIso } from './cadenceDates'

export type RadarMode = 'rolling' | 'cycle'

const MODE_STORAGE_KEY = 'radar_mode'
export const ANCHOR_STORAGE_KEY = 'radar_anchor_day'
export const DEFAULT_ANCHOR_DAY = 26

export function getStoredRadarMode(): RadarMode {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === 'cycle' ? 'cycle' : 'rolling'
  } catch {
    return 'rolling'
  }
}

export function setStoredRadarMode(mode: RadarMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore — worst case the choice doesn't survive a reload.
  }
}

export function getStoredAnchorDay(): number {
  try {
    const raw = Number(localStorage.getItem(ANCHOR_STORAGE_KEY))
    return raw >= 1 && raw <= 31 ? raw : DEFAULT_ANCHOR_DAY
  } catch {
    return DEFAULT_ANCHOR_DAY
  }
}

export function setStoredAnchorDay(day: number): void {
  try {
    localStorage.setItem(ANCHOR_STORAGE_KEY, String(day))
  } catch {
    // Ignore — worst case the choice doesn't survive a reload.
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate()
}

/** Clamps the anchor day to the last day of a short month (e.g. anchor 31 in February). */
function clampedDate(year: number, monthIndex0: number, day: number): Date {
  return new Date(year, monthIndex0, Math.min(day, daysInMonth(year, monthIndex0)))
}

export interface CycleWindow {
  startIso: string
  endIso: string
}

/** The pay-cycle window (anchor day → next month's anchor day − 1) containing `today`. */
export function getCurrentCycleWindow(anchorDay: number, today = new Date()): CycleWindow {
  const year = today.getFullYear()
  const month = today.getMonth()
  const startsThisMonth = today.getDate() >= Math.min(anchorDay, daysInMonth(year, month))

  const startYear = startsThisMonth ? year : month === 0 ? year - 1 : year
  const startMonth = startsThisMonth ? month : month === 0 ? 11 : month - 1
  const start = clampedDate(startYear, startMonth, anchorDay)

  const endMonth = startMonth === 11 ? 0 : startMonth + 1
  const endYear = startMonth === 11 ? startYear + 1 : startYear
  const end = clampedDate(endYear, endMonth, anchorDay)
  end.setDate(end.getDate() - 1)

  return { startIso: toIso(start), endIso: toIso(end) }
}

export function getNextCycleWindow(anchorDay: number, today = new Date()): CycleWindow {
  const current = getCurrentCycleWindow(anchorDay, today)
  const [y, m, d] = current.endIso.split('-').map(Number)
  return getCurrentCycleWindow(anchorDay, new Date(y, m - 1, d + 1))
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatCycleRange(window: CycleWindow): string {
  const [, sm, sd] = window.startIso.split('-').map(Number)
  const [, em, ed] = window.endIso.split('-').map(Number)
  return `${MONTH_ABBR[sm - 1]} ${sd} – ${MONTH_ABBR[em - 1]} ${ed}`
}

export function ordinalSuffix(n: number): string {
  const j = n % 10
  const k = n % 100
  if (j === 1 && k !== 11) return 'st'
  if (j === 2 && k !== 12) return 'nd'
  if (j === 3 && k !== 13) return 'rd'
  return 'th'
}

export type RadarBucket = 'bucket1' | 'bucket2' | 'later'

export interface BucketDefinition {
  id: RadarBucket
  label: string
}

export function getBucketDefinitions(mode: RadarMode, anchorDay: number): BucketDefinition[] {
  if (mode === 'rolling') {
    return [
      { id: 'bucket1', label: 'NEXT 7 DAYS' },
      { id: 'bucket2', label: 'NEXT 30 DAYS' },
      { id: 'later', label: 'BEYOND 30 DAYS' },
    ]
  }

  return [
    { id: 'bucket1', label: `THIS CYCLE (${formatCycleRange(getCurrentCycleWindow(anchorDay))})` },
    { id: 'bucket2', label: `NEXT CYCLE (${formatCycleRange(getNextCycleWindow(anchorDay))})` },
    { id: 'later', label: 'LATER' },
  ]
}

export function classifyDueDate(dateStr: string, mode: RadarMode, anchorDay: number): RadarBucket {
  if (mode === 'rolling') {
    const days = getDaysUntil(dateStr)
    if (days <= 7) return 'bucket1'
    if (days <= 30) return 'bucket2'
    return 'later'
  }

  const current = getCurrentCycleWindow(anchorDay)
  if (dateStr <= current.endIso) return 'bucket1'
  const next = getNextCycleWindow(anchorDay)
  if (dateStr <= next.endIso) return 'bucket2'
  return 'later'
}

/** The date a snooze/acknowledge on this bucket should expire — i.e. when the horizon it belongs to ends. */
export function getBucketBoundaryIso(bucket: RadarBucket, mode: RadarMode, anchorDay: number): string {
  if (bucket === 'later') return addDaysIso(todayIso(), 365) // no natural boundary — snooze generously
  if (mode === 'rolling') return addDaysIso(todayIso(), bucket === 'bucket1' ? 7 : 30)
  return bucket === 'bucket1' ? getCurrentCycleWindow(anchorDay).endIso : getNextCycleWindow(anchorDay).endIso
}
