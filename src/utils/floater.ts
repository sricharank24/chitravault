import type { HouseholdRecord } from '../types/household'

/** Ids of the members a policy covers (empty for anything that isn't a health policy with covered members). */
export function coveredMemberIds(record: HouseholdRecord): string[] {
  const value = record.details?.covered_members
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

/** A family floater: more than one person on the policy, or someone other than its owner. */
export function isSharedFloater(record: HouseholdRecord, viewerId?: string): boolean {
  if (record.details?.plan_type === 'individual') return false
  const covered = coveredMemberIds(record)
  if (covered.length === 0) return false
  return covered.length > 1 || (viewerId !== undefined && covered.includes(viewerId) && record.ownerId !== viewerId)
}

/**
 * The records on a member's page: everything they own, plus policies owned by someone else that cover them
 * (a child on a parent's family floater). Each record appears once.
 */
export function recordsForMember(memberId: string, records: HouseholdRecord[]): HouseholdRecord[] {
  return records.filter((r) => r.ownerId === memberId || coveredMemberIds(r).includes(memberId))
}
