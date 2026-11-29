import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ClipboardCopy, TriangleAlert } from 'lucide-react'
import { db } from '../db'
import { useHouseholdRecords, useLegacyDocuments, useLensAccess } from '../utils/personaLens'
import { extractEmergencyData } from '../services/emergencySync'
import { buildEmergencyPayload, cardDataFromHousehold, extractEmergencyCardData, mergeCardData, NOT_RECORDED } from '../utils/emergencyCard'

/**
 * Lock-screen sync: assembles the blood group, allergies, insurance and
 * roadside numbers from the vault into one compact text card and copies it,
 * ready to paste into the phone's Medical ID / lock-screen note.
 */
export function EmergencyView() {
  const documents = useLegacyDocuments()
  const members = useLiveQuery(() => db.household_members.toArray(), [])
  const records = useHouseholdRecords()
  const assets = useLiveQuery(() => db.household_assets.toArray(), [])
  const { canWrite } = useLensAccess()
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

  return (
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
  )
}
