import { useState } from 'react'
import { ArrowRight, Database, HeartPulse, IdCard, ShieldCheck, X } from 'lucide-react'
import { clearSampleData, seedSampleData } from '../../utils/sampleData'
import { getLastBackupTimestamp } from '../../utils/backupHealth'

const DAY = 86_400_000
const QS_KEY = 'kosh_quickstart_dismissed'
const BACKUP_DISMISS_KEY = 'kosh_backup_banner_dismissed_at'

const get = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    // Storage unavailable.
  }
}

export function SampleBanner() {
  const [busy, setBusy] = useState(false)
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/50 bg-amber-950/30 px-3 py-2">
      <span className="text-xs font-semibold text-amber-200">Viewing Sample Data</span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await clearSampleData()
          } finally {
            setBusy(false)
          }
        }}
        className="min-h-9 rounded border border-amber-400 px-3 font-mono text-[11px] font-bold text-amber-200 disabled:opacity-60 touch-manipulation"
      >
        [Clear &amp; Start My Vault]
      </button>
    </div>
  )
}

interface QuickStartProps {
  onBloodGroup: () => void
  onAddId: () => void
  onAddHealth: () => void
}

export function QuickStartCard({ onBloodGroup, onAddId, onAddHealth }: QuickStartProps) {
  const [hidden, setHidden] = useState(() => get(QS_KEY) === '1')
  const [busy, setBusy] = useState(false)
  if (hidden) return null
  const row = 'flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm text-zinc-100 touch-manipulation active:bg-zinc-900'
  return (
    <section className="space-y-3 card-obsidian p-3" aria-label="Quick Start">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[color:var(--accent-gold)]">Quick Start</h2>
        <button type="button" aria-label="Dismiss Quick Start" onClick={() => (set(QS_KEY, '1'), setHidden(true))} className="-m-1 rounded p-2 text-zinc-500 touch-manipulation">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="divide-y divide-vault overflow-hidden rounded border border-vault bg-vault-card">
        <button type="button" onClick={onBloodGroup} className={row}><HeartPulse className="h-4 w-4 shrink-0 text-rose-400" /><span className="flex-1">1. Set blood group &amp; emergency contact</span><ArrowRight className="h-4 w-4 text-zinc-500" /></button>
        <button type="button" onClick={onAddId} className={row}><IdCard className="h-4 w-4 shrink-0 text-amber-400" /><span className="flex-1">2. Scan or add your first ID</span><ArrowRight className="h-4 w-4 text-zinc-500" /></button>
        <button type="button" onClick={onAddHealth} className={row}><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" /><span className="flex-1">3. Add Health Insurance &amp; 24x7 TPA desk</span><ArrowRight className="h-4 w-4 text-zinc-500" /></button>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await seedSampleData()
          } finally {
            setBusy(false)
          }
        }}
        className="flex h-12 w-full items-center justify-center gap-2 btn-gold rounded-lg text-sm font-bold disabled:opacity-60 touch-manipulation"
      >
        <Database className="h-4 w-4" /> Explore with Sample Family Data
      </button>
    </section>
  )
}

/** Shown once the vault has 5+ real records and no backup in 30 days; dismissal lasts a week. */
export function BackupReminder({ realRecordCount, onBackup }: { realRecordCount: number; onBackup: () => void }) {
  const [hidden, setHidden] = useState(() => Date.now() - Number(get(BACKUP_DISMISS_KEY) ?? 0) < 7 * DAY)
  const last = getLastBackupTimestamp()
  if (hidden || realRecordCount < 5 || (last !== null && Date.now() - last < 30 * DAY)) return null
  return (
    <div role="status" className="flex items-start gap-2 rounded border border-amber-500/50 bg-amber-950/30 px-3 py-2">
      <p className="min-w-0 flex-1 text-xs text-amber-100">
        {last === null ? 'You have not backed up this vault yet.' : 'Your last backup is over 30 days old.'} If this device is lost, your records are gone.{' '}
        <button type="button" onClick={onBackup} className="font-bold underline touch-manipulation">Back up now</button>
      </p>
      <button type="button" aria-label="Dismiss reminder" onClick={() => (set(BACKUP_DISMISS_KEY, String(Date.now())), setHidden(true))} className="-m-1 shrink-0 rounded p-1.5 text-amber-300 touch-manipulation">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
