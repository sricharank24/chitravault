import type { DocumentCategory } from '../db'
import type { AddRecordChoice } from '../components/dashboard/AddRecordSheet'
import type { RecordKind } from '../utils/recordSchemas'
import type { VaultFilterId } from '../utils/vaultFilters'

export type VaultViewState =
  | { mode: 'list'; filter?: VaultFilterId }
  | { mode: 'detail'; id: number }
  | {
      mode: 'create'
      initialValues?: {
        title?: string
        category?: DocumentCategory
        formVariant?: 'health-insurance'
        insuranceKind?: 'health' | 'motor' | 'life'
      }
    }
  | { mode: 'create-record'; kind: RecordKind }
  | { mode: 'edit'; id: number }
  | { mode: 'edit-record'; id: number }

const CHOICE_TO_KIND: Record<Exclude<AddRecordChoice, 'identity' | 'general'>, RecordKind> = {
  vehicle: 'vehicle_rc',
  driving_licence: 'driving_licence',
  health: 'health_insurance',
  life: 'term_insurance',
  motor: 'motor_insurance',
  bank: 'bank_account',
  epf: 'epf_record',
  appliance: 'home_appliance',
  member: 'household_member',
}

/** The creation screen behind each "Add Record" sheet choice. */
export function viewForAddChoice(choice: AddRecordChoice): VaultViewState {
  if (choice === 'identity') return { mode: 'create', initialValues: { category: 'Identity' } }
  if (choice === 'general') return { mode: 'create' }
  return { mode: 'create-record', kind: CHOICE_TO_KIND[choice] }
}
