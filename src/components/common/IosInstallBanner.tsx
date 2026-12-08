import { useState } from 'react'
import { Share, X } from 'lucide-react'

const KEY = 'kosh_ios_banner_dismissed'

function needsInstall(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const safari = /Safari/.test(ua) && !/(CriOS|FxiOS|EdgiOS|OPiOS)/.test(ua)
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  return ios && safari && !standalone
}

/** iOS Safari evicts website data after a week of disuse unless the app is on the Home Screen. */
export function IosInstallBanner() {
  const [hidden, setHidden] = useState(() => {
    try {
      return !needsInstall() || localStorage.getItem(KEY) === '1'
    } catch {
      return !needsInstall()
    }
  })
  if (hidden) return null
  return (
    <div role="alert" className="flex items-start gap-2 rounded border border-amber-500/50 bg-amber-950/30 px-3 py-2">
      <Share className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-xs text-amber-100">
        Safari may delete this vault&apos;s data if you don&apos;t open it for a while. Tap Share, then &quot;Add to Home Screen&quot;, to keep it safe.
      </p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1')
          } catch {
            // ignore
          }
          setHidden(true)
        }}
        className="-m-1 shrink-0 rounded p-1.5 text-amber-300 touch-manipulation"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
