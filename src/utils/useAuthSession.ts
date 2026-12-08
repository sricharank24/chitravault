import { useCallback, useEffect, useRef, useState } from 'react'
import { isPinConfigured } from './auth'

export const IDLE_LOCK_MS = 5 * 60 * 1000
/** How long the app may sit in the background before returning to it requires the PIN again. */
export const BACKGROUND_GRACE_MS = 2 * 60 * 1000
const BACKGROUNDED_AT_KEY = 'kosh:backgroundedAt'
const ACTIVITY_EVENTS = ['mousemove', 'keydown', 'touchstart'] as const

/** A picker that never reports back (e.g. the OS kills it) must not disable backgrounding-lock forever. */
const PICKER_GRACE_MS = 2 * 60 * 1000
let pickerActiveSince: number | null = null

/** Marks a camera / file picker as open so the page going hidden doesn't re-lock the session. */
export function setPickerActive(active: boolean) {
  pickerActiveSince = active ? Date.now() : null
}

function isPickerActive(): boolean {
  return pickerActiveSince !== null && Date.now() - pickerActiveSince < PICKER_GRACE_MS
}

function isFileInput(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === 'file'
}

/**
 * In-memory session. Starts locked on every boot (a reload always re-locks),
 * and re-locks when the page is hidden or after 5 idle minutes. Only locks if
 * a PIN is configured.
 */
export function useAuthSession() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [hasPin, setHasPin] = useState(isPinConfigured)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hiddenTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const lock = useCallback(() => setIsAuthenticated(false), [])
  const unlock = useCallback(() => setIsAuthenticated(true), [])
  const completeSetup = useCallback(() => {
    setHasPin(true)
    setIsAuthenticated(true)
  }, [])

  useEffect(() => {
    if (!hasPin || !isAuthenticated) return

    const resetIdle = () => {
      clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(lock, IDLE_LOCK_MS)
    }
    // Switching apps (to copy an OTP or an ID number) shouldn't cost a re-unlock:
    // note when we went to the background, and only lock if we were gone too long.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        sessionStorage.setItem(BACKGROUNDED_AT_KEY, Date.now().toString())
        // Lock while hidden too (not only on return), unless a camera / file picker is what hid the page.
        clearTimeout(hiddenTimer.current)
        hiddenTimer.current = setTimeout(() => {
          if (!isPickerActive()) lock()
        }, BACKGROUND_GRACE_MS)
        return
      }
      clearTimeout(hiddenTimer.current)
      const stored = sessionStorage.getItem(BACKGROUNDED_AT_KEY)
      sessionStorage.removeItem(BACKGROUNDED_AT_KEY)
      const pickerWasOpen = isPickerActive()
      setPickerActive(false)
      if (stored === null || pickerWasOpen) return
      if (Date.now() - parseInt(stored, 10) > BACKGROUND_GRACE_MS) lock()
    }
    // Any file input opening (programmatic input.click() included) is a picker;
    // picking or cancelling ends it.
    const onPickerOpen = (event: Event) => isFileInput(event.target) && setPickerActive(true)
    const onPickerClose = (event: Event) => isFileInput(event.target) && setPickerActive(false)

    resetIdle()
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, resetIdle, { passive: true }))
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('click', onPickerOpen, true)
    document.addEventListener('change', onPickerClose, true)
    document.addEventListener('cancel', onPickerClose, true)
    return () => {
      clearTimeout(idleTimer.current)
      clearTimeout(hiddenTimer.current)
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, resetIdle))
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('click', onPickerOpen, true)
      document.removeEventListener('change', onPickerClose, true)
      document.removeEventListener('cancel', onPickerClose, true)
    }
  }, [hasPin, isAuthenticated, lock])

  return { isAuthenticated, hasPin, unlock, lock, completeSetup }
}
