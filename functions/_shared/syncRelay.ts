/**
 * Kosh sync relay: a deliberately BLIND mailbox store.
 *
 * It only ever holds opaque AES-256-GCM envelopes ({ version, role, iv, ciphertext, timestamp }). It has no
 * encryption keys, cannot read member names or records, and learns nothing but a channel id, a size and a time.
 * One module serves both the Cloudflare Pages Function (KV store) and the `vite dev` middleware (in-memory store).
 *
 * Access model (no accounts): a channel id is an unguessable capability, SHA-256(vaultId:pairingId[:upstream]).
 * Anyone holding it may GET. The first PUT also registers a random write token (stored only as its SHA-256), and
 * every later PUT / DELETE must present it, so a read-only holder cannot overwrite or delete the mailbox.
 */

export interface RelayStore {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export const MAILBOX_TTL_SECONDS = 90 * 24 * 60 * 60
// Room for the records plus attachments (the client budgets 8 MB of raw files per envelope, ~10.7 MB as base64).
export const MAX_ENVELOPE_BYTES = 16 * 1024 * 1024
export const WRITE_TOKEN_HEADER = 'x-kosh-write-token'

const CHANNEL_ID = /^[a-f0-9]{64}$/
const WRITE_TOKEN = /^[A-Za-z0-9_-]{16,128}$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

interface StoredMailbox {
  envelope: { version: 1; role: 'co_owner' | 'trusted_viewer'; iv: string; ciphertext: string; timestamp: string }
  /** Server clock, ISO. */
  updatedAt: string
  /** SHA-256 hex of the write token. The token itself is never stored. */
  tokenHash: string
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const fail = (status: number, error: string) => json({ error }, status)

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Equal-length hex strings compared without an early exit. */
function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Accepts only the exact envelope shape and re-emits just those fields, so nothing else can be parked on the relay. */
function parseEnvelope(raw: unknown): StoredMailbox['envelope'] | null {
  if (typeof raw !== 'object' || raw === null) return null
  const e = raw as Record<string, unknown>
  if (e.version !== 1 || (e.role !== 'co_owner' && e.role !== 'trusted_viewer')) return null
  if (typeof e.iv !== 'string' || e.iv.length !== 16 || !BASE64.test(e.iv)) return null // 12 bytes
  if (typeof e.ciphertext !== 'string' || e.ciphertext.length < 24 || !BASE64.test(e.ciphertext)) return null
  if (typeof e.timestamp !== 'string' || e.timestamp.length > 40) return null
  return { version: 1, role: e.role, iv: e.iv, ciphertext: e.ciphertext, timestamp: e.timestamp }
}

async function readMailbox(store: RelayStore, channelId: string): Promise<StoredMailbox | null> {
  const stored = await store.get(`ch:${channelId}`)
  if (!stored) return null
  try {
    return JSON.parse(stored) as StoredMailbox
  } catch {
    return null
  }
}

/** Handles `/api/sync/:channelId` for GET, PUT and DELETE against any KV-shaped store. */
export async function handleSyncRequest(request: Request, store: RelayStore, now: Date = new Date()): Promise<Response> {
  const segments = new URL(request.url).pathname.split('/').filter(Boolean) // ['api', 'sync', '<id>']
  const channelId = segments[2]
  if (segments.length !== 3 || !channelId || !CHANNEL_ID.test(channelId)) return fail(400, 'bad_channel')

  const method = request.method.toUpperCase()
  if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return fail(405, 'method_not_allowed')

  const existing = await readMailbox(store, channelId)

  if (method === 'GET') {
    if (!existing) return fail(404, 'empty')
    return json({ ...existing.envelope, updatedAt: existing.updatedAt })
  }

  const token = request.headers.get(WRITE_TOKEN_HEADER) ?? ''
  if (!WRITE_TOKEN.test(token)) return fail(401, 'token_required')
  const tokenHash = await sha256Hex(token)
  if (existing && !sameHash(existing.tokenHash, tokenHash)) return fail(403, 'forbidden')

  if (method === 'DELETE') {
    if (existing) await store.delete(`ch:${channelId}`)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  }

  // PUT
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_ENVELOPE_BYTES) return fail(413, 'too_large')
  const body = await request.text()
  if (body.length > MAX_ENVELOPE_BYTES) return fail(413, 'too_large')
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return fail(400, 'bad_envelope')
  }
  const envelope = parseEnvelope(parsed)
  if (!envelope) return fail(400, 'bad_envelope')

  const mailbox: StoredMailbox = { envelope, updatedAt: now.toISOString(), tokenHash }
  // Every write refreshes the 90-day expiry; an abandoned mailbox disappears on its own.
  await store.put(`ch:${channelId}`, JSON.stringify(mailbox), { expirationTtl: MAILBOX_TTL_SECONDS })
  return json({ ok: true, updatedAt: mailbox.updatedAt })
}

/** Process-local store for `vite dev` and tests: same contract as KV, including expiry. Not for production. */
export function createMemoryStore(): RelayStore {
  const data = new Map<string, { value: string; expiresAt: number }>()
  return {
    async get(key) {
      const hit = data.get(key)
      if (!hit) return null
      if (hit.expiresAt <= Date.now()) {
        data.delete(key)
        return null
      }
      return hit.value
    },
    async put(key, value, options) {
      data.set(key, { value, expiresAt: Date.now() + (options?.expirationTtl ?? MAILBOX_TTL_SECONDS) * 1000 })
    },
    async delete(key) {
      data.delete(key)
    },
  }
}
