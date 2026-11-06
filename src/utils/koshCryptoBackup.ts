const FORMAT_TAG = 'KOSH_SOVEREIGN_ENVELOPE'
/** v1 envelopes (no metadata) are still readable; v2 adds the unencrypted app / exportedAt / recordCount header and an integrity hash. */
const ENVELOPE_VERSION = 2
/** OWASP's PBKDF2-HMAC-SHA-256 work-factor recommendation. Used for every new export. */
export const PBKDF2_RECOMMENDED_ITERATIONS = 600_000
/** What backups made before the iteration count was recorded in the envelope were sealed with. */
export const PBKDF2_LEGACY_ITERATIONS = 100_000
/** Below this a stamped count is treated as bogus; above the ceiling, as a hostile file that would hang the device. */
const PBKDF2_MIN_ITERATIONS = 10_000
const PBKDF2_MAX_ITERATIONS = 10_000_000
const SALT_BYTES = 16
const IV_BYTES = 12

export const INVALID_PIN_MESSAGE = 'DECRYPTION FAILED // INCORRECT MASTER PIN'
export const CORRUPTED_MESSAGE = 'INTEGRITY ERROR // CORRUPTED BACKUP ENVELOPE'
export const NO_VALID_BACKUPS_MESSAGE = 'NO VALID KOSH BACKUPS FOUND'

/** A user-facing failure while sealing, inspecting or opening a .kosh envelope. */
export class KoshCryptoError extends Error {}

/**
 * The .kosh file. Everything except `ciphertext` is readable without the PIN,
 * which is what lets the restore picker show a backup's date and size before
 * asking for it.
 */
export interface KoshBackupEnvelope {
  version: number
  app: 'KOSH'
  exportedAt: string // ISO 8601
  recordCount: number
  salt: string // base64
  iv: string // base64
  ciphertext: string // base64
  /** SHA-256 (hex) over salt ‖ iv ‖ ciphertext — lets a damaged file be told apart from a wrong PIN. */
  integrityHash?: string
  /** PBKDF2 work factor the key was derived with; absent on older files, which used 100,000. */
  iterations?: number
  /** Kept from v1 so the file still identifies itself to older readers. */
  format?: string
}

export interface BackupSealMeta {
  exportedAt?: string
  recordCount?: number
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  // Chunked: spreading a multi-megabyte array into fromCharCode overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/** Throws KoshCryptoError(corrupted) on malformed base64 — a damaged file, not a wrong PIN. */
function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  try {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    throw new KoshCryptoError(CORRUPTED_MESSAGE)
  }
}

async function integrityHashOf(salt: Uint8Array, iv: Uint8Array, ciphertext: Uint8Array): Promise<string> {
  const joined = new Uint8Array(salt.length + iv.length + ciphertext.length)
  joined.set(salt, 0)
  joined.set(iv, salt.length)
  joined.set(ciphertext, salt.length + iv.length)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', joined))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function deriveAesGcmKey(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number = PBKDF2_RECOMMENDED_ITERATIONS,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** Seals the vault as an authenticated AES-256-GCM envelope, keyed from the PIN via PBKDF2-SHA-256. Returns the envelope's JSON text. */
export async function encryptVaultToKosh(vaultData: object, masterPin: string, meta: BackupSealMeta = {}): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const key = await deriveAesGcmKey(masterPin, salt, PBKDF2_RECOMMENDED_ITERATIONS)
  const plaintext = new TextEncoder().encode(JSON.stringify(vaultData))
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext))

  const envelope: KoshBackupEnvelope = {
    format: FORMAT_TAG,
    app: 'KOSH',
    version: ENVELOPE_VERSION,
    exportedAt: meta.exportedAt ?? new Date().toISOString(),
    recordCount: meta.recordCount ?? 0,
    iterations: PBKDF2_RECOMMENDED_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ciphertext),
    integrityHash: await integrityHashOf(salt, iv, ciphertext),
  }
  return JSON.stringify(envelope)
}

const isString = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/**
 * Reads the text as a .kosh envelope header, or null if it isn't one. Accepts
 * v2 files (`app: 'KOSH'`) and v1 files (identified by their format tag, which
 * carry no timestamp or count).
 */
function readEnvelope(text: string): { envelope: Partial<KoshBackupEnvelope>; isLegacy: boolean } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const candidate = parsed as Partial<KoshBackupEnvelope>
  const hasPayload = isString(candidate.salt) && isString(candidate.iv) && isString(candidate.ciphertext)
  if (candidate.app === 'KOSH' && isString(candidate.exportedAt) && hasPayload) return { envelope: candidate, isLegacy: false }
  if (candidate.format === FORMAT_TAG && hasPayload) return { envelope: candidate, isLegacy: true }
  return null
}

/** True when the text is a .kosh envelope (so callers can tell it apart from a plain-JSON backup). */
export function isKoshEnvelope(text: string): boolean {
  return readEnvelope(text) !== null
}

export interface InspectedBackup {
  bestFile: File
  envelope: KoshBackupEnvelope
  /** The file's text, so the caller doesn't have to read it a second time. */
  text: string
  /** A v1 file: no recorded date (taken from the file's modified time) and no record count (shown as 0). */
  isLegacy: boolean
}

/**
 * Looks through the picked files, drops anything that isn't a KOSH backup,
 * and returns the newest by its embedded `exportedAt` — so the user can pick
 * a whole folder of backups and still get the latest one.
 */
export async function inspectBackupFiles(files: File[]): Promise<InspectedBackup> {
  const candidates: InspectedBackup[] = []
  for (const file of files) {
    let text: string
    try {
      text = await file.text()
    } catch {
      continue
    }
    const read = readEnvelope(text)
    if (!read) continue
    const envelope = {
      ...read.envelope,
      version: read.envelope.version ?? 1,
      app: 'KOSH',
      exportedAt: read.envelope.exportedAt ?? new Date(file.lastModified).toISOString(),
      recordCount: read.envelope.recordCount ?? 0,
    } as KoshBackupEnvelope
    candidates.push({ bestFile: file, envelope, text, isLegacy: read.isLegacy })
  }

  if (candidates.length === 0) throw new KoshCryptoError(NO_VALID_BACKUPS_MESSAGE)

  const time = (candidate: InspectedBackup) => new Date(candidate.envelope.exportedAt).getTime() || 0
  candidates.sort((a, b) => time(b) - time(a))
  return candidates[0]
}

function parseEnvelope(envelopeString: string): KoshBackupEnvelope {
  const read = readEnvelope(envelopeString)
  if (!read) throw new KoshCryptoError(CORRUPTED_MESSAGE)
  const version = read.envelope.version
  if (typeof version !== 'number') throw new KoshCryptoError(CORRUPTED_MESSAGE)
  if (version > ENVELOPE_VERSION) throw new KoshCryptoError('This backup was made with a newer version of KOSH.')
  return read.envelope as KoshBackupEnvelope
}

/** The envelope's stamped work factor if it's sane, the legacy count if it was never stamped, otherwise a corrupted file. */
function resolveIterations(stamped: unknown): number {
  if (stamped === undefined || stamped === null) return PBKDF2_LEGACY_ITERATIONS
  if (
    typeof stamped !== 'number' ||
    !Number.isInteger(stamped) ||
    stamped < PBKDF2_MIN_ITERATIONS ||
    stamped > PBKDF2_MAX_ITERATIONS
  ) {
    throw new KoshCryptoError(CORRUPTED_MESSAGE)
  }
  return stamped
}

/**
 * Opens a .kosh envelope in memory. A damaged file (bad base64, failed
 * integrity hash, unreadable payload) is reported as corrupted; a file that
 * passes the integrity check but won't decrypt is reported as a wrong PIN.
 * v1 files carry no hash, so for them any decrypt failure reads as a wrong PIN.
 */
export async function decryptKoshToVault(envelopeString: string, masterPin: string): Promise<object> {
  const envelope = parseEnvelope(envelopeString)
  const salt = fromBase64(envelope.salt)
  const iv = fromBase64(envelope.iv)
  const ciphertext = fromBase64(envelope.ciphertext)

  if (envelope.integrityHash && envelope.integrityHash !== (await integrityHashOf(salt, iv, ciphertext))) {
    throw new KoshCryptoError(CORRUPTED_MESSAGE)
  }

  const iterations = resolveIterations(envelope.iterations)

  let plaintext: ArrayBuffer
  try {
    const key = await deriveAesGcmKey(masterPin, salt, iterations)
    plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  } catch {
    throw new KoshCryptoError(INVALID_PIN_MESSAGE)
  }

  try {
    return JSON.parse(new TextDecoder().decode(plaintext)) as object
  } catch {
    throw new KoshCryptoError(CORRUPTED_MESSAGE)
  }
}
