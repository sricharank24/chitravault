import { useSyncExternalStore } from 'react'

/** When on, monetary values render as `MASK` (account / policy numbers and helplines are never masked). */
const KEY = 'kosh_privacy_mask'
export const MASK = '••••••'

const listeners = new Set<() => void>()

export function isPrivacyMasked(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true'
  } catch {
    return false
  }
}

export function setPrivacyMasked(value: boolean): void {
  try {
    localStorage.setItem(KEY, String(value))
  } catch {
    // Storage unavailable — the choice lasts until reload.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export function usePrivacyMask(): boolean {
  return useSyncExternalStore(subscribe, isPrivacyMasked, () => false)
}

/** `value` normally, `MASK` while privacy mode is on. */
export function useMasked(value: string | null | undefined): string {
  const masked = usePrivacyMask()
  return masked ? MASK : (value ?? '')
}
