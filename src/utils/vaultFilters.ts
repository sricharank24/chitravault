import type { VaultDocument } from '../db'

export const VAULT_FILTERS = [
  {
    id: 'person',
    label: 'IDENTITY',
    match: (doc: VaultDocument) =>
      doc.category === 'Identity' ||
      doc.category === 'Medical' ||
      doc.category === 'Education' ||
      doc.recordType === 'driving_licence' ||
      doc.recordType === 'health_profile',
  },
  {
    id: 'vehicles',
    label: 'WHEELS',
    match: (doc: VaultDocument) =>
      doc.category === 'Vehicle' || doc.recordType === 'vehicle_rc' || doc.insuranceKind === 'motor',
  },
  {
    id: 'home',
    label: 'PROPERTY',
    match: (doc: VaultDocument) =>
      doc.recordType !== 'physical_asset' &&
      (doc.category === 'Appliance' ||
        doc.category === 'Other' ||
        doc.category === 'Property' ||
        doc.recordType === 'home_appliance'),
  },
  {
    id: 'finance',
    label: 'TREASURY',
    match: (doc: VaultDocument) =>
      doc.category === 'Financial' ||
      (doc.category === 'Insurance' && doc.insuranceKind !== 'motor') ||
      doc.recordType === 'bank_account' ||
      doc.recordType === 'epf_record',
  },
  {
    id: 'safes',
    label: 'BUNKERS',
    match: (doc: VaultDocument) => doc.recordType === 'physical_asset',
  },
] as const

export type VaultFilterId = (typeof VAULT_FILTERS)[number]['id']

/** A null filter means "all records". */
export function matchesFilter(doc: VaultDocument, filterId: VaultFilterId | null): boolean {
  return filterId === null || VAULT_FILTERS.find((f) => f.id === filterId)!.match(doc)
}

/** The sector a record belongs to (first match wins), or null for anything uncategorised. */
export function sectorForDoc(doc: VaultDocument): VaultFilterId | null {
  return VAULT_FILTERS.find((f) => f.match(doc))?.id ?? null
}
