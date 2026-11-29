import { useState } from 'react'
import { usePersonaLens } from '../utils/personaLens'
import { BackButton } from '../components/ui/BackButton'
import { ChangePinPanel } from '../components/settings/ChangePinPanel'
import { BackupPanel } from '../components/settings/BackupPanel'
import {
  isAudioFeedbackEnabled,
  isHapticFeedbackEnabled,
  playTacticalChirp,
  setAudioFeedbackEnabled,
  setHapticFeedbackEnabled,
  triggerTacticalHaptic,
} from '../utils/tacticalFeedback'

interface SettingsViewProps {
  onBack: () => void
}

interface SwitchRowProps {
  label: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
}

/** A high-contrast tactical checkbox: `[X]` armed, `[ ]` off. Whole row is the touch target. */
function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex min-h-12 w-full items-center gap-3 rounded border px-3 py-2 text-left font-mono transition-colors touch-manipulation ${
        checked
          ? 'border-emerald-500 bg-emerald-950/30 text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
          : 'border-zinc-800 bg-zinc-900/90 text-zinc-400'
      }`}
    >
      <span className="shrink-0 text-sm font-bold">{checked ? '[X]' : '[ ]'}</span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold tracking-wider">{label}</span>
        {hint && <span className="block text-[10px] font-normal tracking-wide text-zinc-500">{hint}</span>}
      </span>
    </button>
  )
}

export function SettingsView({ onBack }: SettingsViewProps) {
  const [audio, setAudio] = useState(isAudioFeedbackEnabled)
  const [haptic, setHaptic] = useState(isHapticFeedbackEnabled)
  const lens = usePersonaLens()
  const hapticSupported = typeof navigator !== 'undefined' && 'vibrate' in navigator

  const toggleAudio = (next: boolean) => {
    setAudioFeedbackEnabled(next)
    setAudio(next)
    if (next) playTacticalChirp() // audible confirmation, and it counts as the user gesture audio needs
  }

  const toggleHaptic = (next: boolean) => {
    setHapticFeedbackEnabled(next)
    setHaptic(next)
    if (next) triggerTacticalHaptic()
  }

  return (
    <div className="space-y-4">
      <BackButton onClick={onBack} />
      <h1 className="text-xl font-semibold text-gray-100">Settings</h1>

      <section className="space-y-2">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-gray-500">Preferences</h2>
        <SwitchRow
          label="AUDIBLE FEEDBACK (CHIRP)"
          hint="Latch-and-bolt sound when a task is neutralized. Off by default."
          checked={audio}
          onChange={toggleAudio}
        />
        <SwitchRow
          label="HAPTIC VIBRATION"
          hint={hapticSupported ? 'Pulse when a task is neutralized.' : 'Not supported by this browser or device.'}
          checked={haptic}
          onChange={toggleHaptic}
        />
      </section>

      <section className="space-y-2">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-gray-500">Vault Management</h2>
        <ChangePinPanel />
        {lens === 'trusted' ? (
          <p className="rounded border border-zinc-800 bg-zinc-900/90 p-3 font-mono text-[11px] text-zinc-400">Backup and restore are available in Owner view.</p>
        ) : (
        <BackupPanel
          onRestored={() => {
            // Preferences may have just been rehydrated from the backup.
            setAudio(isAudioFeedbackEnabled())
            setHaptic(isHapticFeedbackEnabled())
          }}
        />
        )}
      </section>
    </div>
  )
}
