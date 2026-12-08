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
    table.hook('creating', function (_k, _o, trans) {
      notify(trans)
    })
    table.hook('updating', function (_m, _k, _o, trans) {
      notify(trans)
    })
    table.hook('deleting', function (key, obj, trans) {
      if (suppressed) return
      notify(trans)
      if (!track) return
      const row = obj as { sourceVaultId?: string; isPrivate?: boolean; visibility?: 'private'; isSample?: boolean }
      // Only the owner's own shared rows travel as deletions; private, sample and imported rows never do.
      if (row.sourceVaultId || row.isSample || isPrivateRecord(row)) return
      const entry = { id: String(key), table: name as Table, deletedAt: Date.now() }
      afterCommit(trans, () => void db.deleted_tombstones.put(entry).catch(() => undefined))
    })
  }
  watch('household_records', true)
  watch('household_members', true)
  watch('household_assets', true)
  watch('cadences', false)
}

installChangeTracking()
