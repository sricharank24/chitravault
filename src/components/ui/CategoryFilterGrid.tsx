import React from 'react';
import { VAULT_FILTERS, type VaultFilterId } from '../../utils/vaultFilters';
import { SECTORS } from '../../utils/sectors';

interface CategoryFilterGridProps {
  active: VaultFilterId | null;
  onChange: (next: VaultFilterId | null) => void;
  /** Number of records matching the active sector (the whole vault when none is active). */
  count: number;
}

const TAB_BASE = 'w-full min-w-0 py-2.5 px-1 text-center font-mono text-[11px] font-bold tracking-wider rounded border transition-colors touch-manipulation';
const TAB_INACTIVE = 'bg-zinc-900/90 border-zinc-800 text-zinc-400 hover:border-zinc-600';

/**
 * The Tactical Sector Hubs: a fixed 2-tier grid (3 + 2), each sector with its
 * own phosphor colour when selected, plus a one-line telemetry strip.
 * Deliberately no flex / overflow containers — each row is a `w-full` grid.
 * Tapping the active sector clears the filter.
 */
export const CategoryFilterGrid: React.FC<CategoryFilterGridProps> = ({ active, onChange, count }) => (
  <div className="w-full space-y-1.5" role="tablist" aria-label="Filter records by sector">
    {[
      { cols: 'grid-cols-3', filters: VAULT_FILTERS.slice(0, 3) },
      { cols: 'grid-cols-2', filters: VAULT_FILTERS.slice(3) },
    ].map((row) => (
      <div key={row.cols} className={`grid ${row.cols} gap-1.5 w-full`}>
        {row.filters.map((filter) => {
          const sector = SECTORS[filter.id];
          return (
            <button
              key={filter.id}
              type="button"
              role="tab"
              aria-selected={active === filter.id}
              onClick={() => onChange(active === filter.id ? null : filter.id)}
              className={`${TAB_BASE} ${active === filter.id ? sector.active : TAB_INACTIVE}`}
            >
              <span aria-hidden="true">{sector.icon}</span> {sector.label}
            </button>
          );
        })}
      </div>
    ))}

    <div
      className="text-[10px] font-mono tracking-wide py-1 px-2 bg-black/60 border border-zinc-800/80 rounded flex justify-between items-center gap-2"
      aria-live="polite"
    >
      {active === null ? (
        <>
          <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> ALL SECTORS ARMED
          </span>
          <span className="shrink-0 text-zinc-400">[{count} ASSETS ONLINE]</span>
        </>
      ) : (
        <>
          <span className={`min-w-0 truncate font-bold ${SECTORS[active].text}`}>{SECTORS[active].telemetry}</span>
          <span className="shrink-0 text-zinc-400">[{count}]</span>
        </>
      )}
    </div>
  </div>
);
