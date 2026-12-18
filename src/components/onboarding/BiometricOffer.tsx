import { useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { registerBiometrics } from '../../utils/auth'

/** Offered once after pairing or a PIN unlock on a device that supports Face / fingerprint but has none enrolled. */
export function BiometricOffer({ onDone }: { onDone: (enrolled: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="fixed inset-0 z-[93] flex items-center justify-center bg-black/80 px-4" role="dialog" aria-modal="true" aria-label="Enable Face / Biometric Unlock">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-white/10 bg-zinc-950 p-4 text-center">
        <Fingerprint className="mx-auto h-10 w-10 text-[color:var(--accent-gold)]" />
        <h2 className="text-base font-bold text-white">Unlock with your face or fingerprint?</h2>
        <p className="text-xs text-slate-400">Kosh will ask for it each time you open the app. Your PIN always stays as the fallback.</p>
        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const ok = await registerBiometrics()
            setBusy(false)
            if (ok) onDone(true)
            else setError('That was cancelled. You can try again or use your PIN.')
          }}
          className="btn-gold h-12 rounded-lg text-sm font-bold disabled:opacity-60 touch-manipulation"
        >
          Enable Face / Biometric Unlock
        </button>
        <button type="button" onClick={() => onDone(false)} className="min-h-10 text-xs text-slate-500 touch-manipulation">
          Not now
        </button>
      </div>
    </div>
  )
}
