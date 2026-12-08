import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { Phone } from 'lucide-react'
import { FeatureHintBanner } from '../components/common/FeatureHintBanner'
import { OfflineEmergencyQrCard } from '../components/emergency/OfflineEmergencyQrCard'
import { MASK, usePrivacyMask } from '../utils/privacyMode'
import { toTelHref } from '../utils/phone'
import { Check, ClipboardCopy, TriangleAlert } from 'lucide-react'
import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords, useLegacyDocuments, useLensAccess } from '../utils/personaLens'
import { extractEmergencyData } from '../services/emergencySync'
import { buildEmergencyPayload, cardDataFromHousehold, extractEmergencyCardData, mergeCardData, NOT_RECORDED } from '../utils/emergencyCard'

/**
 * Lock-screen sync: assembles the blood group, allergies, insurance and
 * roadside numbers from the vault into one compact text card and copies it,
 * ready to paste into the phone's Medical ID / lock-screen note.
 */
export function EmergencyView() {
  const documents = useLegacyDocuments()
  const members = useHouseholdMembers()
  const records = useHouseholdRecords()
  const assets = useHouseholdAssets()
  const { canWrite, isLocalSpace, lens } = useLensAccess()
  const masked = usePrivacyMask()
  // Contacts belong to this device's own household: never shown inside a paired vault or to the Trusted lens.
  const contacts = useLiveQuery(() => db.contacts.toArray(), [])
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')

  if (documents === undefined || members === undefined || records === undefined || assets === undefined) return null

  // The household model is the source; anything it has no value for falls back to the older document entries.
  const data = mergeCardData(cardDataFromHousehold(extractEmergencyData(members, records, assets)), extractEmergencyCardData(documents))
  const payload = buildEmergencyPayload(data)
  const gaps = Object.values(data).filter((value) => value === NOT_RECORDED).length

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload)
      setStatus('copied')
      setTimeout(() => setStatus('idle'), 2500)
    } catch {
      setStatus('failed')
    }
  }

  const emergency = extractEmergencyData(members, records, assets)
  const ownContacts = isLocalSpace && lens !== 'trusted' ? (contacts ?? []) : []
  const dial = (phone: string, label: string) => (
    <a key={`${label}-${phone}`} href={toTelHref(phone)} className="flex items-start gap-2 px-3 py-2.5 text-sm text-amber-300 touch-manipulation">
      <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <span className="shrink-0 whitespace-nowrap font-mono text-xs text-zinc-300">{phone}</span>
    </a>
  )
  const heading = 'font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500'
  const box = 'divide-y divide-vault overflow-hidden rounded border border-vault bg-vault-card'
  const primary = emergency.vitals[0]
  const qrParts = [
    'KOSH EMERGENCY',
    primary && `${primary.name}`,
    primary?.bloodGroup && `Blood: ${primary.bloodGroup}`,
    primary?.allergies && `Allergies: ${primary.allergies}`,
    (primary?.iceName || primary?.icePhone) ? `ICE: ${[primary.iceName, primary.icePhone].filter(Boolean).join(' ')}` : ownContacts[0] && `ICE: ${ownContacts[0].name} ${ownContacts[0].phone}`,
    emergency.health && `TPA: ${emergency.health.helplineText || emergency.health.tpaDesk || '-'}`,
    emergency.health?.policyNumber && `Policy: ${emergency.health.policyNumber}`,
  ].filter(Boolean) as string[]

  return (
    <div className="space-y-4">
    <FeatureHintBanner id="emergency_tab">Everything here works offline. Tap a number to call. Private records are never shown to Co-Owners or on the QR.</FeatureHintBanner>
    <section className="space-y-2" aria-label="Household emergency summary">
      <h2 className={heading}>Family medical &amp; ICE</h2>
      <div className={box}>
        {emergency.vitals.length === 0 && <p className="px-3 py-2 text-xs text-zinc-500">No members yet.</p>}
        {emergency.vitals.map((v) => {
          const note = v.notes.join(' / ')
          return (
            <div key={v.memberId} className="space-y-1 px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words text-sm font-semibold text-zinc-100">{v.name} <span className="font-mono text-[10px] uppercase text-zinc-500">{v.relationship}</span></p>
                <span className="shrink-0 rounded bg-red-950/60 px-2 py-0.5 font-mono text-sm font-bold text-red-400">{v.bloodGroup ?? '—'}</span>
              </div>
              <p className="break-words text-xs text-zinc-300">Allergies: {v.allergies || (note ? 'see notes' : 'not recorded')}</p>
              {note && <p className="break-words text-xs text-zinc-400">{note}</p>}
              {v.icePhone ? dial(v.icePhone, `ICE: ${v.iceName || 'Emergency contact'}`) : null}
            </div>
          )
        })}
        {ownContacts.filter((c) => c.phone).map((c) => dial(c.phone, `ICE: ${c.relationship ? `${c.name} · ${c.relationship}` : c.name}`))}
      </div>

      <h2 className={heading}>Health insurance &amp; TPA</h2>
      <div className={box}>
        {emergency.healthAll.length === 0 && <p className="px-3 py-2 text-xs text-zinc-500">No health policy on file.</p>}
        {emergency.healthAll.map((h) => (
          <div key={h.recordId} className="px-3 py-2.5">
            <p className="break-words text-sm font-semibold text-zinc-100">{h.insurer}</p>
            <p className="break-words font-mono text-xs text-zinc-400">Policy: {h.policyNumber || '—'}{h.tpaDesk ? ` · TPA: ${h.tpaDesk}` : ''}</p>
            {h.coveredNames.length > 0 && <p className="break-words text-xs text-zinc-500">Covers: {h.coveredNames.join(', ')}</p>}
            {h.helplines.length > 0 ? h.helplines.map((n) => dial(n, '24x7 TPA / Claim helpline')) : h.helplineText && <p className="font-mono text-xs text-zinc-300">Helpline: {h.helplineText}</p>}
          </div>
        ))}
      </div>

      <h2 className={heading}>Term life</h2>
      <div className={box}>
        {emergency.life.length === 0 && <p className="px-3 py-2 text-xs text-zinc-500">No term life policy on file.</p>}
        {emergency.life.map((l) => (
          <div key={l.recordId} className="px-3 py-2.5">
            <p className="break-words text-sm font-semibold text-zinc-100">{l.insurer}</p>
            <p className="break-words font-mono text-xs text-zinc-400">Policy: {l.policyNumber || '—'} · Sum assured: {l.sumAssured ? (masked ? MASK : `₹${Number(l.sumAssured).toLocaleString('en-IN')}`) : '—'}</p>
            {l.helplines.length > 0 ? l.helplines.map((n) => dial(n, 'Claim helpline')) : l.helplineText && <p className="font-mono text-xs text-zinc-300">Claims: {l.helplineText}</p>}
          </div>
        ))}
      </div>

      <h2 className={heading}>Vehicle RSA</h2>
      <div className={box}>
        {emergency.rsa.length === 0 && <p className="px-3 py-2 text-xs text-zinc-500">No vehicle insurance on file.</p>}
        {emergency.rsa.map((r) => (
          <div key={r.recordId} className="px-3 py-2.5">
            <p className="break-words text-sm font-semibold text-zinc-100">{r.vehicleName}{r.vehicleReg ? ` · ${r.vehicleReg}` : ''}</p>
            <p className="break-words font-mono text-xs text-zinc-400">{r.insurer} · Policy: {r.policyNumber || '—'}</p>
            {r.helplines.length > 0 ? r.helplines.map((n) => dial(n, '24x7 RSA helpline')) : r.helplineText && <p className="font-mono text-xs text-zinc-300">RSA: {r.helplineText}</p>}
          </div>
        ))}
      </div>
    </section>

    <OfflineEmergencyQrCard text={qrParts.join('\n')} />

    <section className="relative flex flex-col gap-3 overflow-hidden rounded-lg border border-rose-500/40 bg-zinc-950 p-3 pl-4">
      <div className="absolute inset-y-0 left-0 w-1 bg-rose-500" />
      <div>
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-rose-400">[ Lock Screen Sync ]</h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Copy your emergency card, then paste it into Notes or your phone&apos;s Medical ID so responders can read it without
          unlocking the vault.
        </p>
      </div>

      <pre className="select-all overflow-x-auto whitespace-pre-wrap break-words rounded border border-zinc-800 bg-black/60 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200">
        {payload}
      </pre>

      {gaps > 0 && canWrite && (
        <p className="flex items-start gap-1.5 font-mono text-[10px] text-amber-400">
          <TriangleAlert className="mt-px h-3 w-3 shrink-0" />
          {gaps} field{gaps === 1 ? '' : 's'} not recorded yet — add a Family Member, Health Note, Health Insurance and Motor
          Insurance to fill them in.
        </p>
      )}

      <button
        type="button"
        onClick={copy}
        className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-rose-500 bg-rose-950/30 px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.25)] transition active:translate-y-px active:bg-rose-900/40 touch-manipulation"
      >
        {status === 'copied' ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
        {status === 'copied' ? '[ Copied ]' : '[ Copy Emergency Card ]'}
      </button>

      {status === 'failed' && (
        <p role="alert" className="font-mono text-[11px] text-rose-400">
          [ COPY BLOCKED // SELECT THE TEXT ABOVE AND COPY IT MANUALLY ]
        </p>
      )}

      <p className="font-mono text-[10px] text-zinc-500">
        This leaves the vault: the clipboard and anything you paste it into can be read without your PIN. Clear the clipboard
        after pasting.
      </p>
    </section>
    </div>
  )
}
