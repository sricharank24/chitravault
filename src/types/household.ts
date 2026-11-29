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

export type NomineeStatus = 'registered' | 'missing' | 'na'

/** Who may see a record. Absent means `household`, so records saved before this field existed need no migration. `private` records stay on this device and must never be synced. */
export type RecordVisibility = 'household' | 'trusted' | 'private'

export interface HouseholdMember {
  id: string
  name: string
  role: MemberRole
  dob?: string // YYYY-MM-DD
  bloodGroup?: BloodGroup
  isPrimary?: boolean
  createdAt: string
  updatedAt: string
}

export interface HouseholdAsset {
  id: string
  type: AssetType
  name: string
  identifier?: string // Reg No, PID, SAS number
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
  /** See RecordVisibility; `undefined` is treated as `household`. */
  visibility?: RecordVisibility
  attachmentId?: string
  /** Document-specific extras with no column of their own: nameOnDoc, linkedMobile, fatherName, placeOfIssue, issueDate, ifsc, and per-policy fields (sum_assured, plan_type, covered_members, …). Values are text, except covered_members (a list of member ids) and member_tpa_ids (member id → that member's TPA / beneficiary id). */
  details?: Record<string, string | string[] | Record<string, string>>
  /** Photos / PDFs uploaded against this record, stored on the record itself (not indexed). */
  attachments?: Blob[]
  legacyDocumentId?: string // pointer to legacy document row if migrated
  createdAt: string
  updatedAt: string
}
