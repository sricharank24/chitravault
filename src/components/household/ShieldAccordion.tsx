import React, { useState } from 'react';
import { ChevronDown, Plus, TriangleAlert } from 'lucide-react';
import type { HouseholdRecord } from '../../types/household';
import type { AuditGap } from '../../utils/readinessEngine';
import { ExpiryBadge } from '../documents/ExpiryBadge';
import { isSharedFloater } from '../../utils/floater';
import { useLensAccess } from '../../utils/personaLens';
import { SUBTYPES } from './householdConfig';

interface ShieldAccordionProps {
  title: string;
  records: HouseholdRecord[];
  /** Audit gaps that belong to this section; they mark it and open it by default. */
  gaps: AuditGap[];
  /** Extra read-only line(s) shown above the records (e.g. blood group). */
  summary?: React.ReactNode;
  hint?: string;
  /** The member whose page this is, so shared floater policies can be marked. */
  viewerId?: string;
  onAdd?: () => void;
  onOpenRecord: (record: HouseholdRecord) => void;
}

const NOMINEE_STYLE: Record<string, string> = {
  registered: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-400',
  missing: 'border-rose-500/40 bg-rose-950/40 text-rose-400',
  na: 'border-zinc-700 bg-zinc-900 text-zinc-500',
};

const subTypeLabel = (record: HouseholdRecord) =>
  SUBTYPES[record.category]?.find((s) => s.value === record.subType)?.label ?? record.subType.replace(/_/g, ' ');

/** One collapsible shield section: its records, a "+ Add" button, and a marker when the audit found gaps in it. */
export const ShieldAccordion: React.FC<ShieldAccordionProps> = ({ title, records, gaps, summary, hint, viewerId, onAdd, onOpenRecord }) => {
  const worst = gaps.some((g) => g.severity === 'critical') ? 'critical' : gaps.length > 0 ? 'warning' : null;
  // A read-only (Trusted) viewer gets no gap prompts: sections with records open by default, empty ones are omitted.
  const { canWrite } = useLensAccess();
  const [open, setOpen] = useState(gaps.length > 0 || (!canWrite && records.length > 0));

  if (!canWrite && records.length === 0 && !summary) return null;

  return (
    <section className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left touch-manipulation"
      >
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? '' : '-rotate-90'}`} />
        <span className="min-w-0 flex-1 break-words font-mono text-xs font-bold uppercase tracking-wider text-zinc-200">{title}</span>
        {worst && (
          <span
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
              worst === 'critical' ? 'border-rose-500/40 bg-rose-950/40 text-rose-400' : 'border-amber-500/40 bg-amber-950/40 text-amber-400'
            }`}
          >
            <TriangleAlert className="h-3 w-3" aria-hidden="true" />
            {gaps.length}
          </span>
        )}
        <span className="shrink-0 font-mono text-[10px] text-zinc-500">{records.length}</span>
      </button>

      {open && (
        <div className="flex flex-col gap-2 border-t border-zinc-800 p-3">
          {summary}
          {hint && <p className="font-mono text-[10px] text-amber-400">{hint}</p>}

          {records.length === 0 && !summary && <p className="font-mono text-[11px] text-zinc-500">[ NOTHING FILED HERE YET ]</p>}

          {records.map((record) => (
            <button
              key={record.id}
              type="button"
              onClick={() => onOpenRecord(record)}
              className="flex w-full flex-col gap-1 rounded border border-zinc-800 bg-black/40 p-2.5 text-left transition-colors hover:border-zinc-600 active:bg-zinc-900 touch-manipulation"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold text-zinc-100">{record.title}</span>
                  <span className="block break-words font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    {subTypeLabel(record)}
                    {record.institutionOrIssuer ? ` · ${record.institutionOrIssuer}` : ''}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {isSharedFloater(record, viewerId) && (
                    <span className="rounded-full border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                      Floater
                    </span>
                  )}
                  {record.expiryDate && <ExpiryBadge expiryDate={record.expiryDate} />}
                  {record.subType === 'appliance_invoice' && typeof record.details?.warranty_expiry === 'string' && record.details.warranty_expiry && (
                    // Informational only: a lapsed warranty is a muted pill, never an overdue alert.
                    <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide tabular-nums ${record.details.warranty_expiry < new Date().toISOString().slice(0, 10) ? 'border-white/10 bg-white/5 text-slate-500' : 'border-[color:var(--accent-gold)]/40 bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]'}`}>
                      {record.details.warranty_expiry < new Date().toISOString().slice(0, 10) ? 'Warranty Expired' : `Warranty ${record.details.warranty_expiry}`}
                    </span>
                  )}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {record.accountOrPolicyNumber && (
                  <span className="break-all font-mono text-xs text-zinc-300">{record.accountOrPolicyNumber}</span>
                )}
                {record.expiryDate && <span className="font-mono text-[10px] text-zinc-500">EXP {record.expiryDate}</span>}
                {record.nomineeStatus && (canWrite || record.nomineeStatus !== 'missing') && (
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${NOMINEE_STYLE[record.nomineeStatus]}`}>
                    Nominee: {record.nomineeStatus}
                    {record.nomineeStatus === 'registered' && record.nomineeName ? ` · ${record.nomineeName}` : ''}
                  </span>
                )}
              </span>
            </button>
          ))}

          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded border border-dashed border-zinc-700 font-mono text-[11px] font-bold uppercase tracking-wide text-zinc-400 hover:border-[color:var(--accent-gold)] hover:text-[color:var(--accent-gold)] touch-manipulation"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          )}
        </div>
      )}
    </section>
  );
};
