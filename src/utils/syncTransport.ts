import type { EntityTable } from 'dexie'
import { db, type IssuedPairing, type PairedVault } from '../db'
import type { Cadence } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'
import { attachmentsFromWire, buildEncryptedEnvelope, getOrCreateVaultId, openEncryptedEnvelope, type DeletedIds, type EncryptedEnvelope, type SyncPayload, type SyncAttachment, type SyncSource } from './cryptoEnvelope'
import { pruneTombstones, untracked } from './changeTracking'
import { isPrivateRecord } from './recordFlags'
import { scopeId, scopeRecord, unscopeId, unscopeRecord } from './spaceIds'

/**
 * Track E4: moves encrypted envelopes to and from the blind relay (`functions/api/sync`). Everything that leaves the
 * device is an AES-256-GCM envelope built by `cryptoEnvelope.ts`, which has already dropped private records; the
 * relay and the network see only opaque bytes. Sync is manual (Track E5 adds background sync).
 */

const API = `${(import.meta.env.VITE_SYNC_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''}/api/sync`

export type SyncErrorKind =
  /** No network, or the relay could not be reached. */
  | 'offline'
  /** The relay answered but cannot serve sync (not configured, or an error). */
  | 'unavailable'
  /** The relay refused the write token: the mailbox belongs to another pairing. */
  | 'forbidden'
  /** The relay or the data was not what we expected. */
  | 'invalid'
  /** The pairing predates Track E4 and has no mailbox: it must be re-paired. */
  | 'repair'

export class SyncError extends Error {
  readonly kind: SyncErrorKind
  constructor(kind: SyncErrorKind) {
    super(kind)
    this.name = 'SyncError'
    this.kind = kind
  }
}

// --- Channels ------------------------------------------------------------------------

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The mailbox name: SHA-256 of `vaultId:pairingId`. Non-secret in the sense that it reveals nothing, but unguessable
 * (both parts are random UUIDs), so it works as a read capability. `upstream` is the Co-Owner → Owner mailbox.
 */
export const channelIdFor = (vaultId: string, pairingId: string, direction: 'downstream' | 'upstream' = 'downstream'): Promise<string> =>
  sha256Hex(`${vaultId}:${pairingId}${direction === 'upstream' ? ':upstream' : ''}`)

/** A fresh random write token (base64url, 43 chars). */
export function newWriteToken(): string {
  let binary = ''
  for (const byte of crypto.getRandomValues(new Uint8Array(32))) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function relay(method: 'GET' | 'PUT' | 'DELETE', channelId: string, options: { token?: string; body?: EncryptedEnvelope } = {}): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new SyncError('offline')
  let response: Response
  try {
    response = await fetch(`${API}/${channelId}`, {
      method,
      cache: 'no-store',
      headers: { ...(options.token ? { 'x-kosh-write-token': options.token } : {}), ...(options.body ? { 'content-type': 'application/json' } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new SyncError('offline')
  }
  if (response.ok || (method === 'GET' && response.status === 404)) return response
  if (response.status === 401 || response.status === 403) throw new SyncError('forbidden')
  if (response.status === 400 || response.status === 413) throw new SyncError('invalid')
  throw new SyncError('unavailable')
}

// --- Owner: push ---------------------------------------------------------------------

/** This device's own household only (never legacy documents, never rows imported from a paired vault). */
export async function loadOwnSource(): Promise<SyncSource> {
  const [members, assets, records, cadences] = await Promise.all([
    db.household_members.filter((m) => !m.sourceVaultId).toArray(),
    db.household_assets.filter((a) => !a.sourceVaultId).toArray(),
    db.household_records.filter((r) => !r.sourceVaultId).toArray(),
    db.cadences.filter((c) => !c.sourceVaultId).toArray(),
  ])
  return { vaultId: getOrCreateVaultId(), members, assets, records, cadences, deletedIds: await loadTombstones() }
}

/** Tombstones for this device's own deletions (pruned after 90 days). */
async function loadTombstones(): Promise<DeletedIds> {
  await pruneTombstones()
  const rows = await db.deleted_tombstones.toArray()
  const ids = (table: string) => rows.filter((r) => r.table === table).map((r) => r.id)
  return { members: ids('household_members'), assets: ids('household_assets'), records: ids('household_records'), cadences: ids('cadences') }
}

export interface PushReport {
  pushed: number
  /** Pairings made before Track E4: nothing to send them to until they are re-paired. */
  needsRepair: number
  failed: number
}

/** Builds a fresh role-scoped envelope for every issued pairing and stores it in that pairing's mailbox. */
export async function pushOwnerEnvelopes(): Promise<PushReport> {
  const pairings = await db.issued_pairings.toArray()
  const report: PushReport = { pushed: 0, needsRepair: 0, failed: 0 }
  if (pairings.length === 0) return report
  const source = await loadOwnSource()
  for (const pairing of pairings) {
    if (!pairing.writeToken) {
      report.needsRepair++
      continue
    }
    try {
      // Private records are dropped, and a trusted_viewer gets only `shareWithTrusted` ones, inside this call.
      const envelope = await buildEncryptedEnvelope(pairing.role, pairing.cryptoKey, source)
      await relay('PUT', await channelIdFor(pairing.vaultId, pairing.pairingId), { token: pairing.writeToken, body: envelope })
      await db.issued_pairings.update(pairing.pairingId, { lastSyncedAt: Date.now() })
      report.pushed++
    } catch (error) {
      // No network or no relay would fail every pairing the same way: stop and say so.
      if (error instanceof SyncError && (error.kind === 'offline' || error.kind === 'unavailable')) throw error
      report.failed++
    }
  }
  return report
}

/** Purges a revoked pairing's mailbox. Best effort: `false` when the relay could not be reached. */
export async function deleteMailbox(pairing: IssuedPairing): Promise<boolean> {
  if (!pairing.writeToken) return true // never had one
  try {
    await relay('DELETE', await channelIdFor(pairing.vaultId, pairing.pairingId), { token: pairing.writeToken })
    return true
  } catch {
    return false
  }
}

// --- Recipient: pull -----------------------------------------------------------------

export interface PullReport {
  status: 'updated' | 'empty'
  records: number
}

/** Rows written into a paired vault's space from a decrypted payload. Ids are namespaced; see spaceIds.ts. */
function importedRows(vault: PairedVault, payload: SyncPayload) {
  const stamp = payload.generatedAt
  const id = (value: string) => scopeId(vault.vaultId, value)
  const members = payload.members.map((m) => ({ createdAt: stamp, updatedAt: stamp, ...m, id: id(m.id), sourceVaultId: vault.vaultId }) as HouseholdMember)
  const assets = payload.assets.map((a) => ({ createdAt: stamp, updatedAt: stamp, ...a, id: id(a.id), sourceVaultId: vault.vaultId }) as HouseholdAsset)
  const records = payload.records.map((r) => ({ ...scopeRecord(vault.vaultId, r as HouseholdRecord), sourceVaultId: vault.vaultId }))
  return { members, assets, records }
}

/**
 * Fetches, decrypts and stores the owner's latest envelope for `vaultId`, strictly inside that vault's space:
 * ids are namespaced and tagged `sourceVaultId`, a row is replaced only if the incoming `updatedAt` is not older
 * than the local one, rows the owner deleted since the last pull are removed, and rows created locally (including a
 * Co-Owner's own private ones) are never touched.
 */
export async function pullPairedVault(vaultId: string): Promise<PullReport> {
  const vault = await db.paired_vaults.get(vaultId)
  if (!vault) throw new SyncError('invalid')
  if (!vault.pairingId) throw new SyncError('repair')

  const response = await relay('GET', await channelIdFor(vault.vaultId, vault.pairingId))
  if (response.status === 404) return { status: 'empty', records: 0 }

  let payload: SyncPayload
  try {
    payload = await openEncryptedEnvelope(await response.json(), vault.cryptoKey)
  } catch {
    throw new SyncError('invalid')
  }
  if (payload.vaultId !== vault.vaultId || payload.role !== vault.role) throw new SyncError('invalid')

  const { members, assets, records } = importedRows(vault, payload)
  const previous = vault.syncedIds ?? { members: [], assets: [], records: [] }

  const ownVaultId = vault.vaultId
  const gone = {
    members: (payload.deletedIds?.members ?? []).map((id) => scopeId(ownVaultId, id)),
    assets: (payload.deletedIds?.assets ?? []).map((id) => scopeId(ownVaultId, id)),
    records: (payload.deletedIds?.records ?? []).map((id) => scopeId(ownVaultId, id)),
  }
  const goneTasks = new Set(payload.deletedIds?.cadences ?? [])
  const incomingTasks = payload.cadences ?? []
  await untracked(() => db.transaction('rw', db.paired_vaults, db.household_members, db.household_assets, db.household_records, db.cadences, async () => {
    /** Upserts into `table`, never touching a row that belongs to another space or is newer locally. */
    async function merge<T extends { id: string; sourceVaultId?: string; updatedAt: string }>(table: EntityTable<T, 'id'>, incoming: T[], previousIds: string[]) {
      for (const row of incoming) {
        const local = await table.get(row.id as never)
        if (local && local.sourceVaultId !== ownVaultId) continue
        if (local && local.updatedAt > row.updatedAt) continue
        if (gone.members.includes(row.id) || gone.assets.includes(row.id) || gone.records.includes(row.id)) continue
        await table.put(row as never)
      }
      // Removed by the owner since the last pull. Rows that were never pulled (created here) are not in `previousIds`.
      const keep = new Set(incoming.map((row) => row.id))
      await table.bulkDelete(previousIds.filter((id) => !keep.has(id)) as never[])
    }
    // Photos / PDFs: decode what arrived, keep any local file whose big original was skipped by the sender.
    for (const record of records) {
      const local = await db.household_records.get(record.id)
      const { blobs, skipped } = attachmentsFromWire(record.attachments as unknown as SyncAttachment[] | undefined, local?.sourceVaultId === ownVaultId ? local.attachments : undefined)
      record.attachments = blobs
      record.skippedAttachments = skipped.length > 0 ? skipped : undefined
    }
    await merge(db.household_members, members, previous.members)
    await merge(db.household_assets, assets, previous.assets)
    await merge(db.household_records, records, previous.records)
    // Explicit deletions from the owner (only rows that belong to this vault's space).
    // Shared schedule tasks: upsert by syncId (last write wins), drop what the sender deleted or no longer lists.
    const keepTasks = new Set(incomingTasks.map((t) => t.syncId))
    const existingTasks = await db.cadences.filter((c) => c.sourceVaultId === ownVaultId).toArray()
    for (const task of incomingTasks) {
      if (goneTasks.has(task.syncId)) continue
      const local = existingTasks.find((c) => c.syncId === task.syncId)
      if (local && (local.updatedAt ?? '') >= task.updatedAt) continue
      await db.cadences.put({ ...task, ...(local?.id !== undefined ? { id: local.id } : {}), sourceVaultId: ownVaultId } as Cadence)
    }
    const droppedTasks = new Set([...goneTasks, ...(previous.cadences ?? []).filter((id) => !keepTasks.has(id))])
    if (droppedTasks.size > 0) await db.cadences.filter((c) => c.sourceVaultId === ownVaultId && Boolean(c.syncId) && droppedTasks.has(c.syncId as string)).delete()
    await db.household_members.filter((m) => m.sourceVaultId === ownVaultId && gone.members.includes(m.id)).delete()
    await db.household_assets.filter((a) => a.sourceVaultId === ownVaultId && gone.assets.includes(a.id)).delete()
    await db.household_records.filter((r) => r.sourceVaultId === ownVaultId && gone.records.includes(r.id)).delete()
    await db.paired_vaults.update(ownVaultId, {
      lastSyncedAt: Date.now(),
      syncedIds: { members: members.map((m) => m.id), assets: assets.map((a) => a.id), records: records.map((r) => r.id), cadences: incomingTasks.map((t) => t.syncId) },
    })
  }))
  return { status: 'updated', records: records.length }
}

// --- Co-Owner: push upstream ---------------------------------------------------------

/**
 * Sends this device's non-private rows from a paired Co-Owner vault to the dedicated upstream mailbox, for the
 * Owner to pull in Track E5. Private rows never leave: `buildEncryptedEnvelope` drops them again regardless.
 */
export async function pushCoOwnerChanges(vaultId: string): Promise<void> {
  const vault = await db.paired_vaults.get(vaultId)
  if (!vault || vault.role !== 'co_owner') throw new SyncError('invalid')
  if (!vault.pairingId) throw new SyncError('repair')

  const [members, assets, records, cadences] = await Promise.all([
    db.household_members.filter((m) => m.sourceVaultId === vaultId).toArray(),
    db.household_assets.filter((a) => a.sourceVaultId === vaultId).toArray(),
    db.household_records.filter((r) => r.sourceVaultId === vaultId).toArray(),
    db.cadences.filter((c) => c.sourceVaultId === vaultId).toArray(),
  ])
  // Back to the owner's own id space, and without the local tag.
  const strip = <T extends { sourceVaultId?: string }>(row: T): T => {
    const copy = { ...row }
    delete copy.sourceVaultId
    return copy
  }
  const source: SyncSource = {
    vaultId,
    members: members.map((m) => strip({ ...m, id: unscopeId(vaultId, m.id) })),
    assets: assets.map((a) => strip({ ...a, id: unscopeId(vaultId, a.id) })),
    records: records.map((r) => strip(unscopeRecord(vaultId, r))),
    cadences: cadences.map((c) => strip(c)),
    deletedIds: await loadTombstones(),
  }

  // The token is saved before the first write so a retry after a dropped connection reuses it.
  const token = vault.upstreamToken ?? newWriteToken()
  if (!vault.upstreamToken) await db.paired_vaults.update(vaultId, { upstreamToken: token })
  const envelope = await buildEncryptedEnvelope('co_owner', vault.cryptoKey, source)
  await relay('PUT', await channelIdFor(vaultId, vault.pairingId, 'upstream'), { token, body: envelope })
}

// --- Owner: pull Co-Owner upstream (Track E5) ----------------------------------------

export interface UpstreamReport {
  merged: number
  failed: number
}

/**
 * For each active Co-Owner pairing, fetches the upstream mailbox, decrypts it with that pairing's key, strips any
 * `<vaultId>~` prefix and merges the non-private additions / edits into the owner's own tables, last-write-wins on
 * `updatedAt`. Never overwrites a newer (or equal) owner edit, never touches an `isPrivate` row, never resurrects a
 * row the owner deleted, and ignores the Co-Owner's `deletedIds` entirely: Co-Owners cannot delete shared rows.
 */
export async function pullCoOwnerUpstream(): Promise<UpstreamReport> {
  const report: UpstreamReport = { merged: 0, failed: 0 }
  const pairings = (await db.issued_pairings.toArray()).filter((p) => p.role === 'co_owner' && p.writeToken)
  for (const pairing of pairings) {
    try {
      const response = await relay('GET', await channelIdFor(pairing.vaultId, pairing.pairingId, 'upstream'))
      if (response.status === 404) continue
      const payload = await openEncryptedEnvelope(await response.json(), pairing.cryptoKey)
      if (payload.vaultId !== pairing.vaultId || payload.role !== 'co_owner') throw new SyncError('invalid')
      const vid = pairing.vaultId
      const tombstoned = new Set((await db.deleted_tombstones.toArray()).map((t) => t.id))
      let touched = 0
      await untracked(() => db.transaction('rw', db.household_members, db.household_assets, db.household_records, db.cadences, async () => {
        // Shared tasks, keyed by syncId: newer edits win, private and tombstoned ones are left alone.
        const ownTasks = await db.cadences.filter((c) => !c.sourceVaultId).toArray()
        for (const task of payload.cadences ?? []) {
          if (tombstoned.has(task.syncId)) continue
          const local = ownTasks.find((c) => c.syncId === task.syncId)
          if (local && (local.isPrivate || (local.updatedAt ?? '') >= task.updatedAt)) continue
          await db.cadences.put({ ...task, ...(local?.id !== undefined ? { id: local.id } : {}), sourceVaultId: undefined } as Cadence)
          touched++
        }
        async function merge<T extends { id: string; sourceVaultId?: string; updatedAt: string; isPrivate?: boolean; visibility?: 'household' | 'trusted' | 'private' }>(table: EntityTable<T, 'id'>, incoming: T[], keepLocal: (local: T) => Partial<T>) {
          for (const row of incoming) {
            if (tombstoned.has(row.id) || isPrivateRecord(row)) continue
            const local = await table.get(row.id as never)
            if (local && (local.sourceVaultId || isPrivateRecord(local) || local.updatedAt >= row.updatedAt)) continue
            await table.put({ ...row, ...(local ? keepLocal(local) : {}), sourceVaultId: undefined } as never)
            touched++
          }
        }
        const members = (payload.members as HouseholdMember[]).map((m) => ({ ...m, id: unscopeId(vid, m.id), isPrimary: undefined, isSample: undefined }))
        const assets = (payload.assets as HouseholdAsset[]).map((a) => ({ ...a, id: unscopeId(vid, a.id), isSample: undefined }))
        const records = payload.records.map((r) => ({ ...unscopeRecord(vid, r as unknown as HouseholdRecord), isSample: undefined }))
        for (const record of records) {
          const local = await db.household_records.get(record.id)
          const { blobs, skipped } = attachmentsFromWire(record.attachments as unknown as SyncAttachment[] | undefined, local && !local.sourceVaultId ? local.attachments : undefined)
          record.attachments = blobs
          record.skippedAttachments = skipped.length > 0 ? skipped : undefined
        }
        await merge(db.household_members, members, (l) => ({ isPrimary: l.isPrimary, createdAt: l.createdAt }))
        await merge(db.household_assets, assets, (l) => ({ createdAt: l.createdAt }))
        await merge(db.household_records, records, (l) => ({
          attachmentId: l.attachmentId, legacyDocumentId: l.legacyDocumentId,
          isPrivate: undefined, visibility: undefined, createdAt: l.createdAt,
        }))
      }))
      report.merged += touched
    } catch (error) {
      if (error instanceof SyncError && (error.kind === 'offline' || error.kind === 'unavailable')) throw error
      report.failed++
    }
  }
  return report
}

// --- Everything --------------------------------------------------------------------

export interface SyncSummary {
  pushed: number
  pulled: number
  needsRepair: number
  failed: number
}

/** One manual round: push to everyone paired with this device, then (Co-Owner vaults push upstream first) pull each linked vault. */
export async function syncAll(): Promise<SyncSummary> {
  const summary: SyncSummary = { pushed: 0, pulled: 0, needsRepair: 0, failed: 0 }
  // Fold Co-Owner edits into the household first, so the fresh downstream envelopes already contain them.
  const upstream = await pullCoOwnerUpstream()
  summary.failed += upstream.failed
  const owner = await pushOwnerEnvelopes()
  summary.pushed += owner.pushed
  summary.needsRepair += owner.needsRepair
  summary.failed += owner.failed

  for (const vault of await db.paired_vaults.toArray()) {
    try {
      if (vault.role === 'co_owner') {
        await pushCoOwnerChanges(vault.vaultId)
        summary.pushed++
      }
      const pulled = await pullPairedVault(vault.vaultId)
      if (pulled.status === 'updated') summary.pulled++
    } catch (error) {
      if (error instanceof SyncError && (error.kind === 'offline' || error.kind === 'unavailable')) throw error
      if (error instanceof SyncError && error.kind === 'repair') summary.needsRepair++
      else summary.failed++
    }
  }
  return summary
}
