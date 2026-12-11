import { db, putRestoredDocuments, type Cadence, type Contact, type VaultDocument } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'
import { migrateLegacyDocumentsIfNeeded } from './householdMigration'
import { untracked } from './changeTracking'
import { recordBackup } from './backupHealth'
import { encryptVaultToKosh } from './koshCryptoBackup'
import { getOnboardingState, restoreOnboardingState, type OnboardingState } from './onboardingState'
import { ANCHOR_STORAGE_KEY } from './radarCycles'
import { AUDIO_KEY, HAPTIC_KEY } from './tacticalFeedback'

const BACKUP_VERSION = 1

interface SerializedImage {
  base64: string
  type: string
}

/** A VaultDocument as it appears in a backup file — blobs can't survive JSON, so they're base64-encoded. */
type SerializedDocument = Omit<VaultDocument, 'imageBlob' | 'attachments'> & {
  imageBlob?: SerializedImage | null
  attachments?: SerializedImage[]
}

/** A HouseholdRecord as it appears in a backup file — uploaded photos / PDFs are base64-encoded like document attachments. */
type SerializedHouseholdRecord = Omit<HouseholdRecord, 'attachments'> & { attachments?: SerializedImage[] }

export interface VaultBackup {
  version: number
  exportedAt: string
  data: {
    documents: SerializedDocument[]
    contacts: Contact[]
    /** Optional for forward/backward compatibility — older or hand-crafted backups may omit it. */
    onboarding?: OnboardingState
    /** The Schedule: recurring and one-time tasks (the `cadences` table). Absent from backups made before schedules were included. */
    tasks?: Cadence[]
    /** Whitelisted localStorage preferences. Absent from older backups. */
    preferences?: Record<string, string>
    /** The household data model. Absent from older backups, in which case it is rebuilt from the restored documents. */
    householdMembers?: HouseholdMember[]
    householdAssets?: HouseholdAsset[]
    householdRecords?: SerializedHouseholdRecord[]
  }
}

/**
 * The only localStorage keys a backup carries. Deliberately excludes the
 * PIN / biometric configuration: restoring a backup must never overwrite (or
 * be a way around) this device's lock.
 */
const PREFERENCE_KEYS = [ANCHOR_STORAGE_KEY, AUDIO_KEY, HAPTIC_KEY] as const

function readPreferences(): Record<string, string> {
  const preferences: Record<string, string> = {}
  for (const key of PREFERENCE_KEYS) {
    try {
      const value = localStorage.getItem(key)
      if (value !== null) preferences[key] = value
    } catch {
      // Storage unavailable — skip.
    }
  }
  return preferences
}

function restorePreferences(preferences: Record<string, unknown> | undefined) {
  if (!preferences) return
  for (const key of PREFERENCE_KEYS) {
    const value = preferences[key]
    if (typeof value !== 'string') continue
    try {
      localStorage.setItem(key, value)
    } catch {
      // Storage unavailable — the preference just won't carry over.
    }
  }
}

/** Total records a backup carries (what the .kosh envelope and the restore toast report). */
export function countBackupRecords(backup: VaultBackup): number {
  return backup.data.documents.length + backup.data.contacts.length + (backup.data.tasks?.length ?? 0)
}

export class VaultBackupError extends Error {}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      // Strip the "data:<mime>;base64," prefix — the mime type is stored separately.
      const commaIndex = result.indexOf(',')
      resolve(commaIndex === -1 ? result : result.slice(commaIndex + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Could not read attached image.'))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type })
}

/** Assembles the full backup payload in memory — split out from exportVaultBackup so it's independently testable. */
export async function buildVaultBackup(): Promise<VaultBackup> {
  const [documents, contacts, tasks, householdMembers, householdAssets, householdRecords] = await Promise.all([
    db.documents.toArray(),
    db.contacts.toArray(),
    // Own schedule only: tasks imported from a paired vault belong to that vault and re-sync.
    db.cadences.filter((c) => !c.sourceVaultId).toArray(),
    // Only this device's own household: data imported from paired vaults belongs to those vaults, and paired
    // vault keys (`paired_vaults` / `issued_pairings`) are deliberately never part of a backup.
    db.household_members.filter((m) => !m.sourceVaultId).toArray(),
    db.household_assets.filter((a) => !a.sourceVaultId).toArray(),
    db.household_records.filter((r) => !r.sourceVaultId).toArray(),
  ])

  const serializedDocuments = await Promise.all(
    documents.map(async (doc): Promise<SerializedDocument> => {
      const { imageBlob, attachments, ...rest } = doc
      const serialize = async (blob: Blob): Promise<SerializedImage> => ({
        base64: await blobToBase64(blob),
        type: blob.type,
      })
      return {
        ...rest,
        imageBlob: imageBlob ? await serialize(imageBlob) : null,
        attachments: attachments ? await Promise.all(attachments.map(serialize)) : undefined,
      }
    }),
  )

  const serializedHouseholdRecords = await Promise.all(
    householdRecords.map(async (record): Promise<SerializedHouseholdRecord> => {
      const { attachments, ...rest } = record
      return {
        ...rest,
        attachments: attachments?.length
          ? await Promise.all(attachments.map(async (blob) => ({ base64: await blobToBase64(blob), type: blob.type })))
          : undefined,
      }
    }),
  )

  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      documents: serializedDocuments,
      contacts,
      onboarding: getOnboardingState(),
      tasks,
      preferences: readPreferences(),
      householdMembers,
      householdAssets,
      householdRecords: serializedHouseholdRecords,
    },
  }
}

/**
 * Builds a backup sealed with a user-entered passphrase (PBKDF2-SHA-256 + AES-256-GCM, see koshCryptoBackup) and
 * downloads it as kosh-backup-YYYY-MM-DD.kosh. Household tables only: `paired_vaults` / `issued_pairings` are never
 * included. Returns the file so the caller can offer the mobile share sheet too.
 */
export async function exportVaultBackup(passphrase: string): Promise<File> {
  const backup = await buildVaultBackup()
  const dateStamp = backup.exportedAt.slice(0, 10) // YYYY-MM-DD
  const body = await encryptVaultToKosh(backup, passphrase, { exportedAt: backup.exportedAt, recordCount: countBackupRecords(backup) })
  const file = new File([body], `kosh-backup-${dateStamp}.kosh`, { type: 'application/octet-stream' })
  const url = URL.createObjectURL(file)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
    link.remove()
    recordBackup()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return file
}

/** Opens the OS share sheet with the backup file when the browser supports sharing files. */
export async function shareBackupFile(file: File): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.canShare?.({ files: [file] })) return false
  try {
    await navigator.share({ files: [file], title: 'Kosh backup' })
    return true
  } catch {
    return false // dismissed
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Structural validation — enough to reject garbage/foreign JSON without needing a full schema validator. */
function assertIsVaultBackup(value: unknown): asserts value is VaultBackup {
  if (!isPlainRecord(value)) {
    throw new VaultBackupError('This file is not a recognized KOSH backup.')
  }
  if (typeof value.version !== 'number' || typeof value.exportedAt !== 'string') {
    throw new VaultBackupError('This file is not a recognized KOSH backup.')
  }
  if (value.version > BACKUP_VERSION) {
    throw new VaultBackupError('This backup was made with a newer version of KOSH.')
  }
  if (!isPlainRecord(value.data)) {
    throw new VaultBackupError('This backup is missing its data section.')
  }
  const { documents, contacts } = value.data
  if (!Array.isArray(documents) || !documents.every(isPlainRecord)) {
    throw new VaultBackupError('This backup’s documents are malformed.')
  }
  if (!Array.isArray(contacts) || !contacts.every(isPlainRecord)) {
    throw new VaultBackupError('This backup’s contacts are malformed.')
  }
  // Optional sections: absent in older backups (fine), but if present they must be well-formed.
  const { tasks, preferences } = value.data
  const isTask = (task: unknown) =>
    isPlainRecord(task) &&
    typeof task.title === 'string' &&
    typeof task.nextDueDate === 'string' &&
    typeof task.frequencyMonths === 'number'
  if (tasks !== undefined && (!Array.isArray(tasks) || !tasks.every(isTask))) {
    throw new VaultBackupError('This backup’s schedule is malformed.')
  }
  if (preferences !== undefined && !isPlainRecord(preferences)) {
    throw new VaultBackupError('This backup’s preferences are malformed.')
  }
  const { householdMembers, householdAssets, householdRecords } = value.data
  const isRow = (row: unknown) => isPlainRecord(row) && typeof row.id === 'string'
  for (const rows of [householdMembers, householdAssets, householdRecords]) {
    if (rows !== undefined && (!Array.isArray(rows) || !rows.every(isRow))) {
      throw new VaultBackupError('This backup’s household data is malformed.')
    }
  }
}

/** Parses and validates an uploaded backup file's text content. Throws VaultBackupError on anything malformed. */
export function parseVaultBackup(json: string): VaultBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new VaultBackupError('This file is not valid JSON.')
  }
  assertIsVaultBackup(parsed)
  return parsed
}

/**
 * Replaces the entire vault (documents + contacts + schedule) with the
 * contents of a validated backup, inside a single transaction, then restores
 * onboarding progress and preferences. This is a full restore, not a merge —
 * existing data is cleared first.
 *
 * A backup made before schedules were included has no `tasks`; in that case
 * the current schedule is left exactly as it is rather than wiped.
 */
export async function restoreVaultBackup(backup: VaultBackup): Promise<void> {
  const documents: VaultDocument[] = backup.data.documents.map((doc) => {
    const { imageBlob, attachments, ...rest } = doc
    return {
      ...rest,
      imageBlob: imageBlob ? base64ToBlob(imageBlob.base64, imageBlob.type) : undefined,
      attachments: attachments?.map((a) => base64ToBlob(a.base64, a.type)),
    }
  })

  const tasks = backup.data.tasks
  // An older backup has no household data: the household stores are emptied (they described the vault being replaced)
  // and rebuilt from the restored documents just below.
  const { householdMembers = [], householdAssets = [] } = backup.data
  const householdRecords: HouseholdRecord[] = (backup.data.householdRecords ?? []).map((record) => ({
    ...record,
    attachments: record.attachments?.map((a) => base64ToBlob(a.base64, a.type)),
  }))

  await untracked(() => db.transaction(
    'rw',
    [db.documents, db.contacts, db.cadences, db.household_members, db.household_assets, db.household_records, db.deleted_tombstones],
    async () => {
    await db.deleted_tombstones.clear()
    await db.documents.clear()
    await db.contacts.clear()
    await putRestoredDocuments(documents)
    await db.contacts.bulkAdd(backup.data.contacts)
    if (tasks) {
      await db.cadences.filter((c) => !c.sourceVaultId).delete()
      // Fresh local ids: the backup's may collide with tasks imported from a paired vault.
      await db.cadences.bulkAdd(tasks.map(({ id: _id, ...rest }) => rest as Cadence))
    }
    await db.household_members.filter((m) => !m.sourceVaultId).delete()
    await db.household_assets.filter((a) => !a.sourceVaultId).delete()
    await db.household_records.filter((r) => !r.sourceVaultId).delete()
    await db.household_members.bulkAdd(householdMembers)
    await db.household_assets.bulkAdd(householdAssets)
    await db.household_records.bulkAdd(householdRecords)
  },
  ))

  // Backups without household data (or none to speak of) get it rebuilt from the documents just restored.
  await migrateLegacyDocumentsIfNeeded()

  if (backup.data.onboarding) {
    restoreOnboardingState(backup.data.onboarding)
  }
  restorePreferences(backup.data.preferences)
}

// --- Paper QR cold-storage backup (Pillar 3: Continuity) ---------------------
//
// A second, independent backup path from the JSON export above: a compact,
// passphrase-encrypted payload small enough to fit in a single QR code and be
// printed on paper. Uses only native Web Crypto / Compression Streams APIs —
// no server, no third-party crypto library.

const PBKDF2_ITERATIONS = 100_000
const SALT_BYTES = 16
const IV_BYTES = 12

export interface VaultQRPayload {
  version: number
  timestamp: number
  documents: Omit<VaultDocument, 'imageBlob' | 'attachments'>[]
  cadences: Cadence[]
}

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function gzipCompress(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function gzipDecompress(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/**
 * Builds a compact, gzip-compressed, AES-256-GCM-encrypted snapshot of the
 * vault's text metadata (documents minus their heavy photo blobs, plus
 * cadences) and returns it as a single `salt:iv:ciphertext` base64 string —
 * small enough to encode into one QR code.
 */
export async function generateVaultQR(passphrase: string): Promise<string> {
  const [documents, cadences] = await Promise.all([db.documents.toArray(), db.cadences.toArray()])
  const strippedDocuments = documents.map(({ imageBlob: _imageBlob, attachments: _attachments, ...rest }) => rest)

  const payload: VaultQRPayload = {
    version: 1,
    timestamp: Date.now(),
    documents: strippedDocuments,
    cadences,
  }

  const compressed = await gzipCompress(new TextEncoder().encode(JSON.stringify(payload)))

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const key = await deriveAesKey(passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, compressed as BufferSource)

  return `${bufferToBase64(salt)}:${bufferToBase64(iv)}:${bufferToBase64(ciphertext)}`
}

/**
 * Reverses `generateVaultQR`: decrypts, decompresses, and `bulkPut`s the
 * documents/cadences back into Dexie. This upserts by existing id rather
 * than wiping the vault first, so restoring from an older paper sheet merges
 * cleanly with anything saved since.
 */
export async function restoreVaultFromQR(payloadString: string, passphrase: string): Promise<void> {
  const parts = payloadString.split(':')
  if (parts.length !== 3) {
    throw new VaultBackupError('This QR code is not a recognized KOSH recovery sheet.')
  }
  const [saltB64, ivB64, ciphertextB64] = parts

  let compressed: Uint8Array
  try {
    const salt = base64ToBytes(saltB64)
    const iv = base64ToBytes(ivB64)
    const ciphertext = base64ToBytes(ciphertextB64)
    const key = await deriveAesKey(passphrase, salt)
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, ciphertext as BufferSource)
    compressed = new Uint8Array(decrypted)
  } catch {
    throw new VaultBackupError('Incorrect custodian passkey, or this recovery code is corrupted.')
  }

  let payload: VaultQRPayload
  try {
    const json = new TextDecoder().decode(await gzipDecompress(compressed))
    payload = JSON.parse(json)
  } catch {
    throw new VaultBackupError('Recovery data is corrupted and could not be read.')
  }

  await db.transaction('rw', db.documents, db.cadences, async () => {
    await putRestoredDocuments(payload.documents as VaultDocument[])
    await db.cadences.bulkPut(payload.cadences)
  })
}
