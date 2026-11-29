import { useEffect, useRef } from 'react'

/**
 * Android / browser Back handling for a single-page PWA.
 *
 * Every open overlay (modal, drawer, Settings, a non-home tab) is a "layer". Opening one pushes a history entry, so
 * the system Back gesture pops that entry instead of leaving the app, and the popstate closes the topmost layer.
 * With no layer open there is nothing of ours in the history, so Back exits normally.
 *
 * History entries carry no identity: only their COUNT has to equal the layer depth. That is what keeps the two in
 * sync without loops: a layer closed by the UI removes surplus entries with one `history.go(-n)`; a layer closed by
 * Back has already had its entry popped, so nothing more is done. We never push in response to a popstate.
 */

interface Layer {
  close: () => void
}

const layers: Layer[] = []
/** History entries this module has pushed and that are still above the app's base entry. */
let entries = 0
/** Programmatic `history.go` calls whose popstate must be swallowed rather than treated as a Back gesture. */
let ignoredPops = 0
let flushQueued = false

/** Drops entries that no longer have a layer, in a single traversal (a burst of closes must not issue several). */
function flush() {
  flushQueued = false
  const surplus = entries - layers.length
  if (surplus <= 0) return
  entries -= surplus
  ignoredPops++
  history.go(-surplus)
}

function queueFlush() {
  if (flushQueued) return
  flushQueued = true
  queueMicrotask(flush)
}

/** Exported for tests; components use `useBackLayer`. */
export function registerLayer(close: () => void): () => void {
  const layer: Layer = { close }
  layers.push(layer)
  entries++
  history.pushState({ kosh: entries }, '')
  return () => {
    const index = layers.indexOf(layer)
    if (index === -1) return // already removed by a Back gesture
    layers.splice(index, 1)
    queueFlush() // closed from the UI: remove its history entry
  }
}

function onPopState() {
  if (ignoredPops > 0) {
    ignoredPops--
    return
  }
  if (entries === 0) return // back past our base entry: the browser is leaving, let it
  entries--
  // Closing unmounts the layer, whose cleanup finds it already removed and leaves history alone.
  layers.pop()?.close()
}

let installed = false
/** Wires the popstate listener once, and clears history entries left over from before a page reload. */
export function installBackNavigation(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('popstate', onPopState)
  // A reload keeps the browser's history but not our layers: step back to the base entry so Back is not dead.
  const stale = (history.state as { kosh?: number } | null)?.kosh
  if (typeof stale === 'number' && stale > 0) {
    ignoredPops++
    history.go(-stale)
  }
}

/**
 * Registers `onClose` as a Back-closable layer while `active` is true. Pass `true` from a component that is only
 * mounted while it is open (a modal), or the open flag for one that stays mounted (Settings, the active tab).
 */
export function useBackLayer(active: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!active) return
    return registerLayer(() => closeRef.current())
  }, [active])
}
