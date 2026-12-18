export type MemberRole = 'self' | 'spouse' | 'child' | 'parent'
export type AssetType = 'vehicle' | 'property'
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'UNKNOWN'

export type HouseholdCategory =
  | 'identity' // Aadhaar, PAN, Passport, DL, Voter ID
  | 'health' // Mediclaim, Blood Group, Cashless TPA cards
  | 'life' // Term Life policies & Nominees
  | 'banking' // Savings, FDs, Credit Cards
  | 'investments' // Demat, Mutual Funds, EPF/UAN, PPF, NPS
  | 'vehicles' // RC, Insurance, PUC, Fastag
  | 'property' // Sale Deed, e-Khata, Property Tax
  | 'next_of_kin' // Will location, Locker keys, Nominee checks
  | 'loan' // Asset loans & hypothecation (home / auto / two-wheeler / LAP)
  | 'appliance' // Appliances & invoices filed against a property

export type NomineeStatus = 'registered' | 'missing' | 'na'

/** @deprecated Legacy single-field tier from the first E1 build. Read through `isPrivateRecord` / `isSharedWithTrusted` (personaLens.ts); new saves write `isPrivate` / `shareWithTrusted` instead. */
export type RecordVisibility = 'household' | 'trusted' | 'private'

export interface HouseholdMember {
  id: string
  name: string
  role: MemberRole
  dob?: string // YYYY-MM-DD
  bloodGroup?: BloodGroup
  isPrimary?: boolean
  /** Free-text allergies, shown on the Emergency tab. */
  allergies?: string
  /** In-case-of-emergency contact for this member. */
  iceName?: string
  icePhone?: string
  /** Seeded by "Explore with Sample Family Data"; never synced, removed by "Clear & Start My Vault". */
  isSample?: boolean
  /** Set on data imported from a paired vault (its `vaultId`); absent means this device's own household, so the two never mix. */
  sourceVaultId?: string
  createdAt: string
  updatedAt: string
}

export interface HouseholdAsset {
  id: string
  type: AssetType
  name: string
  identifier?: string // Reg No, PID, SAS number
  /** Properties only: owned (default) or rented. A rented home needs a Rental Agreement, not a Sale Deed. */
  tenure?: 'owned' | 'rented'
  isSample?: boolean
  /** Set on data imported from a paired vault (its `vaultId`); absent means this device's own household, so the two never mix. */
  sourceVaultId?: string
  createdAt: string
  updatedAt: string
}

export interface HouseholdRecord {
  id: string
  ownerId: string // references member.id or asset.id
  category: HouseholdCategory
  /** e.g. 'aadhaar', 'pan', 'passport', 'driving_licence', 'voter_id', 'mediclaim', 'term_life', 'savings_account', 'fd', 'demat', 'mutual_fund', 'epf_uan', 'ppf', 'nps', 'puc', 'rc', 'fastag', 'sale_deed', 'property_tax', 'will' */
  subType: string
  title: string
  institutionOrIssuer?: string // HDFC, Star Health, Zerodha, BBMP, etc.
  accountOrPolicyNumber?: string
  expiryDate?: string // YYYY-MM-DD
  nomineeStatus?: NomineeStatus
  nomineeName?: string
  notes?: string
  /** Seeded sample data: never synced, removed by "Clear & Start My Vault". */
  isSample?: boolean
  /** Device-only: hidden from Co-Owner and Trusted views and never synced. Absent = false. */
  isPrivate?: boolean
  /** Visible in the read-only Trusted (emergency viewer) lens. Ignored while `isPrivate`. Absent = false. */
  shareWithTrusted?: boolean
  /** @deprecated Legacy tier; superseded by the two flags above, which win when present. */
  visibility?: RecordVisibility
  attachmentId?: string
  /** Document-specific extras with no column of their own: nameOnDoc, linkedMobile, fatherName, placeOfIssue, issueDate, ifsc, and per-policy fields (sum_assured, plan_type, covered_members, …). Values are text, except covered_members (a list of member ids) and member_tpa_ids (member id → that member's TPA / beneficiary id). */
  details?: Record<string, string | string[] | Record<string, string>>
  /** Photos / PDFs uploaded against this record, stored on the record itself (not indexed). */
  attachments?: Blob[]
  /** Attachments the sender kept off the sync (over the size limit or budget). They exist only on the sender's device. */
  skippedAttachments?: { type: string; size: number }[]
  legacyDocumentId?: string // pointer to legacy document row if migrated
  /** Set on data imported from a paired vault (its `vaultId`); absent means this device's own household, so the two never mix. */
  sourceVaultId?: string
  createdAt: string
  updatedAt: string
}
