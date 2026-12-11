import Dexie, { type EntityTable } from 'dexie'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'

export const DOCUMENT_CATEGORIES = [
  'Identity',
  'Appliance',
  'Financial',
  'Insurance',
  'Property',
  'Vehicle',
  'Medical',
  'Education',
  'Other',
] as const

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]

/** Discriminates specialized record shapes ("dossiers") from a generic scanned document. */
export type DossierRecordType =
  | 'health_profile'
  | 'vehicle_rc'
  | 'driving_licence'
  | 'health_insurance'
  | 'term_insurance'
  | 'motor_insurance'
  | 'bank_account'
  | 'epf_record'
  | 'home_appliance'
  | 'household_member'
  | 'continuity_dossier'
  | 'physical_asset'

export interface VaultDocument {
  id: number
  title: string
  category: DocumentCategory
  documentNumber: string
  issuedDate: string | null
  expiryDate: string | null
  notes: string
  /** Family member the document belongs to (e.g. an ID) — generic, not tied to a specific recordType. Absent on documents saved before this field existed. */
  holderName?: string
  /** Service/technician/TPA phone — drives the generic detail view's speed-dial button. Absent on documents saved before this field existed. */
  supportContact?: string
  /** ISO date until which this document's Household Radar alert is snoozed. Cleared (or past) once the alert should resurface. */
  radarAcknowledgedUntil?: string
  isImportantForEmergency: boolean
  /** Scanned/uploaded photo of the document, stored on-device. Not indexed — just a plain column. */
  imageBlob?: Blob
  /** Photos and PDFs attached to this record (PDFs are stored as `application/pdf` Blobs). Supersedes `imageBlob`, which is still read for records saved before this field existed. */
  attachments?: Blob[]
  /** Undefined for a generic document; otherwise routes DocumentDetail to a purpose-built dossier card. */
  recordType?: DossierRecordType
  // --- health_profile-only fields (present when recordType === 'health_profile') ---
  bloodGroup?: string
  allergies?: string
  chronicConditions?: string
  doctorName?: string
  doctorPhone?: string
  /** Nearest ER / hospital — surfaced on the Continuity crisis triage card and printable sheet. */
  nearestErName?: string
  nearestErPhone?: string
  /** Tags an Insurance-category document so the Context Lenses / Emergency HUD can tell policies apart. */
  insuranceKind?: 'health' | 'motor' | 'life'
  /** One-tap TPA/insurer emergency helpline — only meaningful alongside insuranceKind: 'health'. */
  emergencyPhone?: string
  // --- vehicle_rc-only fields (present when recordType === 'vehicle_rc'). title = vehicle name/model, documentNumber = registration number, expiryDate = RC expiry. ---
  /** Friendly vehicle name (e.g. "Interceptor 650"). Mirrors `title`; absent on RCs saved before this field existed. */
  vehicleName?: string
  chassisNumber?: string
  engineNumber?: string
  /** id of the (separate) Insurance document covering this vehicle. */
  linkedInsuranceId?: number
  // --- driving_licence-only fields (present when recordType === 'driving_licence'). documentNumber = licence number, holderName = licence holder, expiryDate = valid till. ---
  issuingRto?: string
  // --- continuity_dossier-only fields (present when recordType === 'continuity_dossier') ---
  sumAssuredOrFacility?: string
  nomineeName?: string
  nomineeRelationship?: string
  claimsHelpline?: string
  // --- physical_asset-only fields (present when recordType === 'physical_asset') ---
  physicalLocation?: string
  backupCustodian?: string
  /** Schema-driven records (see utils/recordSchemas.ts) keep their optional fields here, keyed by field id. */
  details?: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface Contact {
  id: number
  isSample?: boolean
  name: string
  relationship: string
  phone: string
  email: string
  notes: string
  createdAt: string
  updatedAt: string
}

export const CADENCE_CATEGORIES = ['appliance', 'vehicle', 'finance', 'home'] as const

export type CadenceCategory = (typeof CADENCE_CATEGORIES)[number]

export interface CadenceHistoryEntry {
  completedDate: string
}

/** Pre-completion state, kept only while the most recent completion is still undoable from the row toggle. */
export interface CadenceUndoSnapshot {
  prevDueDate: string
  prevCompletedDate: string
}

/** A recurring household task (filter swaps, SIP audits, vehicle servicing) tracked by the Household Radar. */
export interface Cadence {
  id?: number
  title: string
  category: CadenceCategory
  frequencyMonths: number
  lastCompletedDate: string
  nextDueDate: string
  /** Day of month (1–31) the obligation is really due on, so Feb's 28th doesn't permanently displace a 31st. */
  anchorDay?: number
  /** Local YYYY-MM-DD the obligation was last completed. */
  lastPaidDate?: string
  serviceContact?: string
  notes?: string
  /** Optional cost shown on the Radar row (e.g. an SIP amount or service cost). */
  amount?: number
  /** Whether `amount` is money going out (default) or coming in. */
  flowType?: 'outgo' | 'incoming'
  history?: CadenceHistoryEntry[]
  pendingUndo?: CadenceUndoSnapshot
  /** Stable cross-device id (the numeric `id` is local). Stamped on every new cadence; older rows without one never sync. */
  syncId?: string
  /** Stamped on every change; last-write-wins when Owner and Co-Owner edit the same task. */
  updatedAt?: string
  /** Set on tasks imported from (or created inside) a paired vault; absent = this device's own schedule. */
  sourceVaultId?: string
  /** Device-only: never leaves this device. Absent = shared with Co-Owners. */
  isPrivate?: boolean
  isSample?: boolean
}

/** A pre-v4 "vehicle dossier": RC and motor insurance bundled into one record. */
export type LegacyVehicleDossier = Omit<VaultDocument, 'recordType'> & {
  recordType: 'vehicle_dossier'
  motorInsurer?: string
  motorPolicyNumber?: string
  rsaPhone?: string
}

export function isLegacyVehicleDossier(doc: { recordType?: string }): doc is LegacyVehicleDossier {
  return doc.recordType === 'vehicle_dossier'
}

/**
 * The single definition of the vehicle/insurance split, shared by the Dexie v4
 * upgrade and by backup / paper-QR restore. Returns the upgraded `vehicle_rc`
 * record (id preserved) and, if the dossier carried insurance details, a new
 * Insurance record (no id yet — the caller adds it and links it back).
 */
export function splitLegacyVehicleDossier(doc: LegacyVehicleDossier): {
  vehicle: VaultDocument
  insurance?: Omit<VaultDocument, 'id'>
} {
  const { motorInsurer, motorPolicyNumber, rsaPhone, ...rest } = doc
  const vehicle: VaultDocument = { ...rest, recordType: 'vehicle_rc' }
  if (!motorInsurer?.trim() && !motorPolicyNumber?.trim()) return { vehicle }
  return {
    vehicle,
    insurance: {
      title: motorInsurer?.trim() ? `${motorInsurer.trim()} Motor Policy` : 'Motor Insurance Policy',
      category: 'Insurance',
      documentNumber: motorPolicyNumber?.trim() ?? '',
      issuedDate: null,
      expiryDate: null,
      notes: '',
      supportContact: rsaPhone?.trim() || undefined,
      isImportantForEmergency: false,
      insuranceKind: 'motor',
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    },
  }
}

/**
 * Writes restored documents, upgrading any legacy vehicle dossiers on the way
 * in. Idempotent: if the vehicle already exists locally with a live linked
 * policy (e.g. an older paper QR restored over an already-migrated vault), that
 * policy is updated in place instead of a duplicate being created.
 * Must run inside a 'rw' transaction on `documents`.
 */
export async function putRestoredDocuments(docs: (VaultDocument | LegacyVehicleDossier)[]): Promise<void> {
  const legacy = docs.filter(isLegacyVehicleDossier)
  const current = docs.filter((doc): doc is VaultDocument => !isLegacyVehicleDossier(doc))
  await db.documents.bulkPut(current)

  for (const doc of legacy) {
    const { vehicle, insurance } = splitLegacyVehicleDossier(doc)
    if (insurance) {
      const existingLink = (await db.documents.get(vehicle.id))?.linkedInsuranceId
      const existingPolicy = existingLink !== undefined ? await db.documents.get(existingLink) : undefined
      if (existingPolicy) {
        await db.documents.update(existingPolicy.id, insurance)
        vehicle.linkedInsuranceId = existingPolicy.id
      } else {
        vehicle.linkedInsuranceId = await db.documents.add(insurance as VaultDocument)
      }
    }
    await db.documents.put(vehicle)
  }
}

/**
 * A vault shared WITH this device (this device is the Co-Owner or Trusted Viewer). Keyed by the other vault's id.
 * The CryptoKey is stored non-extractable: IndexedDB persists the key object itself, so its bytes never reach
 * localStorage, JS strings or a backup.
 */
export interface PairedVault {
  vaultId: string
  label: string
  role: 'co_owner' | 'trusted_viewer'
  cryptoKey: CryptoKey
  /** Names the relay mailbox with `vaultId`. Absent when the code predates Track E4: re-pair to sync. */
  pairingId?: string
  /** Authorises this device's writes to the Co-Owner upstream mailbox (Co-Owner vaults only). */
  upstreamToken?: string
  /** Co-Owner device: the member (owner's canonical id, not namespaced) and name this device was invited as. */
  linkedMemberId?: string
  linkedMemberName?: string
  /** True once the "Who's using this device?" fallback has been answered or skipped. */
  linkedMemberPrompted?: boolean
  /** Ids written by the last pull, so a later pull can remove what the owner deleted without touching rows created here. */
  syncedIds?: { members: string[]; assets: string[]; records: string[]; cadences?: string[] }
  pairedAt: number
  lastSyncedAt?: number
}

/** A pairing this device (the owner) handed out. One row per paired person, since they all share this device's vaultId. */
export interface IssuedPairing {
  pairingId: string
  /** This device's own vault id (the same for every pairing it issues). */
  vaultId: string
  label: string
  role: 'co_owner' | 'trusted_viewer'
  /** Kept so Track E4 can encrypt envelopes for this peer; deleting the row stops sending to them. */
  cryptoKey: CryptoKey
  /** Random secret that authorises writes to this pairing's relay mailbox (the relay stores only its hash). Absent on pre-E4 rows, which cannot sync. */
  writeToken?: string
  /** Co-Owner invites: who the owner said it was for. */
  linkedMemberId?: string
  linkedMemberName?: string
  pairedAt: number
  lastSyncedAt?: number
}

/** Local log of rows this device deleted, so deletions can travel in sync envelopes. Pruned after 90 days. */
export interface DeletedTombstone {
  id: string
  table: 'household_members' | 'household_assets' | 'household_records' | 'cadences'
  deletedAt: number
}

class ChitravaultDB extends Dexie {
  deleted_tombstones!: EntityTable<DeletedTombstone, 'id'>
  documents!: EntityTable<VaultDocument, 'id'>
  contacts!: EntityTable<Contact, 'id'>
  cadences!: EntityTable<Cadence, 'id'>
  household_members!: EntityTable<HouseholdMember, 'id'>
  household_assets!: EntityTable<HouseholdAsset, 'id'>
  household_records!: EntityTable<HouseholdRecord, 'id'>
  paired_vaults!: EntityTable<PairedVault, 'vaultId'>
  issued_pairings!: EntityTable<IssuedPairing, 'pairingId'>

  constructor() {
    // Preview/sandbox build: a separate database from production's 'chitravault', so this branch never reads or writes live data.
    super('chitravault')

    this.version(1).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
    })

    // v2: index recordType so specialized records (e.g. the Emergency Health
    // Note) can be looked up directly instead of scanning every document.
    this.version(2).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
    })

    // v3: Household Radar — recurring maintenance/finance cadences.
    this.version(3).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
      cadences: '++id, category, nextDueDate',
    })

    // v4: Vehicle RC becomes a first-class record. Legacy "vehicle dossiers"
    // bundled motor insurance into the vehicle; split that out into its own
    // Insurance document and link the two.
    this.version(4)
      .stores({
        documents:
          '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
        contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
        cadences: '++id, category, nextDueDate',
      })
      .upgrade(async (tx) => {
        const table = tx.table('documents')
        const legacy = (await table.toArray()).filter(isLegacyVehicleDossier)
        for (const doc of legacy) {
          const { vehicle, insurance } = splitLegacyVehicleDossier(doc)
          const linkedInsuranceId = insurance ? await table.add(insurance) : undefined
          await table.put({ ...vehicle, linkedInsuranceId })
        }
      })

    // v5: the household data model (members, assets and their records). Purely
    // additive: the existing tables are re-declared unchanged and nothing is
    // cleared or migrated here — legacy rows are copied by
    // migrateLegacyDocumentsIfNeeded() and stay in `documents` as a safety copy.
    // Dexie names an index after its property, so the owner / category lookups
    // are the `ownerId` and `category` indexes.
    this.version(5).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
      cadences: '++id, category, nextDueDate',
      household_members: 'id',
      household_assets: 'id',
      household_records: 'id, ownerId, category',
    })

    // v6 (Track E3): paired vaults and the pairings this device issued. Purely additive; existing tables are
    // re-declared unchanged. `sourceVaultId` on household rows needs no index (it is filtered in memory).
    this.version(6).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
      cadences: '++id, category, nextDueDate',
      household_members: 'id',
      household_assets: 'id',
      household_records: 'id, ownerId, category',
      paired_vaults: 'vaultId',
      issued_pairings: 'pairingId',
    })

    // v7 (Track E5): deletion tombstones. Additive.
    this.version(7).stores({
      documents:
        '++id, title, category, documentNumber, issuedDate, expiryDate, isImportantForEmergency, recordType, createdAt, updatedAt',
      contacts: '++id, name, relationship, phone, email, createdAt, updatedAt',
      cadences: '++id, category, nextDueDate',
      household_members: 'id',
      household_assets: 'id',
      household_records: 'id, ownerId, category',
      paired_vaults: 'vaultId',
      issued_pairings: 'pairingId',
      deleted_tombstones: 'id, deletedAt',
    })
  }
}

export const db = new ChitravaultDB()
