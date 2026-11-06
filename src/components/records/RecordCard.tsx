import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Copy, Phone } from 'lucide-react'
import { db, type VaultDocument } from '../../db'
import { ExpiryBadge } from '../documents/ExpiryBadge'
import { DocumentFormModal } from '../documents/DocumentFormModal'
import { RecordFormModal } from './RecordFormModal'
import { readFieldValue, RECORD_SCHEMAS, type RecordKind } from '../../utils/recordSchemas'
import { NEUTRAL_SECTOR, SECTORS } from '../../utils/sectors'
import { sectorForDoc } from '../../utils/vaultFilters'

interface RecordCardProps {
  doc: VaultDocument & { recordType: RecordKind }
  /** Opens a related record (a vehicle's linked policy, or a policy's vehicle). */
  onOpenDocument?: (id: number) => void
}

function Readout({ label, value, copyable }: { label: string; value: string; copyable?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="min-w-0">
      <span className="block font-mono text-[9px] font-bold uppercase tracking-widest text-zinc-500">{label}</span>
      <div className="mt-0.5 flex items-center justify-between gap-1 rounded-sm border border-zinc-800 bg-black/50 px-2 py-1">
        <span className="min-w-0 break-words font-mono text-sm text-zinc-200">{value}</span>
        {copyable && (
          <button
            type="button"
            onClick={copy}
            aria-label={`Copy ${label}`}
            className="shrink-0 rounded p-1.5 text-zinc-500 hover:text-zinc-200 active:bg-zinc-800 touch-manipulation"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  )
}

const normalize = (name: string | undefined) => (name ?? '').trim().toLowerCase()

/** Identity papers (passport, DL, ID cards) whose holder is the given household member, matched by name. */
function useLinkedCredentials(member: VaultDocument | null): VaultDocument[] {
  return (
    useLiveQuery(async () => {
      if (!member) return []
      const name = normalize(member.title)
      const docs = await db.documents.toArray()
      return docs.filter(
        (doc) =>
          doc.id !== member.id &&
          doc.recordType !== 'household_member' &&
          (doc.category === 'Identity' || doc.recordType === 'driving_licence') &&
          (normalize(doc.holderName) === name || normalize(doc.details?.holderName) === name),
      )
    }, [member?.id, member?.title]) ?? []
  )
}

/** Detail card for every schema-driven record type, styled as a tactical cockpit panel in its sector's colour. */
export function RecordCard({ doc, onOpenDocument }: RecordCardProps) {
  const schema = RECORD_SCHEMAS[doc.recordType]
  const sectorId = sectorForDoc(doc)
  const accent = sectorId ? SECTORS[sectorId] : NEUTRAL_SECTOR
  const linkedId =
    doc.recordType === 'vehicle_rc'
      ? doc.linkedInsuranceId
      : doc.recordType === 'motor_insurance'
        ? Number(doc.details?.linkedVehicleId) || undefined
        : undefined
  const linked = useLiveQuery(async () => (linkedId !== undefined ? ((await db.documents.get(linkedId)) ?? null) : null), [linkedId], null)

  const isMember = doc.recordType === 'household_member'
  const credentials = useLinkedCredentials(isMember ? doc : null)
  const [linking, setLinking] = useState<'id' | 'dl' | null>(null)

  const rows = schema.fields
    .filter((f) => f.type !== 'vehicle')
    .map((field) => ({ field, value: readFieldValue(doc, field) }))
    .filter(({ field, value }) => value && field.column !== 'title' && field.column !== 'vehicleName')
  const phones = rows.filter(({ field }) => field.type === 'tel')

  return (
    <div className="relative overflow-hidden rounded-lg border border-zinc-800/80 bg-zinc-950 p-3 pl-4 flex flex-col gap-3">
      <div className={`absolute inset-y-0 left-0 w-1 ${accent.strip}`} />
      <div className={`absolute right-0 top-0 h-4 w-4 ${accent.strip} [clip-path:polygon(0_0,100%_0,100%_100%)]`} />

      <div className="flex items-start justify-between gap-3 pr-3">
        <div className="min-w-0">
          <p className={`font-mono text-[10px] font-bold uppercase tracking-widest ${accent.text}`}>
            {sectorId ? `${SECTORS[sectorId].label} //` : ''} {schema.label}
          </p>
          <p className="truncate text-base font-bold text-zinc-100">{doc.vehicleName ?? doc.title}</p>
          {doc.documentNumber && <p className="truncate font-mono text-xs text-zinc-300">{doc.documentNumber}</p>}
        </div>
        {doc.expiryDate && <ExpiryBadge expiryDate={doc.expiryDate} />}
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-zinc-800/80 pt-3">
        {rows.map(({ field, value }) => (
          <Readout
            key={field.key}
            label={field.label}
            value={field.type === 'checkbox' ? 'YES' : value}
            copyable={field.type !== 'date' && field.type !== 'checkbox'}
          />
        ))}
        {doc.engineNumber && <Readout label="Engine No." value={doc.engineNumber} copyable />}
      </div>

      {isMember && (
        <div className="flex flex-col gap-2 rounded-md border border-zinc-800 bg-black/40 p-2.5">
          <p className={`font-mono text-[10px] font-bold uppercase tracking-widest ${accent.text}`}>
            Linked Credentials &amp; Passes
          </p>
          {credentials.length === 0 ? (
            <p className="font-mono text-[11px] text-zinc-500">[ NO CREDENTIALS LINKED ]</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {credentials.map((credential) => (
                <li
                  key={credential.id}
                  className="flex items-center justify-between gap-2 rounded-sm border border-zinc-800 bg-black/50 px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDocument?.(credential.id)}
                    className="min-w-0 text-left touch-manipulation"
                  >
                    <span className="block truncate font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                      {credential.recordType === 'driving_licence' ? 'Driving Licence' : credential.title}
                    </span>
                    <span className="block truncate font-mono text-xs text-zinc-400">{credential.documentNumber || '—'}</span>
                  </button>
                  <span className="shrink-0 font-mono text-[11px] text-zinc-300">
                    {credential.expiryDate ? `EXP ${credential.expiryDate}` : 'NO EXPIRY'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['id', '[ + Link Passport / ID ]'],
                ['dl', '[ + Link Licence ]'],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => setLinking(kind)}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-emerald-500 bg-emerald-950/30 px-2 py-2 font-mono text-[11px] font-bold uppercase tracking-wide text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.25)] transition active:translate-y-px active:bg-emerald-900/40 touch-manipulation"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {linking === 'id' && (
        <DocumentFormModal
          initialValues={{ category: 'Identity', holderName: doc.title }}
          onSaved={() => setLinking(null)}
          onClose={() => setLinking(null)}
        />
      )}
      {linking === 'dl' && (
        <RecordFormModal
          kind="driving_licence"
          initialValues={{ holderName: doc.title }}
          onSaved={() => setLinking(null)}
          onClose={() => setLinking(null)}
        />
      )}

      {phones.map(({ field, value }) => (
        <button
          key={field.key}
          type="button"
          onClick={() => {
            window.location.href = `tel:${value}`
          }}
          className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-emerald-400 bg-emerald-500/10 px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald-300 shadow-[0_0_14px_rgba(52,211,153,0.35)] transition active:translate-y-px active:bg-emerald-500/25 touch-manipulation"
        >
          <Phone className="h-4 w-4 shrink-0" />
          <span className="truncate">
            {field.label} ▸ {value}
          </span>
        </button>
      ))}

      {linked && (
        <button
          type="button"
          onClick={() => onOpenDocument?.(linked.id)}
          className="min-h-11 rounded-md border border-zinc-700 bg-black/40 px-3 py-2 font-mono text-xs font-bold uppercase tracking-wider text-zinc-300 hover:border-zinc-500 active:bg-zinc-900 touch-manipulation"
        >
          {doc.recordType === 'vehicle_rc' ? 'Insurance' : 'Vehicle'} ▸ {linked.vehicleName ?? linked.title}
        </button>
      )}
    </div>
  )
}
