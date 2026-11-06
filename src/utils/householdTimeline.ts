import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord } from '../types/household'
import { addMonthsIso } from './cadenceDates'
import { getLifeStage } from './readinessEngine'

/** Like legacy identity documents, a passport / licence starts surfacing this many months before it actually expires. */
export const IDENTITY_LEAD_MONTHS = 9
const URGENT_WITHIN_DAYS = 30
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** `renewal`: a child's passport inside its renewal window. `urgent`: vehicle PUC / insurance due within 30 days or already past due. */
export type TimelineBadge = 'renewal' | 'urgent' | null

export interface HouseholdTimelineItem {
  /** Stable key for the Radar list. */
  id: string
  /** The household record this came from (opens in the Record drawer). */
  recordId: string
  ownerId: string
  ownerName: string
  category: HouseholdCategory
  subType: string
  /** e.g. "Passport Expiry (Ria)". */
  title: string
  /** The real expiry date shown on the row. */
  expiryDate: string
  /** The date the Radar buckets by: the expiry, brought forward for identity papers. */
  classificationDate: string
  badge: TimelineBadge
}

function isValidIsoDate(iso: string | undefined): iso is string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

function daysUntil(iso: string, now: Date): number {
  const [y, m, d] = iso.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / MS_PER_DAY)
}

const isVehicleCompliance = (record: HouseholdRecord) =>
  record.subType === 'puc' || record.subType.includes('insurance') || (record.category === 'vehicles' && /insur/i.test(record.title))

/**
 * Turns household records that carry an expiry date into Radar timeline items,
 * with the owner's name resolved. Pure: reads its inputs, writes nothing.
 */
export function buildHouseholdTimeline(
  records: HouseholdRecord[],
  members: HouseholdMember[],
  assets: HouseholdAsset[],
  now: Date = new Date(),
): HouseholdTimelineItem[] {
  const memberById = new Map(members.map((m) => [m.id, m]))
  const assetById = new Map(assets.map((a) => [a.id, a]))

  const items: HouseholdTimelineItem[] = []
  for (const record of records) {
    if (!isValidIsoDate(record.expiryDate)) continue

    const member = memberById.get(record.ownerId)
    const ownerName = member?.name ?? assetById.get(record.ownerId)?.name ?? 'Unassigned'
    const days = daysUntil(record.expiryDate, now)

    let badge: TimelineBadge = null
    if (record.subType === 'passport' && member && getLifeStage(member, now) !== 'adult') {
      // A child's passport: flagged once it is inside the 9-month renewal window (or already lapsed).
      if (record.expiryDate <= addMonthsIso(isoOf(now), IDENTITY_LEAD_MONTHS)) badge = 'renewal'
    } else if (isVehicleCompliance(record) && days <= URGENT_WITHIN_DAYS) {
      badge = 'urgent'
    }

    items.push({
      id: `household-${record.id}`,
      recordId: record.id,
      ownerId: record.ownerId,
      ownerName,
      category: record.category,
      subType: record.subType,
      title: `${record.title} Expiry (${ownerName})`,
      expiryDate: record.expiryDate,
      classificationDate: record.category === 'identity' ? addMonthsIso(record.expiryDate, -IDENTITY_LEAD_MONTHS) : record.expiryDate,
      badge,
    })
  }
  return items
}

function isoOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
