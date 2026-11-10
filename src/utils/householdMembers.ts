import { db } from '../db'

/** Where a deleted member's records are parked until they are given a new owner. */
export const UNASSIGNED_OWNER_ID = 'unassigned'

export function countOwnedRecords(memberId: string): Promise<number> {
  return db.household_records.where('ownerId').equals(memberId).count()
}

/**
 * Removes a member. Their records are kept, re-filed under "unassigned" so they stay visible and can be
 * handed to someone else; and the member is taken out of every policy's covered-members list. One transaction:
 * either all of it happens or none.
 */
export async function deleteHouseholdMember(memberId: string): Promise<{ orphaned: number }> {
  return db.transaction('rw', db.household_members, db.household_records, async () => {
    const now = new Date().toISOString()
    let orphaned = 0
    const records = await db.household_records.toArray()
    for (const record of records) {
      const covered = record.details?.covered_members
      const updates: Partial<typeof record> = {}

      if (record.ownerId === memberId) {
        updates.ownerId = UNASSIGNED_OWNER_ID
        orphaned++
      }
      if (Array.isArray(covered) && covered.includes(memberId)) {
        const rest = covered.filter((id) => id !== memberId)
        const details = { ...record.details }
        if (rest.length > 0) details.covered_members = rest
        else delete details.covered_members
        updates.details = details
      }
      if (Object.keys(updates).length > 0) await db.household_records.update(record.id, { ...updates, updatedAt: now })
    }
    await db.household_members.delete(memberId)
    return { orphaned }
  })
}
