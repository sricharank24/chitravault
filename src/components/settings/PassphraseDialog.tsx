import { useState } from 'react'
import type { FormEvent } from 'react'
import { useBackLayer } from '../../utils/backNavigation'

export const MIN_BACKUP_PASSPHRASE = 8

interface Props {
  title: string
  description: string
  submitLabel: string
  /** Export asks twice, so a typo can't make the backup unrecoverable. */
  confirm?: boolean
  /** Resolves to an error to show (dialog stays open) or null on success (caller closes it). */
  onSubmit: (passphrase: string) => Promise<string | null>
  onCancel: () => void
}

const field = 'h-11 w-full rounded border border-zinc-800 bg-black/60 px-3 text-base text-zinc-100 focus:border-[color:var(--accent-gold)] focus:outline-none'

/** Backup passphrase prompt (Track F3). Independent of the vault PIN. */
export function PassphraseDialog({ title, description, submitLabel, confirm, onSubmit, onCancel }: Props) {
  useBackLayer(true, onCancel)
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (confirm && pass.length < MIN_BACKUP_PASSPHRASE) return setError(`Use at least ${MIN_BACKUP_PASSPHRASE} characters.`)
    if (confirm && pass !== again) return setError('The two passphrases do not match.')
    setBusy(true)
    setError(null)
    const failure = await onSubmit(pass)
    if (failure) {
      setError(failure)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-4" role="dialog" aria-modal="true" aria-label={title}>
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
        <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-amber-400">{title}</h3>
        <p className="text-xs text-zinc-400">{description}</p>
        {error && <p role="alert" className="rounded border border-rose-500 bg-rose-950/40 px-2 py-1.5 text-center font-mono text-[11px] font-bold text-rose-400">{error}</p>}
        <input type="password" autoComplete="new-password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} aria-label="Backup passphrase" placeholder="Backup passphrase" className={field} />
        {confirm && <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} aria-label="Confirm passphrase" placeholder="Confirm passphrase" className={field} />}
        {confirm && <p className="text-[11px] text-amber-300">If you forget this passphrase the backup cannot be opened. Kosh cannot recover it.</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={!pass || busy} className="h-11 flex-1 btn-gold rounded text-sm font-bold disabled:opacity-50 touch-manipulation">{busy ? 'Working…' : submitLabel}</button>
          <button type="button" onClick={onCancel} disabled={busy} className="h-11 flex-1 rounded border border-zinc-700 text-sm font-semibold text-zinc-300 touch-manipulation">Cancel</button>
        </div>
      </form>
    </div>
  )
}
