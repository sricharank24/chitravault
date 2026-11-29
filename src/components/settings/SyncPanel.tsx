import { RefreshCw } from 'lucide-react'
import { formatLastSynced, runSync, useSyncState, useSyncTargets } from '../../utils/syncStatus'

/** Settings → Sync: a manual "Sync Now" with a last-synced line and plain online/offline feedback. */
export function SyncPanel() {
  const { hasTargets, lastSyncedAt } = useSyncTargets()
  const { phase, message, tone } = useSyncState()
  if (!hasTargets) return null
  const syncing = phase === 'syncing'

  return (
    <section className="space-y-2">
      <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-gray-500">Sync</h2>
      <div className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-900/90 px-3 py-2">
        <span className="min-w-0">
          <span className="block font-mono text-[11px] text-zinc-300">{formatLastSynced(lastSyncedAt)}</span>
          {message && (
            <span role="status" className={`block font-mono text-[11px] ${tone === 'ok' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {message}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => void runSync()}
          disabled={syncing}
          className="flex h-11 shrink-0 items-center gap-2 rounded bg-emerald-500 px-4 text-sm font-bold text-zinc-950 disabled:opacity-60 touch-manipulation"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          {syncing ? 'Syncing…' : 'Sync Now'}
        </button>
      </div>
    </section>
  )
}
