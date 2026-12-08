import { useState } from 'react'
import { useLensAccess } from '../utils/personaLens'
import { BackButton } from '../components/ui/BackButton'
import { SyncPanel } from '../components/settings/SyncPanel'
import { SharePairPanel } from '../components/settings/SharePairPanel'
import { ChangePinPanel } from '../components/settings/ChangePinPanel'
import { resetAllHints } from '../components/common/FeatureHintBanner'
import { replayWelcomeTour } from '../utils/welcomeTour'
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

const GUIDE: { term: string; text: string }[] = [
  { term: 'Owner', text: 'Full access to all shared and private records on this device.' },
  { term: 'Co-Owner (Spouse)', text: 'Full read/write on shared records; keeps their own device-only Private items. Cannot see the owner\'s Private records or export the vault.' },
  { term: 'Trusted (Emergency Viewer)', text: 'Read-only access strictly to records tagged Trusted. No add, edit, delete or backup.' },
  { term: 'Private toggle', text: 'Stays strictly on this device ("dies with me") and never syncs. Turns Trusted off.' },
  { term: 'Trusted toggle', text: 'Lets the Trusted viewer open this record. Has no effect on Co-Owner, who sees every non-private record.' },
]

/** Collapsible explanation of the three lenses and the two record flags, kept out of the record form to save space. */
function AccessGuide() {
  return (
    <details className="rounded border border-zinc-800 bg-zinc-900/90">
      <summary className="flex min-h-12 cursor-pointer select-none items-center px-3 font-mono text-[11px] font-bold tracking-wider text-zinc-300 touch-manipulation">
        ACCESS &amp; SHARING GUIDE
      </summary>
      <dl className="space-y-2 px-3 pb-3">
        {GUIDE.map(({ term, text }) => (
          <div key={term}>
            <dt className="font-mono text-[11px] font-bold text-cyan-300">{term}</dt>
            <dd className="text-xs text-zinc-400">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

const HOW_IT_WORKS: { term: string; text: string }[] = [
  { term: 'Local storage', text: 'Everything, including photos and PDFs, stays on this device. Only encrypted sync envelopes leave it, and only for people you pair.' },
  { term: 'Add and find', text: 'Household tab: pick a person or asset, open a section and tap + to add. Tap Copy on a record to copy its number.' },
  { term: 'Renewals', text: 'Schedule tab lists expiries and recurring tasks. Use + Calendar for a phone reminder 7 days ahead.' },
  { term: 'Emergency', text: 'Emergency tab shows blood group, allergies, ICE contacts and insurer helplines, and the offline QR card.' },
  { term: 'Sharing', text: 'Private stays on this device. Pair a Co-Owner to co-manage, or a Trusted viewer for read-only emergency access. Sync runs quietly in the background.' },
  { term: 'Backups', text: 'Settings → Backup creates a passphrase-encrypted .kosh file. Keep a copy off this phone, and remember the passphrase.' },
]

function HowKoshWorks() {
  const [note, setNote] = useState<string | null>(null)
  const btn = 'min-h-11 flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 font-mono text-[11px] font-bold text-zinc-200 touch-manipulation'
  return (
    <details className="rounded border border-zinc-800 bg-zinc-900/90">
      <summary className="flex min-h-12 cursor-pointer select-none items-center px-3 font-mono text-[11px] font-bold tracking-wider text-zinc-300 touch-manipulation">HOW KOSH WORKS</summary>
      <div className="space-y-3 px-3 pb-3">
        <dl className="space-y-2">
          {HOW_IT_WORKS.map(({ term, text }) => (
            <div key={term}>
              <dt className="font-mono text-[11px] font-bold text-cyan-300">{term}</dt>
              <dd className="text-xs text-zinc-400">{text}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={replayWelcomeTour}>Replay Welcome Tour</button>
          <button type="button" className={btn} onClick={() => { resetAllHints(); setNote('Tips will show again.') }}>Reset Tips</button>
        </div>
        {note && <p role="status" className="font-mono text-[11px] text-emerald-400">{note}</p>}
      </div>
    </details>
  )
}

export function SettingsView({ onBack }: SettingsViewProps) {
  const [audio, setAudio] = useState(isAudioFeedbackEnabled)
  const [haptic, setHaptic] = useState(isHapticFeedbackEnabled)
  const { canWrite, canExport } = useLensAccess()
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

      <SyncPanel />

      {canExport && <SharePairPanel />}

      <HowKoshWorks />
      <AccessGuide />

      <section className="space-y-2">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-gray-500">Vault Management</h2>
        {canWrite && <ChangePinPanel />}
        {!canExport ? (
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
