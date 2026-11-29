import { useLiveQuery } from 'dexie-react-hooks'
import { Phone } from 'lucide-react'
import { db } from '../../db'
import type { HouseholdRecord } from '../../types/household'
import { formatIndianCompact } from '../../utils/indianCurrency'
import { useHouseholdRecords } from '../../utils/personaLens'
import { extractPhoneNumbers, toTelHref } from '../../utils/phone'
import { MASK, usePrivacyMask } from '../../utils/privacyMode'

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** The family floater if there is one, else any health policy; the term policy likewise. Already lens-filtered. */
function pickPolicies(records: HouseholdRecord[]) {
  const health = records.filter((r) => r.category === 'health' && r.subType === 'mediclaim')
  const floater = health.find((r) => r.details?.plan_type !== 'individual') ?? health[0]
  const life = records.filter((r) => r.subType === 'term_life')
  return { floater, term: life[0] ?? records.find((r) => r.subType === 'employer_life') }
}

function PolicyLine({ title, record, sumKey, sumLabel }: { title: string; record?: HouseholdRecord; sumKey: string; sumLabel: string }) {
  const masked = usePrivacyMask()
  if (!record) {
    return (
      <div>
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{title}</span>
        <p className="font-mono text-[11px] text-zinc-500">[ NOT ON FILE ]</p>
      </div>
    )
  }
  const sum = Number(text(record.details?.[sumKey])) || 0
  const helpline = text(record.details?.toll_free)
  const tel = extractPhoneNumbers(helpline)[0]
  const tpa = text(record.details?.tpa)
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{title}</span>
      <p className="text-sm font-semibold text-zinc-100">{record.institutionOrIssuer || record.title}</p>
      <p className="font-mono text-[11px] text-zinc-400">
        {record.accountOrPolicyNumber ? `Policy ${record.accountOrPolicyNumber}` : 'No policy number'}
        {sum > 0 && ` · ${sumLabel} ${masked ? MASK : formatIndianCompact(sum)}`}
      </p>
      {tpa && <p className="font-mono text-[11px] text-zinc-400">TPA: {tpa}</p>}
      {tel ? (
        <a href={toTelHref(tel)} className="mt-1 flex min-h-11 w-fit items-center gap-2 rounded-lg bg-emerald-500 px-3 text-sm font-bold text-zinc-950 touch-manipulation">
          <Phone className="h-4 w-4" aria-hidden="true" /> {helpline}
        </a>
      ) : (
        helpline && <p className="font-mono text-xs text-zinc-300">{helpline}</p>
      )}
    </div>
  )
}

/** Compact emergency summary for the Trusted View: floater health policy + TPA helpline, term life + helpline, emergency contacts. */
export function TrustedSummaryCard() {
  const records = useHouseholdRecords()
  const contacts = useLiveQuery(() => db.contacts.toArray(), [])
  if (!records) return null
  const { floater, term } = pickPolicies(records)
  const shown = (contacts ?? []).filter((c) => c.phone.trim()).slice(0, 3)

  return (
    <section aria-label="Emergency quick summary" className="flex flex-col gap-3 rounded-lg border border-emerald-500/30 bg-zinc-950 p-3">
      <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-emerald-400">[ Emergency Quick-Summary ]</h2>
      <PolicyLine title="Family Floater Health Insurance" record={floater} sumKey="sum_insured" sumLabel="Cover" />
      <PolicyLine title="Term Life" record={term} sumKey="sum_assured" sumLabel="Cover" />
      <div>
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">Emergency Contacts</span>
        {shown.length === 0 ? (
          <p className="font-mono text-[11px] text-zinc-500">[ NONE SAVED ]</p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-2">
            {shown.map((c) => (
              <a key={c.id} href={toTelHref(c.phone)} className="flex min-h-11 items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 touch-manipulation">
                <Phone className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" /> {c.name} <span className="font-mono text-xs text-zinc-400">{c.phone}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
