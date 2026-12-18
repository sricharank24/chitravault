import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useBackLayer } from '../../utils/backNavigation'
import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords } from '../../utils/personaLens'
import { CATEGORY_LABELS, SUBTYPES } from './householdConfig'
import { requestFocus } from '../../utils/householdFocus'

interface Hit {
  key: string
  title: string
  line: string
  location: string
  ownerId: string
  recordId?: string
}

const subTypeLabel = (category: keyof typeof SUBTYPES, subType: string) => SUBTYPES[category]?.find((s) => s.value === subType)?.label ?? subType.replace(/_/g, ' ')

/** Real-time search over everything the active role may see, across FAMILY and ASSETS. */
export function VaultSearchSheet({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const records = useHouseholdRecords()
  const members = useHouseholdMembers()
  const assets = useHouseholdAssets()
  const [query, setQuery] = useState('')

  const index = useMemo(() => {
    const where = new Map<string, string>()
    for (const m of members ?? []) where.set(m.id, m.name)
    for (const a of assets ?? []) where.set(a.id, a.name)
    const entries: (Hit & { haystack: string })[] = []
    for (const r of records ?? []) {
      const location = where.get(r.ownerId) ?? 'Unassigned'
      const sub = subTypeLabel(r.category, r.subType)
      const detailText = Object.values(r.details ?? {}).filter((v): v is string => typeof v === 'string').join(' ')
      entries.push({
        key: `r:${r.id}`,
        title: r.title,
        line: [sub, r.institutionOrIssuer].filter(Boolean).join(' · '),
        location,
        ownerId: r.ownerId,
        recordId: r.id,
        haystack: [r.title, CATEGORY_LABELS[r.category], sub, r.notes, r.accountOrPolicyNumber, r.institutionOrIssuer, r.expiryDate, detailText, location].filter(Boolean).join(' ').toLowerCase(),
      })
    }
    for (const m of members ?? []) {
      entries.push({ key: `m:${m.id}`, title: m.name, line: 'Family member', location: m.name, ownerId: m.id, haystack: [m.name, m.role, m.bloodGroup, m.allergies].filter(Boolean).join(' ').toLowerCase() })
    }
    for (const a of assets ?? []) {
      entries.push({ key: `a:${a.id}`, title: a.name, line: a.type === 'property' ? 'Property' : 'Vehicle', location: a.name, ownerId: a.id, haystack: [a.name, a.identifier, a.type].filter(Boolean).join(' ').toLowerCase() })
    }
    return entries
  }, [records, members, assets])

  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = tokens.length === 0 ? [] : index.filter((e) => tokens.every((t) => e.haystack.includes(t))).slice(0, 60)

  const open = (hit: Hit) => {
    onClose()
    // After the sheet's back-stack entry unwinds, so the record sheet that opens next does not collide with it.
    setTimeout(() => requestFocus({ ownerId: hit.ownerId, recordId: hit.recordId }), 150)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Search vault" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="mt-0 flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-b-2xl border border-white/10 border-t-0 bg-gradient-to-b from-[color:var(--bg-surface-hover)] to-[color:var(--bg-canvas)] sm:mt-6 sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[color:var(--accent-gold)]" aria-hidden="true" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search IDs, policies, loans, serial no…"
            aria-label="Search vault"
            className="h-10 min-w-0 flex-1 border-0 bg-transparent px-1 text-base text-white placeholder-slate-500 focus:outline-none"
          />
          <button type="button" onClick={onClose} aria-label="Close search" className="shrink-0 rounded-lg p-2.5 text-slate-400 hover:text-white touch-manipulation">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {tokens.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Type to search everything you can see in this vault.</p>}
          {tokens.length > 0 && hits.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No matches.</p>}
          <ul className="flex flex-col gap-2">
            {hits.map((hit) => (
              <li key={hit.key}>
                <button type="button" onClick={() => open(hit)} className="flex w-full items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-[color:var(--bg-surface)] px-3 py-2.5 text-left active:border-[color:var(--accent-gold)]/60 active:bg-[color:var(--bg-surface-hover)] touch-manipulation">
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold text-white">{hit.title}</span>
                    {hit.line && <span className="block break-words text-xs text-slate-400">{hit.line}</span>}
                  </span>
                  <span className="max-w-[40%] shrink-0 break-words rounded-full border border-[color:var(--accent-gold)]/40 bg-[color:var(--accent-gold)]/10 px-2 py-0.5 text-[10px] font-bold text-[color:var(--accent-gold)]">{hit.location}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
