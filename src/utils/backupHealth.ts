import { useSyncExternalStore } from 'react'

const LAST_BACKUP_KEY = 'kosh_last_backup_at'
const LEGACY_LAST_BACKUP_KEY = 'kosh:lastBackupTimestamp'
/** Fallback clock for vaults that have never been exported, so a brand-new install isn't nagged on day one. */
const FIRST_SEEN_KEY = 'kosh:firstSeenTimestamp'
export const BACKUP_STALE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

const listeners = new Set<() => void>()

function readTimestamp(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function writeTimestamp(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage unavailable (private mode / quota) — the warning just won't clear.
  }
}

/** Call whenever a backup export has been performed. */
export function recordBackup(now = Date.now()) {
  writeTimestamp(LAST_BACKUP_KEY, now)
  listeners.forEach((listener) => listener())
}

export function getLastBackupTimestamp(): number | null {
  return readTimestamp(LAST_BACKUP_KEY) ?? readTimestamp(LEGACY_LAST_BACKUP_KEY)
}

export interface BackupHealthStatus {
  isStale: boolean
  daysSince: number
}

/** Stale once the last export (or, if there never was one, first use) is 7+ days old. */
export function getBackupHealthStatus(now = Date.now()): BackupHealthStatus {
  let reference = getLastBackupTimestamp() ?? readTimestamp(FIRST_SEEN_KEY)
  if (reference === null) {
    writeTimestamp(FIRST_SEEN_KEY, now)
    reference = now
  }
  const daysSince = Math.max(0, Math.floor((now - reference) / DAY_MS))
  return { isStale: daysSince >= BACKUP_STALE_DAYS, daysSince }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Reactive stale flag + day count; updates immediately after an export. */
export function useBackupHealth(): BackupHealthStatus {
  const snapshot = useSyncExternalStore(subscribe, () => `${getLastBackupTimestamp() ?? 0}:${Math.floor(Date.now() / DAY_MS)}`)
  void snapshot
  return getBackupHealthStatus()
}
