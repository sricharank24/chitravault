import type { VaultDocument } from '../db'
import type { HouseholdCategory } from '../types/household'

export interface Classification {
  category: HouseholdCategory
  subType: string
}

/** The member-registry rows aren't records: they describe people, and are left in the legacy table for now. */
export const isLegacyMemberRow = (doc: VaultDocument) => doc.recordType === 'household_member'

/**
 * Structured records (saved through the schema-driven forms) say exactly what
 * they are, so trust that before guessing from the title.
 */
function fromStructure(doc: VaultDocument): Classification | null {
  switch (doc.recordType) {
    case 'driving_licence':
      return { category: 'identity', subType: 'driving_licence' }
    case 'vehicle_rc':
      return { category: 'vehicles', subType: 'rc' }
    case 'motor_insurance':
      return { category: 'vehicles', subType: 'vehicle_insurance' }
    case 'health_insurance':
    case 'health_profile':
      return { category: 'health', subType: doc.recordType === 'health_profile' ? 'health_note' : 'mediclaim' }
    case 'term_insurance':
      return { category: 'life', subType: 'term_life' }
    case 'bank_account':
      return { category: 'banking', subType: 'savings_account' }
    case 'epf_record':
      return { category: 'investments', subType: 'epf_uan' }
    case 'physical_asset':
      return { category: 'next_of_kin', subType: 'locker' }
    default:
      return null
  }
}

// Whole-word matches where a short token would otherwise hit inside other words ("pan" in "company", "rc" in "source").
const RULES: [RegExp, Classification][] = [
  [/passport/, { category: 'identity', subType: 'passport' }],
  [/aadhaar|aadhar/, { category: 'identity', subType: 'aadhaar' }],
  [/\bpan\b/, { category: 'identity', subType: 'pan' }],
  [/licen[sc]e|\bdl\b/, { category: 'identity', subType: 'driving_licence' }],
  [/voter/, { category: 'identity', subType: 'voter_id' }],
  [/health|mediclaim/, { category: 'health', subType: 'mediclaim' }],
  [/\bpuc\b|pollution/, { category: 'vehicles', subType: 'puc' }],
  [/\brc\b/, { category: 'vehicles', subType: 'rc' }],
]

/** Picks the household category + subType for a legacy document: structure first, then title/category keywords, else a general identity document. */
export function classifyLegacyDocument(doc: VaultDocument): Classification {
  const structural = fromStructure(doc)
  if (structural) return structural

  const text = `${doc.title} ${doc.category}`.toLowerCase()
  for (const [pattern, classification] of RULES) {
    if (pattern.test(text)) return classification
  }
  return { category: 'identity', subType: 'general_doc' }
}
