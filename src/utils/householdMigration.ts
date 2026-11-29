import { db, type VaultDocument } from '../db'
import type { HouseholdMember, HouseholdRecord } from '../types/household'
import { classifyLegacyDocument, isLegacyMemberRow } from './legacyClassifier'

export const PRIMARY_MEMBER_ID = 'member_self_primary'

function toHouseholdRecord(doc: VaultDocument): HouseholdRecord {
  const { category, subType } = classifyLegacyDocument(doc)
  return {
    // Deterministic id: even if two migrations raced, they would write the same rows.
    id: `legacy_doc_${doc.id}`,
    ownerId: PRIMARY_MEMBER_ID,
    category,
    subType,
    title: doc.title,
    accountOrPolicyNumber: doc.documentNumber || undefined,
    expiryDate: doc.expiryDate ?? undefined,
    nomineeName: doc.nomineeName || undefined,
    nomineeStatus: doc.nomineeName ? 'registered' : undefined,
    notes: doc.notes || undefined,
    // Photos/PDFs are stored on the legacy row itself, which stays in place — reach them through legacyDocumentId.
    attachmentId: undefined,
    legacyDocumentId: String(doc.id),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

/**
 * Copies the legacy `documents` rows into the household model. Safe to call on
 * every launch: it only acts when the household stores are empty, runs in one
 * transaction, and never modifies or deletes anything in `documents`
 * (which stays as the safety copy).
 */
export async function migrateLegacyDocumentsIfNeeded(): Promise<void> {
  await db.transaction('rw', db.documents, db.household_members, db.household_records, async () => {
    if ((await db.household_members.filter((m) => !m.sourceVaultId).count()) === 0) {
      const now = new Date().toISOString()
      const self: HouseholdMember = {
        id: PRIMARY_MEMBER_ID,
        name: 'Me (Self)',
        role: 'self',
        isPrimary: true,
        createdAt: now,
        updatedAt: now,
      }
      await db.household_members.add(self)
    }

    if ((await db.household_records.filter((r) => !r.sourceVaultId).count()) > 0) return
    const legacy = (await db.documents.toArray()).filter((doc) => !isLegacyMemberRow(doc))
    if (legacy.length === 0) return
    await db.household_records.bulkPut(legacy.map(toHouseholdRecord))
  })
}
