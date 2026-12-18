import type { Cadence } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'
import { isPrivateRecord, isSharedWithTrusted } from './recordFlags'

/**
 * Track E2: zero-knowledge sync envelopes. Native WebCrypto only (AES-256-GCM); no dependencies, no network.
 *
 * What may leave this device is decided HERE, before serialisation, from the records' own flags:
 *  - `isPrivate` (or legacy `visibility === 'private'`) records never leave, for any role.
 *  - Legacy `db.documents` rows, cold-storage recovery secrets, PIN data and attachment blobs are not part of the
 *    input type at all, so they cannot be serialised by accident.
 *  - `co_owner` gets every non-private record plus members and assets; `trusted_viewer` gets only
 *    `!isPrivate && shareWithTrusted` records plus the names of the members / assets they reference.
 */

export type SyncRole = 'co_owner' | 'trusted_viewer'

const ENVELOPE_VERSION = 1
const PAIRING_PREFIX = 'KOSH1.'
const KEY_BYTES = 32 // AES-256
const IV_BYTES = 12 // 96-bit GCM nonce
const VAULT_ID_KEY = 'kosh_vault_id'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export class EnvelopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnvelopeError'
  }
}

const isRole = (value: unknown): value is SyncRole => value === 'co_owner' || value === 'trusted_viewer'
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

// --- Base64 / Base64Url -------------------------------------------------------------

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  // Chunked: spreading a multi-megabyte array into fromCharCode overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  let binary: string
  try {
    binary = atob(base64)
  } catch {
    throw new EnvelopeError('Malformed base64 data.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new EnvelopeError('Malformed base64url data.')
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  return fromBase64(padded + '='.repeat((4 - (padded.length % 4)) % 4))
}

// --- Vault id + pairing bundles -----------------------------------------------------

/** A stable random id for this vault, created on first use. It identifies the vault across paired devices; it is not a secret. */
export function getOrCreateVaultId(): string {
  try {
    const existing = localStorage.getItem(VAULT_ID_KEY)
    if (existing) return existing
    const created = crypto.randomUUID()
    localStorage.setItem(VAULT_ID_KEY, created)
    return created
  } catch {
    return crypto.randomUUID() // storage unavailable: a one-off id still yields a usable (if unrepeatable) bundle
  }
}

const aesKeyAlgorithm = { name: 'AES-GCM', length: 256 } as const

/** What an owner with no named primary member calls their vault. A receiving device treats it as "no name given". */
export const GENERIC_VAULT_NAME = 'My Household'
const MAX_VAULT_NAME = 60

/** The pairing id names the relay mailbox (Track E4). It comes from a scanned code, so only a plain id shape is accepted. */
export function cleanPairingId(raw: unknown): string | undefined {
  return typeof raw === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(raw) ? raw : undefined
}

/** A display name from a pairing code is untrusted input: strip control characters, trim, cap the length. */
export function cleanVaultName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_VAULT_NAME)
  return cleaned || undefined
}

/** A member id from a scanned code is untrusted: only a plain id shape is accepted. */
export function cleanMemberId(raw: unknown): string | undefined {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(raw) ? raw : undefined
}

/** Which household member (or just a label) a Co-Owner invite was issued to. */
export interface LinkedMember {
  id?: string
  name?: string
}

export interface PairingBundle {
  /** `KOSH1.` + base64url(JSON { v, vaultId, role, key }). Meant to be shown once as a QR code (Track E3). */
  pairingPayload: string
  /** The same key, re-imported non-extractable: usable on this device but impossible to export again. */
  cryptoKey: CryptoKey
}

/**
 * Creates a fresh random AES-256-GCM key for one paired device. The key is extractable only for the moment it is
 * exported into `pairingPayload`; the returned `cryptoKey` is a non-extractable copy. Each call yields an
 * independent key, so a Trusted Viewer's key can never open a Co-Owner envelope.
 */
export async function generatePairingBundle(
  role: SyncRole,
  vaultId: string = getOrCreateVaultId(),
  vaultName?: string,
  pairingId?: string,
  linked?: LinkedMember,
): Promise<PairingBundle> {
  if (!isRole(role)) throw new EnvelopeError('Unknown pairing role.')
  const extractable = await crypto.subtle.generateKey(aesKeyAlgorithm, true, ['encrypt', 'decrypt'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', extractable))
  try {
    // `vaultName` is display-only (it lets the other device label this vault); it is not part of the key.
    const name = cleanVaultName(vaultName)
    const pairingPayload =
      PAIRING_PREFIX + toBase64Url(encoder.encode(JSON.stringify({ v: ENVELOPE_VERSION, vaultId, role, key: toBase64Url(raw), ...(name ? { vaultName: name } : {}), ...(cleanPairingId(pairingId) ? { pairingId: cleanPairingId(pairingId) } : {}), ...(role === 'co_owner' && cleanMemberId(linked?.id) ? { linkedMemberId: cleanMemberId(linked?.id) } : {}), ...(role === 'co_owner' && cleanVaultName(linked?.name) ? { linkedMemberName: cleanVaultName(linked?.name) } : {}) })))
    const cryptoKey = await crypto.subtle.importKey('raw', raw, aesKeyAlgorithm, false, ['encrypt', 'decrypt'])
    return { pairingPayload, cryptoKey }
  } finally {
    raw.fill(0)
  }
}

export interface ImportedPairing {
  vaultId: string
  role: SyncRole
  /** The owner's suggested name for this vault, when the code carried one (older codes have none). */
  vaultName?: string
  /** Identifies this pairing's relay mailbox; absent on codes made before Track E4 (those cannot sync and must be re-paired). */
  pairingId?: string
  /** Co-Owner invites only: the member profile this device belongs to (owner's canonical id) and a display name. */
  linkedMemberId?: string
  linkedMemberName?: string
  /** Non-extractable: once stored on the paired device the key material cannot be read back out. */
  cryptoKey: CryptoKey
}

/** Parses a scanned pairing payload and imports its key as non-extractable. Throws `EnvelopeError` on anything malformed. */
export async function importPairingBundle(pairingPayload: string): Promise<ImportedPairing> {
  if (typeof pairingPayload !== 'string' || !pairingPayload.startsWith(PAIRING_PREFIX)) throw new EnvelopeError('Not a KOSH pairing code.')
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(fromBase64Url(pairingPayload.slice(PAIRING_PREFIX.length))))
  } catch (error) {
    throw error instanceof EnvelopeError ? error : new EnvelopeError('Pairing code is corrupted.')
  }
  if (!isObject(parsed) || parsed.v !== ENVELOPE_VERSION) throw new EnvelopeError('Unsupported pairing code version.')
  const { vaultId, role, key } = parsed
  if (typeof vaultId !== 'string' || !vaultId || !isRole(role) || typeof key !== 'string') throw new EnvelopeError('Pairing code is incomplete.')
  const raw = fromBase64Url(key)
  try {
    if (raw.length !== KEY_BYTES) throw new EnvelopeError('Pairing key has the wrong length.')
    return { vaultId, role, vaultName: cleanVaultName(parsed.vaultName), pairingId: cleanPairingId(parsed.pairingId), ...(role === 'co_owner' ? { linkedMemberId: cleanMemberId(parsed.linkedMemberId), linkedMemberName: cleanVaultName(parsed.linkedMemberName) } : {}), cryptoKey: await crypto.subtle.importKey('raw', raw, aesKeyAlgorithm, false, ['encrypt', 'decrypt']) }
  } finally {
    raw.fill(0)
  }
}

// --- Envelope payload ---------------------------------------------------------------

/** Largest single photo / PDF that travels in an envelope. Bigger files stay on their device (metadata still syncs). */
export const MAX_SYNC_ATTACHMENT_BYTES = Math.round(1.5 * 1024 * 1024)
/** Raw bytes of attachments per envelope, so one mailbox stays well inside the relay's limit. Files past it are skipped like oversized ones. */
export const SYNC_ATTACHMENT_BUDGET_BYTES = 8 * 1024 * 1024

/** An attachment as it travels. `data` (base64) is absent when the file was skipped; type and size always sync. */
export interface SyncAttachment {
  type: string
  size: number
  data?: string
}

/** A record as it travels: attachments as base64, no pointer into the (never synced) legacy document store, no legacy tier. */
export type SyncRecord = Omit<HouseholdRecord, 'attachments' | 'attachmentId' | 'legacyDocumentId' | 'visibility' | 'isPrivate' | 'skippedAttachments'> & { attachments?: SyncAttachment[] }
/** What a Trusted Viewer learns about a member / asset: just enough to label records. */
export type SyncMemberRef = Pick<HouseholdMember, 'id' | 'name' | 'role'>
export type SyncAssetRef = Pick<HouseholdAsset, 'id' | 'name' | 'type'>

export interface SyncPayload {
  schema: 1
  vaultId: string
  role: SyncRole
  /** ISO time the payload was assembled. */
  generatedAt: string
  members: (HouseholdMember | SyncMemberRef)[]
  assets: (HouseholdAsset | SyncAssetRef)[]
  records: SyncRecord[]
  /** Shared schedule tasks (co_owner envelopes only). */
  cadences?: SyncCadence[]
  /** Ids deleted by the sender (Track E5). Only `co_owner` envelopes carry them. */
  deletedIds?: DeletedIds
}

export interface DeletedIds {
  members: string[]
  assets: string[]
  records: string[]
  /** `syncId`s of deleted schedule tasks. */
  cadences?: string[]
}

/** A schedule task as it travels: keyed by `syncId`, no local numeric id, no privacy / space tags. */
export type SyncCadence = Omit<Cadence, 'id' | 'sourceVaultId' | 'isPrivate' | 'isSample'> & { syncId: string; updatedAt: string }

/** The only data an envelope can be built from. Deliberately has no slot for `db.documents` or recovery secrets. */
export interface SyncSource {
  vaultId: string
  members: HouseholdMember[]
  assets: HouseholdAsset[]
  records: HouseholdRecord[]
  cadences?: Cadence[]
  deletedIds?: DeletedIds
}

export interface EncryptedEnvelope {
  version: 1
  role: SyncRole
  /** Base64, 96-bit, fresh per envelope. */
  iv: string
  /** Base64 AES-256-GCM ciphertext (includes the auth tag). */
  ciphertext: string
  /** ISO time the envelope was built; authenticated together with `version` and `role`. */
  timestamp: string
}

function toSyncRecord(record: HouseholdRecord): SyncRecord {
  // Destructured away rather than deleted: the omitted fields can never ride along in `rest`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { attachments, attachmentId, legacyDocumentId, visibility, isPrivate, skippedAttachments, ...rest } = record
  // Normalise a legacy `visibility === 'trusted'` into the flag so receivers only need to know one scheme.
  return { ...rest, shareWithTrusted: isSharedWithTrusted(record) || undefined }
}

/** Shared tasks only: stamped with a syncId, not private, not sample. Legacy tasks (no syncId) stay on their device. */
function toSyncCadences(cadences: Cadence[]): SyncCadence[] {
  const out: SyncCadence[] = []
  for (const c of cadences) {
    if (!c.syncId || c.isPrivate || c.isSample) continue
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, sourceVaultId, isPrivate, isSample, ...rest } = c
    out.push({ ...rest, syncId: c.syncId, updatedAt: c.updatedAt ?? new Date(0).toISOString() })
  }
  return out
}

/** Pure selection step: which of this device's data a given role may receive. Private records are dropped first, for every role. */
export function selectForRole(role: SyncRole, source: SyncSource, now: Date = new Date()): SyncPayload {
  // Sample rows (Track F4) are demo data and never leave the device.
  const cadences = role === 'co_owner' ? toSyncCadences(source.cadences ?? []) : undefined
  source = { ...source, members: source.members.filter((m) => !m.isSample), assets: source.assets.filter((a) => !a.isSample), records: source.records.filter((r) => !r.isSample) }
  const shareable = source.records.filter((r) => !isPrivateRecord(r))
  const records = (role === 'co_owner' ? shareable : shareable.filter(isSharedWithTrusted)).map(toSyncRecord)

  let members: SyncPayload['members']
  let assets: SyncPayload['assets']
  if (role === 'co_owner') {
    members = source.members
    assets = source.assets
  } else {
    const owners = new Set(records.map((r) => r.ownerId))
    // Floater policies also reference covered members, so those names are included too.
    for (const r of records) {
      const covered = r.details?.covered_members
      if (Array.isArray(covered)) for (const id of covered) if (typeof id === 'string') owners.add(id)
    }
    members = source.members.filter((m) => owners.has(m.id)).map(({ id, name, role: memberRole }) => ({ id, name, role: memberRole }))
    assets = source.assets.filter((a) => owners.has(a.id)).map(({ id, name, type }) => ({ id, name, type }))
  }
  const deletedIds = role === 'co_owner' ? (source.deletedIds ?? { members: [], assets: [], records: [] }) : undefined
  return { schema: 1, vaultId: source.vaultId, role, generatedAt: now.toISOString(), members, assets, records, ...(cadences ? { cadences } : {}), ...(deletedIds ? { deletedIds } : {}) }
}

/** Adds the (compressed) photos and PDFs of every record that made it into the payload, within the per-file and per-envelope limits. */
async function attachFiles(payload: SyncPayload, source: SyncSource): Promise<void> {
  const files = new Map(source.records.map((r) => [r.id, r.attachments]))
  let budget = SYNC_ATTACHMENT_BUDGET_BYTES
  const missing = new Map(source.records.map((r) => [r.id, r.skippedAttachments]))
  for (const record of payload.records) {
    const blobs = files.get(record.id) ?? []
    // Files this device never received (the other side skipped them) are re-listed, so the receiver keeps its copy.
    const held = (missing.get(record.id) ?? []).map(({ type, size }) => ({ type, size }))
    if (blobs.length === 0 && held.length === 0) continue
    const wire: SyncAttachment[] = [...held]
    for (const blob of blobs) {
      if (blob.size > MAX_SYNC_ATTACHMENT_BYTES || blob.size > budget) {
        wire.push({ type: blob.type, size: blob.size })
        continue
      }
      budget -= blob.size
      wire.push({ type: blob.type, size: blob.size, data: toBase64(new Uint8Array(await blob.arrayBuffer())) })
    }
    record.attachments = wire
  }
}

/**
 * Turns an incoming record's attachments back into Blobs without ever losing a local file: a skipped (oversized)
 * attachment keeps the matching local Blob when there is one. `wire` undefined (an older sender) keeps all local files.
 * `skipped` lists the files that exist only on the sender's device.
 */
export function attachmentsFromWire(wire: SyncAttachment[] | undefined, local: Blob[] | undefined): { blobs: Blob[] | undefined; skipped: { type: string; size: number }[] } {
  if (wire === undefined) return { blobs: local, skipped: [] }
  const pool = [...(local ?? [])]
  const blobs: Blob[] = []
  const skipped: { type: string; size: number }[] = []
  for (const item of wire) {
    if (item.data !== undefined) {
      blobs.push(new Blob([fromBase64(item.data)], { type: item.type }))
      continue
    }
    const at = pool.findIndex((b) => b.size === item.size && b.type === item.type)
    if (at >= 0) blobs.push(pool.splice(at, 1)[0])
    else skipped.push({ type: item.type, size: item.size })
  }
  return { blobs: blobs.length > 0 ? blobs : undefined, skipped }
}

/** Bound into the GCM tag, so editing `version`, `role` or `timestamp` on an envelope makes it fail to open. */
const aadFor = (version: number, role: SyncRole, timestamp: string) => encoder.encode(`kosh-envelope|v${version}|${role}|${timestamp}`)

/** Filters `source` for `role`, serialises it and encrypts it with AES-256-GCM under a fresh random IV. */
export async function buildEncryptedEnvelope(role: SyncRole, key: CryptoKey, source: SyncSource, now: Date = new Date()): Promise<EncryptedEnvelope> {
  if (!isRole(role)) throw new EnvelopeError('Unknown envelope role.')
  const payload = selectForRole(role, source, now)
  await attachFiles(payload, source)
  const timestamp = now.toISOString()
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aadFor(ENVELOPE_VERSION, role, timestamp) },
    key,
    encoder.encode(JSON.stringify(payload)),
  )
  return { version: ENVELOPE_VERSION, role, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)), timestamp }
}

function parseEnvelope(value: unknown): EncryptedEnvelope {
  const raw = typeof value === 'string' ? (() => { try { return JSON.parse(value) as unknown } catch { throw new EnvelopeError('Envelope is not valid JSON.') } })() : value
  if (!isObject(raw)) throw new EnvelopeError('Envelope is malformed.')
  if (raw.version !== ENVELOPE_VERSION) throw new EnvelopeError('Unsupported envelope version.')
  if (!isRole(raw.role)) throw new EnvelopeError('Envelope has an unknown role.')
  if (typeof raw.iv !== 'string' || typeof raw.ciphertext !== 'string' || typeof raw.timestamp !== 'string') throw new EnvelopeError('Envelope is incomplete.')
  return { version: ENVELOPE_VERSION, role: raw.role, iv: raw.iv, ciphertext: raw.ciphertext, timestamp: raw.timestamp }
}

function validatePayload(value: unknown, envelope: EncryptedEnvelope): SyncPayload {
  if (!isObject(value) || value.schema !== 1) throw new EnvelopeError('Unsupported payload schema.')
  if (typeof value.vaultId !== 'string' || typeof value.generatedAt !== 'string') throw new EnvelopeError('Payload is incomplete.')
  if (value.role !== envelope.role) throw new EnvelopeError('Payload role does not match the envelope.')
  const { members, assets, records } = value
  if (!Array.isArray(members) || !Array.isArray(assets) || !Array.isArray(records)) throw new EnvelopeError('Payload lists are malformed.')
  for (const m of members) if (!isObject(m) || typeof m.id !== 'string' || typeof m.name !== 'string') throw new EnvelopeError('Payload has a malformed member.')
  for (const a of assets) if (!isObject(a) || typeof a.id !== 'string' || typeof a.name !== 'string') throw new EnvelopeError('Payload has a malformed asset.')
  for (const r of records) {
    if (!isObject(r) || typeof r.id !== 'string' || typeof r.ownerId !== 'string' || typeof r.subType !== 'string' || typeof r.title !== 'string' || typeof r.updatedAt !== 'string') {
      throw new EnvelopeError('Payload has a malformed record.')
    }
    if (r.attachments !== undefined) {
      if (!Array.isArray(r.attachments)) throw new EnvelopeError('Payload has malformed attachments.')
      for (const a of r.attachments) {
        if (!isObject(a) || typeof a.type !== 'string' || typeof a.size !== 'number' || (a.data !== undefined && typeof a.data !== 'string')) throw new EnvelopeError('Payload has a malformed attachment.')
      }
    }
    // Defence in depth: a conforming sender never emits these, so a peer that does is buggy or hostile.
    if (isPrivateRecord(r as unknown as HouseholdRecord)) throw new EnvelopeError('Payload contains a private record.')
    if (envelope.role === 'trusted_viewer' && r.shareWithTrusted !== true) throw new EnvelopeError('Payload contains a record not shared with Trusted.')
  }
  if (value.cadences !== undefined) {
    if (!Array.isArray(value.cadences)) throw new EnvelopeError('Payload tasks are malformed.')
    for (const c of value.cadences) {
      if (!isObject(c) || typeof c.syncId !== 'string' || typeof c.title !== 'string' || typeof c.nextDueDate !== 'string' || typeof c.updatedAt !== 'string' || typeof c.frequencyMonths !== 'number') {
        throw new EnvelopeError('Payload has a malformed task.')
      }
    }
  }
  const d = value.deletedIds
  if (d !== undefined) {
    const ok = (x: unknown) => Array.isArray(x) && x.every((i) => typeof i === 'string')
    if (!isObject(d) || !ok(d.members) || !ok(d.assets) || !ok(d.records) || (d.cadences !== undefined && !ok(d.cadences))) throw new EnvelopeError('Payload deletions are malformed.')
  }
  return value as unknown as SyncPayload
}

/** Decrypts and validates an envelope. Any failure (wrong key, tampering, bad structure) throws `EnvelopeError`. */
export async function openEncryptedEnvelope(input: unknown, key: CryptoKey): Promise<SyncPayload> {
  const envelope = parseEnvelope(input)
  const iv = fromBase64(envelope.iv)
  if (iv.length !== IV_BYTES) throw new EnvelopeError('Envelope IV has the wrong length.')
  let plaintext: ArrayBuffer
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aadFor(envelope.version, envelope.role, envelope.timestamp) },
      key,
      fromBase64(envelope.ciphertext),
    )
  } catch {
    throw new EnvelopeError('Could not decrypt: wrong key, or the envelope was altered.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(plaintext))
  } catch {
    throw new EnvelopeError('Decrypted payload is not valid JSON.')
  }
  return validatePayload(parsed, envelope)
}

// --- Self-check ---------------------------------------------------------------------

export interface RoundTripReport {
  ok: boolean
  checks: { name: string; ok: boolean }[]
}

/** Encrypt → decrypt for both roles on synthetic data, plus the failure paths. No Dexie, no storage of real data. */
export async function verifyEnvelopeRoundTrip(): Promise<RoundTripReport> {
  const stamp = '2026-01-01T00:00:00.000Z'
  const member = (id: string, name: string, role: HouseholdMember['role']): HouseholdMember => ({ id, name, role, dob: '1990-01-01', createdAt: stamp, updatedAt: stamp })
  const record = (id: string, ownerId: string, extra: Partial<HouseholdRecord>): HouseholdRecord => ({
    id, ownerId, category: 'banking', subType: 'savings_account', title: id, createdAt: stamp, updatedAt: stamp,
    attachments: [new Blob(['x'])], legacyDocumentId: '7', ...extra,
  })
  const source: SyncSource = {
    vaultId: 'verify-vault',
    members: [member('m1', 'Asha', 'self'), member('m2', 'Ravi', 'spouse')],
    assets: [{ id: 'a1', type: 'vehicle', name: 'Car', createdAt: stamp, updatedAt: stamp }],
    records: [
      record('shared', 'm1', {}),
      record('trusted', 'm1', { shareWithTrusted: true }),
      record('private', 'm2', { isPrivate: true, shareWithTrusted: true }),
      record('legacy-private', 'm2', { visibility: 'private' }),
      record('legacy-trusted', 'm1', { visibility: 'trusted' }),
    ],
  }
  const checks: RoundTripReport['checks'] = []
  const check = (name: string, ok: boolean) => checks.push({ name, ok })
  const rejects = async (work: () => Promise<unknown>) => {
    try {
      await work()
      return false
    } catch (error) {
      return error instanceof EnvelopeError
    }
  }

  try {
    const co = await generatePairingBundle('co_owner', source.vaultId, "Asha's Vault", 'pairing-0001')
    const tv = await generatePairingBundle('trusted_viewer', source.vaultId)
    check('bundle keys are non-extractable', !co.cryptoKey.extractable && !tv.cryptoKey.extractable)

    const coImported = await importPairingBundle(co.pairingPayload)
    const tvImported = await importPairingBundle(tv.pairingPayload)
    check('pairing payload round-trips role and vault id', coImported.role === 'co_owner' && tvImported.role === 'trusted_viewer' && coImported.vaultId === source.vaultId)
    check('vault name round-trips when present and is absent otherwise', coImported.vaultName === "Asha's Vault" && tvImported.vaultName === undefined)
    check('pairing id round-trips when present and is absent otherwise', coImported.pairingId === 'pairing-0001' && tvImported.pairingId === undefined && cleanPairingId('../x') === undefined)
    check('vault name is sanitised', cleanVaultName('  Ravi\u0000\n  Vault  ') === 'Ravi Vault' && cleanVaultName('x'.repeat(200))?.length === 60 && cleanVaultName(42) === undefined)
    check('imported keys are non-extractable', !coImported.cryptoKey.extractable && !tvImported.cryptoKey.extractable)

    const coEnvelope = await buildEncryptedEnvelope('co_owner', co.cryptoKey, source)
    const coPayload = await openEncryptedEnvelope(coEnvelope, coImported.cryptoKey)
    const coIds = coPayload.records.map((r) => r.id).sort()
    check('co_owner gets every non-private record', coIds.join() === 'legacy-trusted,shared,trusted')
    check('co_owner gets members and assets', coPayload.members.length === 2 && coPayload.assets.length === 1)

    const tvEnvelope = await buildEncryptedEnvelope('trusted_viewer', tv.cryptoKey, source)
    const tvPayload = await openEncryptedEnvelope(tvEnvelope, tvImported.cryptoKey)
    check('trusted_viewer gets only shared-with-trusted, non-private records', tvPayload.records.map((r) => r.id).sort().join() === 'legacy-trusted,trusted')
    check('trusted_viewer gets only referenced member names', tvPayload.members.length === 1 && tvPayload.members[0].name === 'Asha' && !('dob' in tvPayload.members[0]) && tvPayload.assets.length === 0)

    const wire = JSON.stringify([coPayload, tvPayload])
    check('no legacy pointers or private flags on the wire', !wire.includes('legacyDocumentId') && !wire.includes('"isPrivate"'))
    check('attachments of shared records travel; private ones do not', coPayload.records.find((r) => r.id === 'shared')?.attachments?.[0]?.data === 'eA==' && !wire.includes('"id":"private"'))
    check('IV is fresh per envelope', (await buildEncryptedEnvelope('co_owner', co.cryptoKey, source)).iv !== coEnvelope.iv)

    check('wrong key is rejected', await rejects(() => openEncryptedEnvelope(coEnvelope, tvImported.cryptoKey)))
    check('tampered role is rejected', await rejects(() => openEncryptedEnvelope({ ...coEnvelope, role: 'trusted_viewer' }, coImported.cryptoKey)))
    check('tampered ciphertext is rejected', await rejects(() => openEncryptedEnvelope({ ...coEnvelope, ciphertext: toBase64(new Uint8Array(32)) }, coImported.cryptoKey)))
    check('bad version is rejected', await rejects(() => openEncryptedEnvelope({ ...coEnvelope, version: 2 }, coImported.cryptoKey)))
    check('garbage pairing code is rejected', await rejects(() => importPairingBundle('KOSH1.nonsense')))
  } catch {
    check('round-trip ran without an unexpected error', false)
  }
  return { ok: checks.every((c) => c.ok), checks }
}
