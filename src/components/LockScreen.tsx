import { useBackLayer } from '../utils/backNavigation'
import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords, useLegacyDocuments } from '../utils/personaLens'
import { useLiveQuery } from 'dexie-react-hooks'
import { Delete, Fingerprint, Phone, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../db'
import { extractEmergencyData } from '../services/emergencySync'
import { toTelHref } from '../utils/phone'
import {
  authenticateBiometrics,
  clearBiometricCredential,
  clearFailedAttempts,
  getLockoutSecondsRemaining,
  hasBiometricCredential,
  isBiometricsAvailable,
  isValidPinFormat,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  recordFailedAttempt,
  registerBiometrics,
  setupPin,
  verifyPin,
} from '../utils/auth'

interface LockScreenProps {
  hasPin: boolean
  onUnlocked: () => void
  onSetupComplete: () => void
  /** Setup only: skip for this session. */
  onSkipSetup: () => void
}

const SHELL = 'w-full max-w-md mx-auto min-h-screen overflow-x-hidden bg-zinc-950 text-zinc-100 flex flex-col justify-between p-6 select-none'
const BTN =
  'rounded border border-zinc-800 bg-zinc-900/60 py-3 font-mono text-xs uppercase tracking-wider text-zinc-200 transition-colors hover:border-[color:var(--accent-gold)]/60 hover:text-[color:var(--accent-gold)] disabled:opacity-40 disabled:hover:border-zinc-800 disabled:hover:text-zinc-200'
const BTN_PRIMARY =
  'btn-gold rounded py-3 font-mono text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-40'

function PinDots({ length }: { length: number }) {
  return (
    <div className="flex justify-center gap-3 py-4" aria-label={`${length} digits entered`}>
      {Array.from({ length: PIN_MAX_LENGTH }, (_, i) => (
        <span
          key={i}
          className={`h-3 w-3 rounded-full border ${i < length ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]' : 'border-zinc-700'}`}
        />
      ))}
    </div>
  )
}

function Keypad({ onDigit, onBackspace, onClear, disabled }: { onDigit: (d: string) => void; onBackspace: () => void; onClear: () => void; disabled?: boolean }) {
  const key = 'rounded border border-zinc-800 bg-zinc-900/60 py-4 font-mono text-lg text-zinc-100 transition-colors hover:border-zinc-700 active:bg-zinc-800 disabled:opacity-40'
  return (
    <div className="grid grid-cols-3 gap-2">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" disabled={disabled} onClick={() => onDigit(d)} className={key}>
          {d}
        </button>
      ))}
      <button type="button" disabled={disabled} onClick={onClear} aria-label="Clear" className={`${key} text-xs uppercase tracking-wider`}>
        Clear
      </button>
      <button type="button" disabled={disabled} onClick={() => onDigit('0')} className={key}>
        0
      </button>
      <button type="button" disabled={disabled} onClick={onBackspace} aria-label="Backspace" className={`${key} flex items-center justify-center`}>
        <Delete className="h-5 w-5" />
      </button>
    </div>
  )
}

/** Read-only emergency sheet reachable without unlocking. Shows only medical + health-insurance essentials — never IDs, vehicles, or financial records. */
function CrisisTriageSheet({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const householdMembers = useHouseholdMembers()
  const householdRecords = useHouseholdRecords()
  const householdAssets = useHouseholdAssets()
  const emergency = extractEmergencyData(householdMembers ?? [], householdRecords ?? [], householdAssets ?? [])
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []
  const documents = useLegacyDocuments() ?? []
  const profiles = documents.filter((doc) => doc.recordType === 'health_profile')
  const policies = documents.filter((doc) => doc.insuranceKind === 'health')
  // Older, pre-household-model entries still show if they exist.
  const legacyMembers = documents.filter((doc) => doc.recordType === 'household_member')

  const call = (phone: string, label: string) => (
    <a
      key={`${label}-${phone}`}
      href={toTelHref(phone)}
      className="flex items-start gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-3 py-3 font-mono text-xs uppercase tracking-wider text-[color:var(--accent-gold)]"
    >
      <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <span className="shrink-0 whitespace-nowrap text-zinc-400">{phone}</span>
    </a>
  )
  const heading = 'mb-2 font-mono text-[10px] uppercase tracking-widest text-red-400'

  return (
    <div className={`${SHELL} justify-start gap-5 overflow-y-auto`}>
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs uppercase tracking-widest text-red-400">[ 🚨 Crisis Triage — Read Only ]</span>
        <button type="button" onClick={onClose} aria-label="Close triage" className="rounded-lg p-2.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 touch-manipulation">
          <X className="h-5 w-5" />
        </button>
      </div>

      <section>
        <h2 className={heading}>Emergency Contacts &amp; Doctors</h2>
        <div className="flex flex-col gap-2">
          {contacts.map((c) => c.phone && call(c.phone, c.relationship ? `${c.name} · ${c.relationship}` : c.name))}
          {profiles.map((p) => p.doctorPhone && call(p.doctorPhone, p.doctorName || 'Family Doctor'))}
          {profiles.map((p) => p.nearestErPhone && call(p.nearestErPhone, p.nearestErName || 'Nearest ER'))}
          {contacts.every((c) => !c.phone) && profiles.every((p) => !p.doctorPhone && !p.nearestErPhone) && (
            <p className="text-xs text-zinc-500">No contacts on file.</p>
          )}
        </div>
      </section>

      <section>
        <h2 className={heading}>Household Vitals</h2>
        {emergency.vitals.length === 0 && legacyMembers.length === 0 && !profiles.some((p) => p.bloodGroup) ? (
          <p className="text-xs text-zinc-500">No household members on file.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {emergency.vitals.map((v) => (
              <div key={v.memberId} className="flex flex-col gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-zinc-100">{v.name}</p>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">{v.relationship}</p>
                  </div>
                  <span className="shrink-0 rounded bg-red-950/60 px-2 py-1 font-mono text-base font-bold text-red-400">{v.bloodGroup ?? '—'}</span>
                </div>
                <p className="whitespace-pre-wrap text-xs text-zinc-300">{v.notes.length > 0 ? v.notes.join('\n') : 'No medical notes on file.'}</p>
              </div>
            ))}
            {legacyMembers.map((member) => (
              <div key={`legacy-${member.id}`} className="flex flex-col gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-zinc-100">{member.title}</p>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">{member.details?.relationship || '—'}</p>
                  </div>
                  <span className="shrink-0 rounded bg-red-950/60 px-2 py-1 font-mono text-base font-bold text-red-400">
                    {member.details?.bloodGroup || '—'}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-xs text-zinc-300">{member.details?.medicalAlertNotes || 'No medical notes on file.'}</p>
              </div>
            ))}
            {profiles
              .filter((p) => p.bloodGroup)
              .map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/60 px-3 py-2 font-mono text-xs uppercase">
                  <span className="text-zinc-400">{p.holderName || p.title}</span>
                  <span className="text-base font-bold text-red-400">{p.bloodGroup}</span>
                </div>
              ))}
          </div>
        )}
      </section>

      <section>
        <h2 className={heading}>Cashless Health Insurance</h2>
        {emergency.health ? (
          <div className="flex flex-col gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-3">
            <p className="text-sm font-semibold text-zinc-100">{emergency.health.insurer}</p>
            <p className="break-words font-mono text-sm text-zinc-300">Policy: {emergency.health.policyNumber || '—'}</p>
            {emergency.health.tpaDesk && <p className="break-words font-mono text-xs text-zinc-400">TPA desk: {emergency.health.tpaDesk}</p>}
            {emergency.health.helplines.length > 0 ? (
              emergency.health.helplines.map((n) => call(n, '24x7 Cashless Helpline'))
            ) : (
              emergency.health.helplineText && <p className="font-mono text-xs text-zinc-300">Helpline: {emergency.health.helplineText}</p>
            )}
          </div>
        ) : policies.length === 0 ? (
          <p className="text-xs text-zinc-500">No health policy on file.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {policies.map((policy) => (
              <div key={policy.id} className="flex flex-col gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-3">
                <p className="text-sm font-semibold text-zinc-100">{policy.title}</p>
                <p className="break-words font-mono text-sm text-zinc-300">Policy: {policy.documentNumber || '—'}</p>
                {policy.emergencyPhone && call(policy.emergencyPhone, 'TPA Helpline')}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className={heading}>Vehicle RSA &amp; Roadside</h2>
        {emergency.rsa.length === 0 ? (
          <p className="text-xs text-zinc-500">No vehicle insurance on file.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {emergency.rsa.map((card) => (
              <div key={card.recordId} className="flex flex-col gap-2 rounded border border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-semibold text-zinc-100">{card.vehicleName}</p>
                  {card.vehicleReg && (
                    <span className="shrink-0 rounded bg-zinc-950 px-2 py-1 font-mono text-sm font-bold tracking-wider text-zinc-100">{card.vehicleReg}</span>
                  )}
                </div>
                <p className="break-words font-mono text-xs text-zinc-400">
                  {card.insurer} · Policy: {card.policyNumber || '—'}
                </p>
                {card.helplines.length > 0 ? (
                  card.helplines.map((n) => call(n, '24x7 RSA Helpline'))
                ) : (
                  card.helplineText && <p className="font-mono text-xs text-zinc-300">RSA: {card.helplineText}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function UnlockPanel({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [lockSeconds, setLockSeconds] = useState(getLockoutSecondsRemaining)
  const [isChecking, setIsChecking] = useState(false)
  const [showTriage, setShowTriage] = useState(false)
  const [biometricsReady, setBiometricsReady] = useState(false)
  const autoPrompted = useRef(false)

  const tryBiometrics = useCallback(async () => {
    if (await authenticateBiometrics()) onUnlocked()
  }, [onUnlocked])

  useEffect(() => {
    if (!hasBiometricCredential()) return
    let active = true
    // Prompt as soon as the page is actually visible: after an auto-lock the lock screen mounts while the page is
    // still hidden, where the browser would refuse the prompt. Dismissing it leaves the PIN pad ready.
    const prompt = () => {
      if (!active || autoPrompted.current || document.visibilityState !== 'visible') return
      autoPrompted.current = true
      void tryBiometrics()
    }
    isBiometricsAvailable().then((available) => {
      if (!active || !available) return
      setBiometricsReady(true)
      prompt()
    })
    document.addEventListener('visibilitychange', prompt)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', prompt)
    }
  }, [tryBiometrics])

  // Not enrolled on this device yet: offer enrollment here, but only after the PIN has been entered correctly,
  // so nobody holding an unlocked phone can enrol their own face / fingerprint to get past the vault PIN.
  const [canEnroll, setCanEnroll] = useState(false)
  useEffect(() => {
    if (hasBiometricCredential()) return
    let active = true
    isBiometricsAvailable().then((available) => active && setCanEnroll(available))
    return () => {
      active = false
    }
  }, [])

  const enroll = async () => {
    if (!isValidPinFormat(pin) || lockSeconds > 0 || isChecking) return
    // The Face ID / fingerprint prompt must start inside this tap, so it comes before the (slow, async) PIN check.
    const registration = registerBiometrics()
    setIsChecking(true)
    const [ok, registered] = await Promise.all([verifyPin(pin), registration])
    if (!ok) {
      // Wrong PIN: whatever was just registered must not survive.
      clearBiometricCredential()
      setIsChecking(false)
      recordFailedAttempt()
      setPin('')
      const remaining = getLockoutSecondsRemaining()
      setLockSeconds(remaining)
      setError(remaining > 0 ? 'Too many failed attempts.' : 'Incorrect PIN.')
      return
    }
    clearFailedAttempts()
    setIsChecking(false)
    if (registered) onUnlocked()
    else setError('Biometric setup was cancelled. Your PIN still works.')
  }

  useEffect(() => {
    if (lockSeconds <= 0) return
    const timer = setInterval(() => setLockSeconds(getLockoutSecondsRemaining()), 500)
    return () => clearInterval(timer)
  }, [lockSeconds])

  const submit = async () => {
    if (!isValidPinFormat(pin) || lockSeconds > 0 || isChecking) return
    setIsChecking(true)
    const ok = await verifyPin(pin)
    setIsChecking(false)
    if (ok) {
      clearFailedAttempts()
      onUnlocked()
      return
    }
    recordFailedAttempt()
    setPin('')
    const remaining = getLockoutSecondsRemaining()
    setLockSeconds(remaining)
    setError(remaining > 0 ? 'Too many failed attempts.' : 'Incorrect PIN.')
  }

  if (showTriage) return <CrisisTriageSheet onClose={() => setShowTriage(false)} />

  const locked = lockSeconds > 0

  return (
    <div className={`${SHELL} justify-start items-center gap-6`}>
      <header className="flex flex-col items-center gap-3 text-center">
        <div>
          <h1 className="text-2xl font-bold tracking-widest text-[color:var(--accent-gold)]">KOSH</h1>
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-400">// VAULT LOCKED</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTriage(true)}
          aria-label="Crisis Triage — emergency information"
          className="touch-manipulation rounded border border-red-500/60 bg-red-950/30 px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-red-400 hover:bg-red-950/60 active:bg-red-950/80"
        >
          [ 🚨 Crisis Triage ]
        </button>
      </header>

      <div className="flex w-full flex-1 flex-col justify-center gap-3">
        <PinDots length={pin.length} />
        <p className="min-h-4 text-center font-mono text-[11px] uppercase tracking-wider text-red-400" role="alert">
          {locked ? `${error ?? 'Locked'} Retry in ${lockSeconds}s` : error}
        </p>
        <Keypad
          disabled={locked || isChecking}
          onDigit={(d) => {
            setError(null)
            setPin((prev) => (prev.length < PIN_MAX_LENGTH ? prev + d : prev))
          }}
          onBackspace={() => setPin((prev) => prev.slice(0, -1))}
          onClear={() => setPin('')}
        />
        <button type="button" onClick={submit} disabled={pin.length < PIN_MIN_LENGTH || locked || isChecking} className={BTN_PRIMARY}>
          [ UNLOCK ]
        </button>
        {canEnroll && !biometricsReady && (
          <button type="button" onClick={enroll} disabled={pin.length < PIN_MIN_LENGTH || locked || isChecking} className={BTN}>
            <span className="inline-flex items-center justify-center gap-2">
              <Fingerprint className="h-4 w-4" /> Enable Face / Biometric Unlock
            </span>
          </button>
        )}
        {canEnroll && !biometricsReady && <p className="text-center font-mono text-[10px] text-zinc-500">Enter your PIN first, then tap to enable.</p>}
        {biometricsReady && (
          <button type="button" onClick={tryBiometrics} className={BTN}>
            <span className="inline-flex items-center justify-center gap-2">
              <Fingerprint className="h-4 w-4" /> [ ⚡ Biometric Unlock ]
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

function SetupPanel({ onSetupComplete, onSkipSetup }: Pick<LockScreenProps, 'onSetupComplete' | 'onSkipSetup'>) {
  const [step, setStep] = useState<'create' | 'confirm' | 'biometric'>('create')
  const [firstPin, setFirstPin] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [canUseBiometrics, setCanUseBiometrics] = useState(false)
  const [isBusy, setIsBusy] = useState(false)

  useEffect(() => {
    isBiometricsAvailable().then(setCanUseBiometrics)
  }, [])

  const next = async () => {
    if (!isValidPinFormat(pin)) return
    if (step === 'create') {
      setFirstPin(pin)
      setPin('')
      setError(null)
      setStep('confirm')
      return
    }
    if (pin !== firstPin) {
      setError('PINs do not match. Start again.')
      setPin('')
      setFirstPin('')
      setStep('create')
      return
    }
    setIsBusy(true)
    try {
      await setupPin(pin)
      clearFailedAttempts()
      if (canUseBiometrics) setStep('biometric')
      else onSetupComplete()
    } catch {
      setError('Could not save the PIN. Please try again.')
    } finally {
      setIsBusy(false)
    }
  }

  const enableBiometrics = async () => {
    setIsBusy(true)
    const ok = await registerBiometrics()
    setIsBusy(false)
    if (ok) onSetupComplete()
    else setError('Biometric setup was cancelled or failed. You can continue with your PIN.')
  }

  if (step === 'biometric') {
    return (
      <div className={SHELL}>
        <header className="text-center font-mono text-xs uppercase tracking-widest text-[color:var(--accent-gold)]">[ KOSH // ENABLE BIOMETRICS ]</header>
        <div className="flex flex-col gap-3 text-center">
          <Fingerprint className="mx-auto h-12 w-12 text-[color:var(--accent-gold)]" />
          <p className="text-sm text-zinc-400">Unlock with your fingerprint or Face ID. Your PIN always remains as a fallback.</p>
          {error && <p className="font-mono text-[11px] uppercase text-red-400" role="alert">{error}</p>}
          <button type="button" onClick={enableBiometrics} disabled={isBusy} className={BTN_PRIMARY}>
            [ Enable Fingerprint / Face ID ]
          </button>
          <button type="button" onClick={onSetupComplete} disabled={isBusy} className={BTN}>
            [ Skip ]
          </button>
        </div>
        <span />
      </div>
    )
  }

  return (
    <div className={SHELL}>
      <header className="text-center font-mono text-xs uppercase tracking-widest text-[color:var(--accent-gold)]">
        [ KOSH // {step === 'create' ? 'SET MASTER PIN' : 'CONFIRM MASTER PIN'} ]
      </header>
      <div className="flex flex-col gap-3">
        <p className="text-center text-sm text-zinc-400">
          Choose a {PIN_MIN_LENGTH}–{PIN_MAX_LENGTH} digit PIN. It is stored only as a salted hash on this device and cannot be
          recovered if forgotten.
        </p>
        <PinDots length={pin.length} />
        <p className="min-h-4 text-center font-mono text-[11px] uppercase tracking-wider text-red-400" role="alert">
          {error}
        </p>
        <Keypad
          disabled={isBusy}
          onDigit={(d) => {
            setError(null)
            setPin((prev) => (prev.length < PIN_MAX_LENGTH ? prev + d : prev))
          }}
          onBackspace={() => setPin((prev) => prev.slice(0, -1))}
          onClear={() => setPin('')}
        />
        <button type="button" onClick={next} disabled={pin.length < PIN_MIN_LENGTH || isBusy} className={BTN_PRIMARY}>
          {step === 'create' ? '[ Continue ]' : '[ Confirm PIN ]'}
        </button>
      </div>
      <button type="button" onClick={onSkipSetup} className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 hover:text-zinc-300">
        Skip for now
      </button>
    </div>
  )
}

/** Full-screen lock / first-run PIN setup. Rendered as an opaque overlay so the app underneath keeps its state (e.g. a half-filled form) while locked. */
export function LockScreen({ hasPin, onUnlocked, onSetupComplete, onSkipSetup }: LockScreenProps) {
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-zinc-950">
      {hasPin ? <UnlockPanel onUnlocked={onUnlocked} /> : <SetupPanel onSetupComplete={onSetupComplete} onSkipSetup={onSkipSetup} />}
    </div>
  )
}
