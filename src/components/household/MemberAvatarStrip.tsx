import React from 'react';
import { Baby, Heart, Plus, User, UserRound } from 'lucide-react';
import type { HouseholdMember, MemberRole } from '../../types/household';
import type { ReadinessReport } from '../../utils/readinessEngine';
import { ROLE_LABELS, scoreTone } from './householdConfig';

const ROLE_ICONS: Record<MemberRole, React.ComponentType<{ className?: string }>> = {
  self: User,
  spouse: Heart,
  child: Baby,
  parent: UserRound,
};

interface MemberAvatarStripProps {
  members: HouseholdMember[];
  reports: Map<string, ReadinessReport>;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** Omitted in read-only lenses. */
  onAdd?: () => void;
  /** Readiness badges; off in the Trusted lens. */
  showScore?: boolean;
}

/** Horizontal row of member pills with live readiness badges, ending in a [+ Member] button. */
export const MemberAvatarStrip: React.FC<MemberAvatarStripProps> = ({ members, reports, selectedId, onSelect, onAdd, showScore = true }) => (
  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Household members">
    {members.map((member) => {
      const Icon = ROLE_ICONS[member.role];
      const score = reports.get(member.id)?.score ?? 0;
      const tone = scoreTone(score);
      const selected = member.id === selectedId;
      return (
        <button
          key={member.id}
          type="button"
          role="tab"
          aria-selected={selected}
          onClick={() => onSelect(member.id)}
          className={`flex min-h-12 shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors touch-manipulation ${
            selected ? 'border-cyan-500 bg-cyan-950/30 shadow-[0_0_12px_rgba(6,182,212,0.2)]' : 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-600'
          }`}
        >
          <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-cyan-400' : 'text-zinc-400'}`} />
          <span className="min-w-0">
            <span className="block whitespace-nowrap text-xs font-semibold text-zinc-100">{member.name}</span>
            <span className="block font-mono text-[9px] uppercase tracking-wider text-zinc-500">{ROLE_LABELS[member.role]}</span>
          </span>
          {showScore && <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${tone.badge}`}>{score}%</span>}
        </button>
      );
    })}
    {onAdd && (
      <button
        type="button"
        onClick={onAdd}
        className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-zinc-700 px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wide text-zinc-400 hover:border-cyan-500 hover:text-cyan-400 touch-manipulation"
      >
        <Plus className="h-3.5 w-3.5" /> Member
      </button>
    )}
  </div>
);
