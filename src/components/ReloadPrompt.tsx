import { useRegisterSW } from 'virtual:pwa-register/react'

/** Bottom banner shown when a new service worker is waiting; tapping it applies the update. */
export function ReloadPrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <button
      type="button"
      onClick={() => updateServiceWorker(true)}
      className="fixed inset-x-0 bottom-20 z-[60] mx-auto w-full max-w-md overflow-x-hidden border border-amber-500/60 bg-zinc-950 px-4 py-3 text-center font-mono text-[11px] uppercase tracking-wider text-amber-400 print:hidden"
    >
      [ Update Available — Tap to Apply ]
    </button>
  )
}
