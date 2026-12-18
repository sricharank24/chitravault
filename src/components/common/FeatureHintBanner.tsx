import { useState } from 'react'
import { Lightbulb, X } from 'lucide-react'

const key = (id: string) => `kosh_hint_${id}`

export const resetAllHints = () => {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('kosh_hint_')).forEach((k) => localStorage.removeItem(k))
  } catch {
    // Storage unavailable.
  }
}

function seen(id: string): boolean {
  try {
    return localStorage.getItem(key(id)) === '1'
  } catch {
    return false
  }
}

/** A one-time, dismissible tip. Dismissal is remembered in localStorage as `kosh_hint_<id>`. */
export function FeatureHintBanner({ id, children }: { id: string; children: React.ReactNode }) {
  const [hidden, setHidden] = useState(() => seen(id))
  if (hidden) return null
  const dismiss = () => {
    try {
      localStorage.setItem(key(id), '1')
    } catch {
      // Storage unavailable: hidden until reload.
    }
    setHidden(true)
  }
  return (
    <div role="note" className="flex items-start gap-2 rounded border border-[color:var(--accent-gold)]/30 bg-[color:var(--accent-gold)]/10 px-3 py-2">
      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[color:var(--accent-gold)]" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-xs text-cyan-100">{children}</p>
      <button type="button" onClick={dismiss} aria-label="Dismiss tip" className="-m-1 shrink-0 rounded p-1.5 text-[color:var(--accent-gold)] touch-manipulation">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
