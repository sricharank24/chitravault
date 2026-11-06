import type { DocumentCategory, DossierRecordType, VaultDocument } from '../db'

export type RecordKind = Extract<
  DossierRecordType,
  | 'driving_licence'
  | 'health_insurance'
  | 'term_insurance'
  | 'motor_insurance'
  | 'vehicle_rc'
  | 'bank_account'
  | 'epf_record'
  | 'home_appliance'
  | 'household_member'
>

export type FieldType = 'text' | 'tel' | 'date' | 'number' | 'select' | 'checkbox' | 'vehicle' | 'textarea' | 'member'

/** VaultDocument columns a schema field can be stored in directly (so lists, the Radar and the Emergency HUD keep working). */
export type ColumnKey =
  | 'title'
  | 'documentNumber'
  | 'expiryDate'
  | 'holderName'
  | 'supportContact'
  | 'emergencyPhone'
  | 'issuingRto'
  | 'chassisNumber'
  | 'vehicleName'
  | 'sumAssuredOrFacility'
  | 'claimsHelpline'
  | 'nomineeName'

export interface FieldDef {
  key: string
  label: string
  type?: FieldType
  required?: boolean
  placeholder?: string
  options?: string[]
  /** `member` fields only: suggest "Name · relationship" instead of just the name. */
  withRelationship?: boolean
  /** Monetary field that drives the OUTGO / INCOMING toggle and the Schedule's net totals. */
  cashflow?: boolean
  /** Stored in this VaultDocument column; fields without one live in `details[key]`. */
  column?: ColumnKey
}

export interface RecordSchema {
  kind: RecordKind
  label: string
  category: DocumentCategory
  insuranceKind?: 'health' | 'motor' | 'life'
  /** Marks the record for the crisis-triage / emergency views. */
  emergency?: boolean
  /** Whether the optional section offers a document photo/PDF attachment. */
  attachment: boolean
  /** Builds the list title; defaults to the value of the field stored in the `title` column. */
  title?: (values: Record<string, string>) => string
  fields: FieldDef[]
}

const FREQUENCIES = ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly', 'Single premium']

export const RECORD_SCHEMAS: Record<RecordKind, RecordSchema> = {
  driving_licence: {
    kind: 'driving_licence',
    label: 'Driving Licence',
    category: 'Identity',
    attachment: true,
    title: (v) => `Driving Licence · ${v.holderName.trim()}`,
    fields: [
      { key: 'holderName', label: 'Holder Name', type: 'member', required: true, column: 'holderName' },
      { key: 'dlNumber', label: 'Licence Number', required: true, column: 'documentNumber', placeholder: 'KA01 20230001234' },
      { key: 'expiryDate', label: 'Valid Till / Expiry', type: 'date', required: true, column: 'expiryDate' },
      { key: 'issuingRto', label: 'Issuing RTO', column: 'issuingRto', placeholder: 'e.g. RTO Indiranagar' },
      { key: 'vehicleClasses', label: 'Vehicle Classes', placeholder: 'e.g. LMV, MCWG' },
    ],
  },
  health_insurance: {
    kind: 'health_insurance',
    label: 'Health Insurance',
    category: 'Insurance',
    insuranceKind: 'health',
    emergency: true,
    attachment: true,
    fields: [
      { key: 'policyName', label: 'Insurer / Product Name', required: true, column: 'title', placeholder: 'e.g. Star Health Optima' },
      { key: 'policyNumber', label: 'Policy Number', required: true, column: 'documentNumber' },
      { key: 'renewalDueDate', label: 'Expiry / Renewal Due Date', type: 'date', required: true, column: 'expiryDate' },
      { key: 'policyholderName', label: 'Policyholder Name', type: 'member', column: 'holderName' },
      { key: 'sumInsured', label: 'Sum Insured', type: 'number' },
      { key: 'tpaName', label: 'TPA Name' },
      { key: 'tpaCardId', label: 'TPA Card ID' },
      { key: 'cashlessEmergencyContact', label: 'Cashless Emergency Contact', type: 'tel', column: 'emergencyPhone', placeholder: '1800-XXX-XXXX' },
      { key: 'premiumAmount', label: 'Premium Amount', type: 'number', cashflow: true },
      { key: 'paymentFrequency', label: 'Payment Frequency', type: 'select', options: FREQUENCIES },
    ],
  },
  term_insurance: {
    kind: 'term_insurance',
    label: 'Term / Life Insurance',
    category: 'Insurance',
    insuranceKind: 'life',
    emergency: true,
    attachment: true,
    fields: [
      { key: 'policyName', label: 'Insurer / Product Name', required: true, column: 'title', placeholder: 'e.g. HDFC Click 2 Protect' },
      { key: 'policyNumber', label: 'Policy Number', required: true, column: 'documentNumber' },
      { key: 'renewalDueDate', label: 'Expiry / Premium Due Date', type: 'date', required: true, column: 'expiryDate' },
      { key: 'sumAssured', label: 'Sum Assured', type: 'number', column: 'sumAssuredOrFacility' },
      { key: 'nomineeDetails', label: 'Nominee Details', type: 'member', withRelationship: true, placeholder: 'Name · relationship' },
      { key: 'claimIntimationContact', label: 'Claim Intimation Contact', type: 'tel', column: 'claimsHelpline' },
      { key: 'premiumAmount', label: 'Premium Amount', type: 'number', cashflow: true },
      { key: 'paymentFrequency', label: 'Payment Frequency', type: 'select', options: FREQUENCIES },
    ],
  },
  motor_insurance: {
    kind: 'motor_insurance',
    label: 'Motor Insurance',
    category: 'Insurance',
    insuranceKind: 'motor',
    attachment: true,
    fields: [
      { key: 'policyName', label: 'Insurer / Product Name', required: true, column: 'title', placeholder: 'e.g. ICICI Lombard Comprehensive' },
      { key: 'policyNumber', label: 'Policy Number', required: true, column: 'documentNumber' },
      { key: 'policyExpiryDate', label: 'Policy Expiry Date', type: 'date', required: true, column: 'expiryDate' },
      { key: 'linkedVehicleId', label: 'Linked Vehicle', type: 'vehicle' },
      { key: 'idvAmount', label: 'IDV Amount', type: 'number' },
      { key: 'rsaHelpline', label: 'RSA Helpline', type: 'tel', column: 'supportContact' },
      { key: 'premiumAmount', label: 'Premium Amount', type: 'number', cashflow: true },
    ],
  },
  vehicle_rc: {
    kind: 'vehicle_rc',
    label: 'Vehicle',
    category: 'Vehicle',
    attachment: true,
    fields: [
      { key: 'vehicleName', label: 'Vehicle Name', required: true, column: 'vehicleName', placeholder: 'e.g. Interceptor 650, Honda City' },
      { key: 'regNumber', label: 'Registration Number', required: true, column: 'documentNumber', placeholder: 'KA-01-XX-0000' },
      { key: 'pucExpiryDate', label: 'PUC Expiry Date', type: 'date', column: 'expiryDate' },
      { key: 'fastagId', label: 'FASTag ID' },
      { key: 'chassisNumber', label: 'Chassis Number', column: 'chassisNumber' },
      { key: 'serviceContactNumber', label: 'Service Contact Number', type: 'tel', column: 'supportContact' },
    ],
  },
  bank_account: {
    kind: 'bank_account',
    label: 'Bank Account',
    category: 'Financial',
    emergency: true,
    attachment: false,
    fields: [
      { key: 'bankName', label: 'Bank Name', required: true, column: 'title', placeholder: 'e.g. HDFC Bank' },
      { key: 'accountNumber', label: 'Account Number', required: true, column: 'documentNumber' },
      { key: 'ifscCode', label: 'IFSC Code' },
      { key: 'branchName', label: 'Branch Name' },
      { key: 'accountType', label: 'Account Type', type: 'select', options: ['Savings', 'Current', 'Salary', 'Other'] },
      { key: 'holdingType', label: 'Holding Type', type: 'select', options: ['Single', 'Joint'] },
      { key: 'nomineeName', label: 'Nominee Name', type: 'member', column: 'nomineeName' },
    ],
  },
  epf_record: {
    kind: 'epf_record',
    label: 'EPF / VPF',
    category: 'Financial',
    emergency: true,
    attachment: false,
    title: () => 'EPF / VPF',
    fields: [
      { key: 'uanNumber', label: 'UAN Number', required: true, column: 'documentNumber' },
      { key: 'memberId', label: 'Member ID' },
      { key: 'employerName', label: 'Employer Name' },
      { key: 'nomineeName', label: 'Nominee Name', type: 'member', column: 'nomineeName' },
      { key: 'vpfActive', label: 'VPF Active', type: 'checkbox' },
      { key: 'vpfMonthlyAmount', label: 'VPF Monthly Amount', type: 'number', cashflow: true },
    ],
  },
  household_member: {
    kind: 'household_member',
    label: 'Family Member / Household Roster',
    category: 'Identity',
    emergency: true,
    attachment: false,
    fields: [
      { key: 'fullName', label: 'Full Legal Name', required: true, column: 'title' },
      {
        key: 'relationship',
        label: 'Relationship',
        type: 'select',
        required: true,
        options: ['Self', 'Spouse', 'Child', 'Parent', 'Sibling'],
      },
      { key: 'bloodGroup', label: 'Blood Group', type: 'select', options: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
      { key: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
      { key: 'emergencyPhone', label: 'Emergency Phone', type: 'tel' },
      {
        key: 'medicalAlertNotes',
        label: 'Medical Alert Notes',
        type: 'textarea',
        placeholder: 'Allergies, chronic conditions, regular meds',
      },
    ],
  },
  home_appliance: {
    kind: 'home_appliance',
    label: 'Home Appliance',
    category: 'Appliance',
    attachment: true,
    fields: [
      { key: 'applianceName', label: 'Appliance Name', required: true, column: 'title', placeholder: 'e.g. Washing Machine' },
      { key: 'serviceContactNumber', label: 'Service Contact Number', type: 'tel', required: true, column: 'supportContact' },
      { key: 'brandModel', label: 'Brand / Model' },
      { key: 'serialNumber', label: 'Serial Number', column: 'documentNumber' },
      { key: 'warrantyValidTill', label: 'Warranty Valid Till', type: 'date', column: 'expiryDate' },
    ],
  },
}

export function isRecordKind(value: string | undefined): value is RecordKind {
  return value !== undefined && value in RECORD_SCHEMAS
}

type DocColumns = Partial<Record<ColumnKey, string | null | undefined>>

/** Reads a schema field's current value out of a stored record. */
export function readFieldValue(doc: VaultDocument, field: FieldDef): string {
  if (field.column === 'vehicleName') return doc.vehicleName ?? doc.title ?? ''
  if (field.column) return (doc as DocColumns)[field.column] ?? ''
  return doc.details?.[field.key] ?? ''
}

export type FlowType = 'outgo' | 'incoming'

const cashflowField = (schema: RecordSchema) => schema.fields.find((field) => field.cashflow)

export function readFormValues(doc: VaultDocument, schema: RecordSchema): Record<string, string> {
  return {
    ...Object.fromEntries(schema.fields.map((field) => [field.key, readFieldValue(doc, field)])),
    ...(cashflowField(schema) ? { flowType: doc.details?.flowType === 'incoming' ? 'incoming' : 'outgo' } : {}),
  }
}

export const emptyFormValues = (schema: RecordSchema): Record<string, string> => ({
  ...Object.fromEntries(schema.fields.map((field) => [field.key, ''])),
  ...(cashflowField(schema) ? { flowType: 'outgo' } : {}),
})

/** A record's monetary amount and direction (for the Schedule's net totals), or null if it has none. */
export function getDocumentCashflow(doc: VaultDocument): { amount: number; flow: FlowType } | null {
  if (!isRecordKind(doc.recordType)) return null
  const field = cashflowField(RECORD_SCHEMAS[doc.recordType])
  if (!field) return null
  const amount = Number(readFieldValue(doc, field))
  if (!(amount > 0)) return null
  return { amount, flow: doc.details?.flowType === 'incoming' ? 'incoming' : 'outgo' }
}

/** Splits form values into the document's indexed columns plus the free-form `details` bag. */
export function buildRecordFields(schema: RecordSchema, values: Record<string, string>, existing?: VaultDocument) {
  const columns: DocColumns = {}
  const details: Record<string, string> = { ...existing?.details }
  for (const field of schema.fields) {
    const value = (values[field.key] ?? '').trim()
    if (field.column) columns[field.column] = value || undefined
    else if (value) details[field.key] = value
    else delete details[field.key]
  }
  const cash = cashflowField(schema)
  if (cash) {
    if ((values[cash.key] ?? '').trim()) details.flowType = values.flowType === 'incoming' ? 'incoming' : 'outgo'
    else delete details.flowType
  }
  const titleField = schema.fields.find((field) => field.column === 'title' || field.column === 'vehicleName')
  const title = schema.title ? schema.title(values) : (values[titleField?.key ?? ''] ?? '').trim()
  return {
    title,
    documentNumber: columns.documentNumber ?? '',
    expiryDate: columns.expiryDate ?? null,
    columns,
    details,
  }
}
