import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { SyncError, syncAll, type SyncSummary } from './syncTransport'

/**
 * Shared state for the manual "Sync Now" action, so the header icon and the Settings panel agree. Messages are
 * deliberately generic: they say what happened to the connection, never what was (or was not) sent.
 */
export interface SyncState {
  phase: 'idle' | 'syncing'
  message: string | null
  tone: 'ok' | 'warn' | null
}

let state: SyncState = { phase: 'idle', message: null, tone: null }
const listeners = new Set<() => void>()
const set = (next: SyncState) => {
  state = next
  listeners.forEach((l) => l())
}

export function describeSync(summary: SyncSummary): Pick<SyncState, 'message' | 'tone'> {
  if (summary.needsRepair > 0 && summary.pushed + summary.pulled === 0) {
    return { message: 'Some pairings were made before sync existed. Re-pair them to sync.', tone: 'warn' }
  }
  if (summary.failed > 0) return { message: 'Synced, but one or more devices could not be updated.', tone: 'warn' }
  return { message: summary.pushed + summary.pulled === 0 ? 'Up to date.' : 'Synced.', tone: 'ok' }
}

export function describeError(error: unknown): Pick<SyncState, 'message' | 'tone'> {
  const kind = error instanceof SyncError ? error.kind : 'unavailable'
  if (kind === 'offline') return { message: 'Offline. Sync when you are connected.', tone: 'warn' }
  return { message: 'Sync is unavailable right now. Nothing was lost; try again later.', tone: 'warn' }
}

/** Runs one manual sync round. Concurrent calls are ignored. */
export async function runSync(): Promise<void> {
  if (state.phase === 'syncing') return
  set({ phase: 'syncing', message: null, tone: null })
  try {
    set({ phase: 'idle', ...describeSync(await syncAll()) })
  } catch (error) {
    set({ phase: 'idle', ...describeError(error) })
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useSyncState = (): SyncState => useSyncExternalStore(subscribe, () => state, () => state)

/** Whether there is anything to sync with (someone paired to this device, or a vault linked to it) and when it last worked. */
export function useSyncTargets(): { hasTargets: boolean; lastSyncedAt?: number } {
  return (
    useLiveQuery(async () => {
      const [issued, linked] = await Promise.all([db.issued_pairings.toArray(), db.paired_vaults.toArray()])
      const times = [...issued, ...linked].map((row) => row.lastSyncedAt).filter((t): t is number => typeof t === 'number')
      return { hasTargets: issued.length + linked.length > 0, lastSyncedAt: times.length > 0 ? Math.max(...times) : undefined }
    }, []) ?? { hasTargets: false }
  )
}

export function formatLastSynced(timestamp: number | undefined): string {
  if (timestamp === undefined) return 'Never synced'
  const minutes = Math.round((Date.now() - timestamp) / 60_000)
  if (minutes < 1) return 'Last synced: just now'
  if (minutes < 60) return `Last synced: ${minutes} min ago`
  return `Last synced: ${new Date(timestamp).toLocaleString()}`
}
