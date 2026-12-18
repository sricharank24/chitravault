import React from 'react'
import { Baby, Bike, Building2, Car, Heart, Plus, User, UserRound } from 'lucide-react'
import type { HouseholdAsset, HouseholdMember, MemberRole } from '../../types/household'
import type { ReadinessReport } from '../../utils/readinessEngine'
import { isBike } from './householdConfig'

export type HouseholdTab = 'family' | 'assets'

const ROLE_ICONS: Record<MemberRole, React.ComponentType<{ className?: string }>> = { self: User, spouse: Heart, child: Baby, parent: UserRound }

/** Red when there is an urgent (critical) gap, green at 100%, champagne otherwise. */
function badgeClass(report: ReadinessReport | undefined): string {
  if (!report) return 'border-white/10 text-slate-500'
  if (report.criticalGapsCount > 0) return 'border-rose-500/50 bg-rose-500/10 text-rose-400'
  if (report.score >= 100) return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
  return 'border-[color:var(--accent-gold)]/50 bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]'
}

interface SwitcherProps {
  tab: HouseholdTab
  familyCount: number
  assetCount: number
  onChange: (tab: HouseholdTab) => void
}

/** FAMILY (N) | ASSETS (N) segmented toggle. */
export function FamilyAssetsSwitcher({ tab, familyCount, assetCount, onChange }: SwitcherProps) {
  const item = (id: HouseholdTab, label: string, count: number) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => onChange(id)}
      className={`min-h-11 rounded-xl border text-xs font-bold uppercase tracking-[0.12em] tabular-nums transition-colors touch-manipulation ${
        tab === id ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]' : 'border-white/[0.08] bg-[color:var(--bg-surface)] text-slate-400'
      }`}
    >
      {label} ({count})
    </button>
  )
  return (
    <div role="tablist" aria-label="Family or assets" className="grid grid-cols-2 gap-2">
      {item('family', 'Family', familyCount)}
      {item('assets', 'Assets', assetCount)}
    </div>
  )
}

interface RailProps {
  tab: HouseholdTab
  members: HouseholdMember[]
  assets: HouseholdAsset[]
  reports: Map<string, ReadinessReport>
  selectedId: string | undefined
  showScore: boolean
  onSelect: (id: string) => void
  onAdd?: () => void
}

/** One horizontal rail of ~76px squircle medallions for the active tab only, ending in a dashed add tile. */
export function EntityRail({ tab, members, assets, reports, selectedId, showScore, onSelect, onAdd }: RailProps) {
  const tile = (id: string, name: string, Icon: React.ComponentType<{ className?: string }>, sub?: string) => {
    const selected = id === selectedId
    const report = reports.get(id)
    return (
      <button
        key={id}
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={() => onSelect(id)}
        className={`flex min-h-[104px] w-[76px] shrink-0 flex-col items-center gap-1 rounded-2xl border bg-[color:var(--bg-surface)] px-1.5 py-2.5 text-center transition-colors touch-manipulation ${
          selected ? 'border-[color:var(--accent-gold)] shadow-[0_0_14px_rgba(212,175,55,0.22)]' : 'border-white/[0.08]'
        }`}
      >
        <Icon className={`h-5 w-5 shrink-0 ${selected ? 'text-[color:var(--accent-gold)]' : 'text-slate-400'}`} />
        <span className="w-full break-words text-[11px] font-semibold leading-tight text-slate-100">{name}</span>
        {sub && <span className="micro-label !text-[9px] text-slate-500">{sub}</span>}
        {showScore && <span className={`mt-auto rounded-full border px-1.5 py-px font-mono text-[10px] font-bold tabular-nums ${badgeClass(report)}`}>{report?.score ?? 0}%</span>}
      </button>
    )
  }
  const addTile = (label: string) =>
    onAdd && (
      <button
        key="add"
        type="button"
        onClick={onAdd}
        className="flex min-h-[104px] w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[color:var(--accent-gold)]/40 text-[color:var(--accent-gold)] touch-manipulation active:bg-[color:var(--accent-gold)]/10"
      >
        <Plus className="h-5 w-5" />
        <span className="micro-label !text-[10px]">+ {label}</span>
      </button>
    )

  return (
    <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1" role="tablist" aria-label={tab === 'family' ? 'Family members' : 'Assets'}>
      {tab === 'family'
        ? [...members.map((m) => tile(m.id, m.name, ROLE_ICONS[m.role])), addTile('Member')]
        : [
            ...assets.map((a) =>
              tile(a.id, a.name, a.type === 'property' ? Building2 : isBike(a.name) ? Bike : Car, a.type === 'property' && a.tenure === 'rented' ? 'Rented' : undefined),
            ),
            addTile('Asset'),
          ]}
    </div>
  )
}
