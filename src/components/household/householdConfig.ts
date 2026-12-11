import type { HouseholdAsset, HouseholdCategory, HouseholdMember, MemberRole } from '../../types/household'

export const CATEGORY_LABELS: Record<HouseholdCategory, string> = {
  identity: 'Identity & IDs',
  health: 'Health & Emergency',
  life: 'Term & Life',
  banking: 'Banks & Cards',
  investments: 'Investments',
  vehicles: 'Vehicle Papers',
  property: 'Property Papers',
  next_of_kin: 'Next of Kin',
  loan: 'Loan & Hypothecation',
  appliance: 'Appliances & Invoices',
}

export const PERSON_CATEGORIES: HouseholdCategory[] = ['identity', 'health', 'life', 'banking', 'investments', 'next_of_kin']

/** SubType choices per category. Values match what the readiness engine looks for. */
export const SUBTYPES: Record<HouseholdCategory, { value: string; label: string }[]> = {
  identity: [
    { value: 'aadhaar', label: 'Aadhaar' },
    { value: 'pan', label: 'PAN' },
    { value: 'passport', label: 'Passport' },
    { value: 'driving_licence', label: 'Driving Licence' },
    { value: 'voter_id', label: 'Voter ID' },
    { value: 'general_doc', label: 'Other ID / Document' },
  ],
  health: [
    { value: 'mediclaim', label: 'Mediclaim / Health Policy' },
    { value: 'cashless_card', label: 'Cashless TPA Card' },
    { value: 'health_note', label: 'Health Note' },
  ],
  life: [
    { value: 'term_life', label: 'Term Life Policy' },
    { value: 'employer_life', label: 'Employer Life Cover' },
    { value: 'nominee_record', label: 'Nominee Record' },
  ],
  banking: [
    { value: 'savings_account', label: 'Savings / Salary Account' },
    { value: 'fd', label: 'Fixed Deposit' },
    { value: 'credit_card', label: 'Credit Card' },
  ],
  investments: [
    { value: 'demat', label: 'Demat Account' },
    { value: 'mutual_fund', label: 'Mutual Fund' },
    { value: 'epf_uan', label: 'EPF / UAN' },
    { value: 'ppf', label: 'PPF' },
    { value: 'nps', label: 'NPS' },
    { value: 'bullion', label: 'Gold & Silver Bullion' },
  ],
  vehicles: [
    { value: 'rc', label: 'RC Book' },
    { value: 'insurance', label: 'Motor Insurance' },
    { value: 'puc', label: 'PUC' },
    { value: 'fastag', label: 'FASTag' },
  ],
  property: [
    { value: 'sale_deed', label: 'Sale Deed' },
    { value: 'e_khata', label: 'e-Khata' },
    { value: 'property_tax', label: 'Property Tax' },
    { value: 'rental_agreement', label: 'Rental Agreement' },
  ],
  loan: [{ value: 'asset_loan', label: 'Asset Loan' }],
  appliance: [{ value: 'appliance_invoice', label: 'Appliance / Invoice' }],
  next_of_kin: [
    { value: 'will', label: 'Will Location' },
    { value: 'locker_key', label: 'Locker / Key Location' },
    { value: 'nominee_check', label: 'Nominee Confirmation' },
  ],
}

export interface SectionDef {
  id: string
  title: string
  categories: HouseholdCategory[]
}

export const PERSON_SECTIONS: SectionDef[] = [
  { id: 'identity', title: 'Identity & IDs', categories: ['identity'] },
  { id: 'health', title: 'Health & Emergency', categories: ['health'] },
  { id: 'life', title: 'Term & Life', categories: ['life'] },
  { id: 'banking', title: 'Banks & Cards', categories: ['banking'] },
  { id: 'investments', title: 'Investments', categories: ['investments'] },
  { id: 'next_of_kin', title: 'Next of Kin', categories: ['next_of_kin'] },
]
export const VEHICLE_SECTIONS: SectionDef[] = [
  { id: 'vehicles', title: 'Vehicle & RSA', categories: ['vehicles'] },
  { id: 'loan', title: 'Loan & Hypothecation', categories: ['loan'] },
]
export const PROPERTY_SECTIONS: SectionDef[] = [
  { id: 'property', title: 'Title & Municipal', categories: ['property'] },
  { id: 'loan', title: 'Loan & Hypothecation', categories: ['loan'] },
  { id: 'appliance', title: 'Appliances & Invoices', categories: ['appliance'] },
]
/** A rented home has a lease, not a title, and no loan against it. */
export const RENTED_PROPERTY_SECTIONS: SectionDef[] = [
  { id: 'property', title: 'Rental Agreement', categories: ['property'] },
  { id: 'appliance', title: 'Appliances & Invoices', categories: ['appliance'] },
]

export const ROLE_LABELS: Record<MemberRole, string> = { self: 'Me', spouse: 'Spouse', child: 'Child', parent: 'Parent' }

export type OwnerKind = 'person' | 'vehicle' | 'property'

export function categoriesForOwner(kind: OwnerKind): HouseholdCategory[] {
  return kind === 'vehicle' ? ['vehicles', 'loan'] : kind === 'property' ? ['property', 'loan', 'appliance'] : PERSON_CATEGORIES
}

export function kindOfAsset(asset: HouseholdAsset): OwnerKind {
  return asset.type
}

export function sectionsFor(kind: OwnerKind, asset?: Pick<HouseholdAsset, 'tenure'>): SectionDef[] {
  if (kind === 'property') return asset?.tenure === 'rented' ? RENTED_PROPERTY_SECTIONS : PROPERTY_SECTIONS
  return kind === 'vehicle' ? VEHICLE_SECTIONS : PERSON_SECTIONS
}

/** `FINANCED • <Lender>` for an asset with an attached loan that is not closed. */
export function financedLender(records: { category: string; subType: string; institutionOrIssuer?: string; details?: Record<string, unknown> }[]): string | null {
  const loan = records.find((r) => r.category === 'loan' && r.subType === 'asset_loan' && (r.details?.loan_status ?? 'active_emi') === 'active_emi')
  return loan ? (loan.institutionOrIssuer?.trim() || 'Loan') : null
}

/** Colour coding for a 0–100 readiness score. */
export function scoreTone(score: number) {
  if (score >= 80) return { text: 'text-emerald-400', border: 'border-emerald-500/50', bar: 'bg-emerald-500', badge: 'bg-emerald-950/50 text-emerald-400 border-emerald-500/40' }
  if (score >= 50) return { text: 'text-amber-400', border: 'border-amber-500/50', bar: 'bg-amber-500', badge: 'bg-amber-950/50 text-amber-400 border-amber-500/40' }
  return { text: 'text-rose-400', border: 'border-rose-500/50', bar: 'bg-rose-500', badge: 'bg-rose-950/50 text-rose-400 border-rose-500/40' }
}

const BIKE_WORDS = /\b(bike|motorcycle|scooter|scooty|activa|bullet|interceptor|enfield|shine|splendor|pulsar|ather|moped)\b/i
export const isBike = (name: string) => BIKE_WORDS.test(name)

export function ownerKindOfId(id: string, members: HouseholdMember[], assets: HouseholdAsset[]): OwnerKind {
  const asset = assets.find((a) => a.id === id)
  if (asset) return asset.type
  return members.some((m) => m.id === id) ? 'person' : 'person'
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`
