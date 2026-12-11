import { db } from '../db'
import { isPrivateRecord } from './recordFlags'

/**
 * Dexie hooks (installed once on import): log tombstones for deleted own-household rows and notify listeners
 * (auto-sync) after any record / member / asset / cadence write commits. Writes made by sync itself or by a
 * restore are wrapped in `untracked()` so they neither create tombstones nor re-trigger sync.
 */
const DAY_MS = 86_400_000
export const TOMBSTONE_TTL_MS = 90 * DAY_MS

let suppressed = 0
const listeners = new Set<() => void>()

export const onLocalChange = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export async function untracked<T>(work: () => Promise<T>): Promise<T> {
  suppressed++
  try {
    return await work()
  } finally {
    suppressed--
  }
}

type Table = 'household_members' | 'household_assets' | 'household_records'
type Trans = { on: (name: 'complete', cb: () => void) => void }

function afterCommit(trans: unknown, work: () => void) {
  ;(trans as Trans).on('complete', work)
}

export async function pruneTombstones(now = Date.now()): Promise<void> {
  await db.deleted_tombstones.where('deletedAt').below(now - TOMBSTONE_TTL_MS).delete()
}

let installed = false
export function installChangeTracking() {
  if (installed) return
  installed = true
  const notify = (trans: unknown) => {
    if (suppressed) return
    afterCommit(trans, () => listeners.forEach((l) => l()))
  }
  const watch = (name: Table | 'cadences', track: boolean) => {
    const table = db.table(name)
    table.hook('creating', function (_k, obj, trans) {
      if (!suppressed && name === 'cadences') {
        // Every new task gets a cross-device id and a change stamp (sync merges write their own and are untracked).
        const c = obj as { syncId?: string; updatedAt?: string }
        c.syncId ??= crypto.randomUUID()
        c.updatedAt = new Date().toISOString()
      }
      notify(trans)
    })
    table.hook('updating', function (mods, _k, _o, trans) {
      notify(trans)
      if (!suppressed && name === 'cadences' && !('updatedAt' in (mods as object))) return { updatedAt: new Date().toISOString() }
    })
    table.hook('deleting', function (key, obj, trans) {
      if (suppressed) return
      notify(trans)
      if (!track) return
      const row = obj as { sourceVaultId?: string; isPrivate?: boolean; visibility?: 'private'; isSample?: boolean; syncId?: string }
      // Only the owner's own shared rows travel as deletions; private, sample and imported rows never do.
      if (row.sourceVaultId || row.isSample || isPrivateRecord(row)) return
      // Tasks are identified across devices by `syncId`; legacy tasks without one were never shared.
      if (name === 'cadences' && !row.syncId) return
      const entry = { id: name === 'cadences' ? (row.syncId as string) : String(key), table: name as Table | 'cadences', deletedAt: Date.now() }
      afterCommit(trans, () => void db.deleted_tombstones.put(entry).catch(() => undefined))
    })
  }
  watch('household_records', true)
  watch('household_members', true)
  watch('household_assets', true)
  watch('cadences', true)
}

installChangeTracking()
