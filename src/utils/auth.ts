/**
 * Zero-server, client-side lock: a PBKDF2-hashed Master PIN plus an optional
 * WebAuthn platform authenticator (fingerprint / Face ID). This gates the UI
 * only — it does not encrypt the on-device database.
 */

const CONFIG_KEY = 'kosh_auth_config'
const LOCKOUT_KEY = 'kosh_auth_lockout'
const PBKDF2_ITERATIONS = 100_000
const SALT_BYTES = 16
export const PIN_MIN_LENGTH = 4
export const PIN_MAX_LENGTH = 6
const MAX_FREE_ATTEMPTS = 5
const BASE_LOCKOUT_SECONDS = 30

export interface AuthConfig {
  /** Base64 16-byte random salt. */
  pinSalt: string
  /** Base64 PBKDF2-SHA-256 hash (100k rounds). */
  pinHash: string
  /** Base64 rawId of the registered WebAuthn credential. */
  biometricId?: string
  lastUnlocked?: number
}

function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let binary = ''
  for (const byte of view) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function getAuthConfig(): AuthConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthConfig
    return parsed.pinSalt && parsed.pinHash ? parsed : null
  } catch {
    return null
  }
}

function saveAuthConfig(config: AuthConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}

export function isPinConfigured(): boolean {
  return getAuthConfig() !== null
}

async function hashPin(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    256,
  )
  return new Uint8Array(bits)
}

export function isValidPinFormat(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`).test(pin)
}

/** Salts and hashes the PIN; replaces any previous PIN but keeps a registered biometric. */
export async function setupPin(pin: string): Promise<void> {
  if (!isValidPinFormat(pin)) throw new Error(`PIN must be ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digits.`)
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const hash = await hashPin(pin, salt)
  saveAuthConfig({ ...getAuthConfig(), pinSalt: toBase64(salt), pinHash: toBase64(hash) })
}

/** Compares in constant time. Records the unlock time on success. */
export async function verifyPin(pin: string): Promise<boolean> {
  const config = getAuthConfig()
  if (!config) return false
  const actual = await hashPin(pin, fromBase64(config.pinSalt))
  const expected = fromBase64(config.pinHash)
  let diff = actual.length ^ expected.length
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (expected[i] ?? 0)
  if (diff !== 0) return false
  saveAuthConfig({ ...config, lastUnlocked: Date.now() })
  return true
}

export type ChangePinResult = 'ok' | 'wrong_current' | 'invalid_new' | 'locked'

/**
 * Replaces the PIN after verifying the current one (sharing the failed-attempt lockout). A fresh salt is
 * generated; the registered biometric and every Dexie record are left untouched, since the PIN only gates the UI
 * and no data is encrypted with a PIN-derived key.
 */
export async function changePin(currentPin: string, newPin: string): Promise<ChangePinResult> {
  if (getLockoutSecondsRemaining() > 0) return 'locked'
  if (!(await verifyPin(currentPin))) {
    recordFailedAttempt()
    return getLockoutSecondsRemaining() > 0 ? 'locked' : 'wrong_current'
  }
  clearFailedAttempts()
  if (!isValidPinFormat(newPin)) return 'invalid_new'
  await setupPin(newPin)
  return 'ok'
}

// --- Failed-attempt rate limiting (persisted so a reload doesn't reset it) ---

interface Lockout {
  failures: number
  lockedUntil: number
}

function readLockout(): Lockout {
  try {
    return JSON.parse(localStorage.getItem(LOCKOUT_KEY) ?? '') as Lockout
  } catch {
    return { failures: 0, lockedUntil: 0 }
  }
}

/** Seconds remaining before another PIN attempt is allowed (0 if none). */
export function getLockoutSecondsRemaining(): number {
  return Math.max(0, Math.ceil((readLockout().lockedUntil - Date.now()) / 1000))
}

/** After 5 consecutive failures, delays 30s, doubling with each further failure. */
export function recordFailedAttempt(): void {
  const { failures } = readLockout()
  const next = failures + 1
  const lockedUntil =
    next >= MAX_FREE_ATTEMPTS
      ? Date.now() + BASE_LOCKOUT_SECONDS * 1000 * 2 ** Math.min(next - MAX_FREE_ATTEMPTS, 6)
      : 0
  localStorage.setItem(LOCKOUT_KEY, JSON.stringify({ failures: next, lockedUntil }))
}

export function clearFailedAttempts(): void {
  localStorage.removeItem(LOCKOUT_KEY)
}

// --- WebAuthn platform authenticator ---

export async function isBiometricsAvailable(): Promise<boolean> {
  try {
    return Boolean(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()))
  } catch {
    return false
  }
}

export function hasBiometricCredential(): boolean {
  return Boolean(getAuthConfig()?.biometricId)
}

/** Forgets this device's registered credential (e.g. when enrolment was started but the PIN check then failed). */
export function clearBiometricCredential(): void {
  const config = getAuthConfig()
  if (!config?.biometricId) return
  const rest = { ...config }
  delete rest.biometricId
  saveAuthConfig(rest)
}

/**
 * Registers a platform credential. `navigator.credentials.create()` is invoked synchronously, before any `await`,
 * so callers can call this first thing in a tap handler: iOS Safari and Home Screen PWAs reject Face ID with
 * NotAllowedError once the user gesture has been spent on async work such as PBKDF2.
 */
export async function registerBiometrics(): Promise<boolean> {
  const config = getAuthConfig()
  if (!config) return false
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'KOSH' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'kosh-user', displayName: 'KOSH' },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null
    if (!credential) return false
    saveAuthConfig({ ...config, biometricId: toBase64(credential.rawId) })
    return true
  } catch {
    return false
  }
}

/** Triggers the device's biometric prompt. True only if the user verified successfully. */
export async function authenticateBiometrics(): Promise<boolean> {
  const biometricId = getAuthConfig()?.biometricId
  if (!biometricId) return false
  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ id: fromBase64(biometricId), type: 'public-key' }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    if (!assertion) return false
    const config = getAuthConfig()
    if (config) saveAuthConfig({ ...config, lastUnlocked: Date.now() })
    return true
  } catch {
    return false
  }
}
