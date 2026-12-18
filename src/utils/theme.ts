import { useSyncExternalStore } from 'react'

/** Light / dark appearance. Stored in localStorage and applied as `data-theme` on <html>; index.html applies it before first paint. */
export type Theme = 'dark' | 'light'

const KEY = 'kosh_theme'
const CANVAS: Record<Theme, string> = { dark: '#0A0C10', light: '#F7F6F2' }
const listeners = new Set<() => void>()

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  // The shared UI atoms use Tailwind's `dark:` variant, which follows this class.
  root.classList.toggle('dark', theme === 'dark')
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', CANVAS[theme])
  const scheme = document.querySelector('meta[name="color-scheme"]')
  if (scheme) scheme.setAttribute('content', theme)
}

export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // Storage unavailable: applies until reload.
  }
  applyTheme(theme)
  listeners.forEach((l) => l())
}

applyTheme(getTheme())

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, getTheme, () => 'dark' as const)
