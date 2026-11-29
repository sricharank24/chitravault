import React from 'react';
import { Bike, Building2, Car, Plus } from 'lucide-react';
import type { HouseholdAsset } from '../../types/household';
import type { ReadinessReport } from '../../utils/readinessEngine';
import { isBike, scoreTone } from './householdConfig';

interface AssetStripProps {
  assets: HouseholdAsset[];
  reports: Map<string, ReadinessReport>;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** Omitted in read-only lenses. */
  onAdd?: () => void;
  /** Readiness badges; off in the Trusted lens. */
  showScore?: boolean;
}

function AssetIcon({ asset, className }: { asset: HouseholdAsset; className?: string }) {
  if (asset.type === 'property') return <Building2 className={className} />;
  return isBike(asset.name) ? <Bike className={className} /> : <Car className={className} />;
}

/** Horizontal row of vehicles and properties with live readiness badges, ending in an [+ Asset] button. */
export const AssetStrip: React.FC<AssetStripProps> = ({ assets, reports, selectedId, onSelect, onAdd, showScore = true }) => (
  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Household assets">
    {assets.map((asset) => {
      const score = reports.get(asset.id)?.score ?? 0;
      const tone = scoreTone(score);
      const selected = asset.id === selectedId;
      return (
        <button
          key={asset.id}
          type="button"
          role="tab"
          aria-selected={selected}
          onClick={() => onSelect(asset.id)}
          className={`flex min-h-12 shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors touch-manipulation ${
            selected ? 'border-amber-500 bg-amber-950/30 shadow-[0_0_12px_rgba(245,158,11,0.2)]' : 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-600'
          }`}
        >
          <AssetIcon asset={asset} className={`h-4 w-4 shrink-0 ${selected ? 'text-amber-400' : 'text-zinc-400'}`} />
          <span className="min-w-0">
            <span className="block whitespace-nowrap text-xs font-semibold text-zinc-100">{asset.name}</span>
            <span className="block whitespace-nowrap font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              {asset.identifier || (asset.type === 'vehicle' ? 'Vehicle' : 'Property')}
            </span>
          </span>
          {showScore && <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${tone.badge}`}>{score}%</span>}
        </button>
      );
    })}
    {onAdd && (
      <button
        type="button"
        onClick={onAdd}
        className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-zinc-700 px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wide text-zinc-400 hover:border-amber-500 hover:text-amber-400 touch-manipulation"
      >
        <Plus className="h-3.5 w-3.5" /> Asset
      </button>
    )}
  </div>
);
