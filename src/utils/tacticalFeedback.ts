export const AUDIO_KEY = 'kosh_audio_feedback_enabled'
export const HAPTIC_KEY = 'kosh_haptic_feedback_enabled'

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const stored = localStorage.getItem(key)
    return stored === null ? fallback : stored === 'true'
  } catch {
    return fallback
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage unavailable — the preference simply won't persist.
  }
}

// Read at call time (not cached), so a Settings toggle takes effect on the very next event.
/** Audible feedback is opt-in: muted until the user turns it on. */
export const isAudioFeedbackEnabled = () => readFlag(AUDIO_KEY, false)
/** Haptic feedback is on by default. */
export const isHapticFeedbackEnabled = () => readFlag(HAPTIC_KEY, true)
export const setAudioFeedbackEnabled = (enabled: boolean) => writeFlag(AUDIO_KEY, enabled)
export const setHapticFeedbackEnabled = (enabled: boolean) => writeFlag(HAPTIC_KEY, enabled)

/** Vibrates with the given pattern unless haptics are switched off. A no-op where the Vibration API isn't available (e.g. iOS Safari, desktop). */
export function triggerHapticPulse(pattern: number | number[]) {
  if (!isHapticFeedbackEnabled()) return
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(pattern)
  }
}

/** Short double-pulse. */
export function triggerTacticalHaptic() {
  triggerHapticPulse([25, 40, 25])
}
