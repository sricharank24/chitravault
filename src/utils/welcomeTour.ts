import { useSyncExternalStore } from 'react'

const SEEN_KEY = 'kosh_welcome_v2_seen'
const INTENT_KEY = 'kosh_onboarding_intent_done'
let forced = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
const read = (k: string) => {
  try {
    return localStorage.getItem(k) === '1'
  } catch {
    return false
  }
}
const write = (k: string) => {
  try {
    localStorage.setItem(k, '1')
  } catch {
    // Storage unavailable.
  }
}

export const hasSeenWelcomeV2 = () => read(SEEN_KEY)
export function markWelcomeV2Seen() {
  write(SEEN_KEY)
  forced = false
  emit()
}
export function replayWelcomeTour() {
  forced = true
  emit()
}
/** True until the v2 tour has been seen (or while a replay is requested). */
export const useWelcomeTourVisible = () => useSyncExternalStore(subscribe, () => forced || !read(SEEN_KEY), () => false)

export const isIntentDone = () => read(INTENT_KEY)
export function markIntentDone() {
  write(INTENT_KEY)
  emit()
}
export const useIntentDone = () => useSyncExternalStore(subscribe, () => read(INTENT_KEY), () => true)
