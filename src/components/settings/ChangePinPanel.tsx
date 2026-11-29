import { useState } from 'react'
import type { FormEvent } from 'react'
import { changePin, getLockoutSecondsRemaining, isPinConfigured, isValidPinFormat, PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../../utils/auth'

const field =
  'h-12 w-full rounded border border-zinc-800 bg-zinc-950 px-3 font-mono text-base tracking-[0.4em] text-white placeholder-zinc-600 focus:border-emerald-500 focus:outline-none'

const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH)

/** Change Vault PIN: current PIN first, then the new PIN twice. Existing records are never touched. */
export function ChangePinPanel() {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  if (!isPinConfigured()) return null

  const reset = () => {
    setCurrent('')
    setNext('')
    setConfirm('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!isValidPinFormat(next)) return setMessage({ tone: 'error', text: `New PIN must be ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digits.` })
    if (next !== confirm) return setMessage({ tone: 'error', text: 'New PIN and confirmation do not match.' })
    if (next === current) return setMessage({ tone: 'error', text: 'New PIN must differ from the current PIN.' })
    setBusy(true)
    setMessage(null)
    try {
      const result = await changePin(current, next)
      if (result === 'ok') {
        reset()
        setOpen(false)
        setMessage({ tone: 'ok', text: 'PIN updated. Your records were not changed.' })
      } else if (result === 'locked') {
        setMessage({ tone: 'error', text: `Too many attempts. Try again in ${getLockoutSecondsRemaining()}s.` })
      } else if (result === 'wrong_current') {
        setMessage({ tone: 'error', text: 'Current PIN is incorrect.' })
      } else {
        setMessage({ tone: 'error', text: `New PIN must be ${PIN_MIN_LENGTH}-${PIN_MAX_LENGTH} digits.` })
      }
    } catch {
      setMessage({ tone: 'error', text: 'Could not update the PIN. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      {!open && (
        <button
          type="button"
          onClick={() => {
            setMessage(null)
            setOpen(true)
          }}
          className="flex min-h-12 w-full items-center rounded border border-zinc-800 bg-zinc-900/90 px-3 py-2 text-left font-mono text-[11px] font-bold tracking-wider text-zinc-300 touch-manipulation"
        >
          CHANGE VAULT PIN
        </button>
      )}
      {open && (
        <form onSubmit={submit} className="space-y-2 rounded border border-zinc-800 bg-zinc-900/90 p-3">
          <span className="font-mono text-[11px] font-bold tracking-wider text-zinc-300">CHANGE VAULT PIN</span>
          <input type="password" inputMode="numeric" autoComplete="current-password" aria-label="Current PIN" placeholder="Current PIN" value={current} onChange={(e) => setCurrent(onlyDigits(e.target.value))} className={field} />
          <input type="password" inputMode="numeric" autoComplete="new-password" aria-label="New PIN" placeholder="New PIN" value={next} onChange={(e) => setNext(onlyDigits(e.target.value))} className={field} />
          <input type="password" inputMode="numeric" autoComplete="new-password" aria-label="Confirm new PIN" placeholder="Confirm new PIN" value={confirm} onChange={(e) => setConfirm(onlyDigits(e.target.value))} className={field} />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                reset()
                setOpen(false)
                setMessage(null)
              }}
              className="h-11 flex-1 rounded text-sm font-semibold text-zinc-400 touch-manipulation"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !current || !next || !confirm}
              className="h-11 flex-[2] rounded bg-emerald-500 text-sm font-bold text-zinc-950 disabled:opacity-50 touch-manipulation"
            >
              {busy ? 'Updating…' : 'Update PIN'}
            </button>
          </div>
        </form>
      )}
      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`font-mono text-[11px] ${message.tone === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}
