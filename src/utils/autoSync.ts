import { db } from '../db'
import { onLocalChange } from './changeTracking'
import { syncAll } from './syncTransport'

/** Track E5: silent, debounced background sync. Errors are swallowed; the UI only shows manual sync results. */
const SAVE_DEBOUNCE_MS = 3_000
const FOCUS_THROTTLE_MS = 30_000

let running = false
let lastRun = 0
let timer: ReturnType<typeof setTimeout> | undefined

async function hasTargets(): Promise<boolean> {
  const [a, b] = await Promise.all([db.issued_pairings.count(), db.paired_vaults.count()])
  return a + b > 0
}

export async function runSilentSync(): Promise<void> {
  if (running || (typeof navigator !== 'undefined' && navigator.onLine === false)) return
  running = true
  try {
    if (!(await hasTargets())) return
    await syncAll()
  } catch {
    // Background errors stay silent.
  } finally {
    lastRun = Date.now()
    running = false
  }
}

export function scheduleAutoSync(delay = SAVE_DEBOUNCE_MS) {
  clearTimeout(timer)
  timer = setTimeout(() => void runSilentSync(), delay)
}

/** Call while unlocked. Returns a cleanup. */
export function startAutoSync(): () => void {
  void runSilentSync()
  const throttled = () => {
    if (Date.now() - lastRun >= FOCUS_THROTTLE_MS) void runSilentSync()
  }
  const onVisible = () => document.visibilityState === 'visible' && throttled()
  window.addEventListener('online', throttled)
  document.addEventListener('visibilitychange', onVisible)
  const off = onLocalChange(() => scheduleAutoSync())
  return () => {
    clearTimeout(timer)
    window.removeEventListener('online', throttled)
    document.removeEventListener('visibilitychange', onVisible)
    off()
  }
}
