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

/** Crisp military double-pulse. */
export function triggerTacticalHaptic() {
  triggerHapticPulse([25, 40, 25])
}

/**
 * Zero-dependency Web Audio "bolt slammed home" cue, tuned for phone
 * micro-speakers (no sub-300Hz content they can't reproduce): a 15ms metallic
 * latch click (sine 1800→800Hz) followed by a 70ms mechanical bolt strike
 * (triangle 420→320Hz) that starts 10ms in.
 */
export function playTacticalChirp() {
  if (!isAudioFeedbackEnabled()) return
  try {
    const AudioContextCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextCtor) return
    const ctx = new AudioContextCtor()
    const now = ctx.currentTime

    const tone = (type: OscillatorType, from: number, to: number, start: number, duration: number, peak: number, stopAfter: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(from, start)
      osc.frequency.exponentialRampToValueAtTime(to, start + duration)
      gain.gain.setValueAtTime(peak, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + stopAfter)
    }

    tone('sine', 1800, 800, now, 0.015, 0.25, 0.02) // metallic latch click
    tone('triangle', 420, 320, now + 0.01, 0.07, 0.3, 0.08) // bolt strike

    setTimeout(() => ctx.close().catch(() => {}), 150)
  } catch {
    // Audio blocked or unsupported — the cue is purely decorative.
  }
}
