import React, { useState } from 'react';
import type { VaultDocument } from '../../db';
import { StatusBadge } from '../ui/StatusBadge';
import { CategoryFilterGrid } from '../ui/CategoryFilterGrid';
import { EXPIRY_TO_STATUS_TYPE, getExpiryStatus } from '../documents/expiryStatus';
import { matchesFilter, type VaultFilterId } from '../../utils/vaultFilters';

interface ContextLensesProps {
  documents: VaultDocument[];
  onSelectDocument: (doc: VaultDocument) => void;
}

/**
 * Zone 3: the dashboard's category lenses — the same fixed 2-tier grid the
 * Vault list uses, so there is one definition of what each category holds.
 * (Expiring-soon items live in the Schedule tab's Radar.)
 */
export const ContextLenses: React.FC<ContextLensesProps> = ({ documents, onSelectDocument }) => {
  const [activeFilter, setActiveFilter] = useState<VaultFilterId | null>(null);
  const filtered = documents.filter((doc) => matchesFilter(doc, activeFilter));

  return (
    <div className="flex flex-col gap-2.5">
      <CategoryFilterGrid
        active={activeFilter}
        onChange={setActiveFilter}
        count={filtered.length}
      />

      {filtered.length === 0 ? (
        <div className="clip-chamfer bg-vault-card border border-vault py-8 text-center">
          <p className="text-xs text-gray-500">No records in this category yet.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((doc) => (
            <li key={doc.id}>
              <button
                type="button"
                onClick={() => onSelectDocument(doc)}
                className="clip-chamfer-sm w-full bg-vault-card border border-vault p-3 flex items-center justify-between gap-3 text-left hover:border-accent-cyan/50 transition"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-100 truncate">{doc.vehicleName ?? doc.title}</p>
                  {doc.documentNumber && (
                    <p className="text-[11px] font-mono text-gray-500 truncate">{doc.documentNumber}</p>
                  )}
                </div>
                <StatusBadge status={EXPIRY_TO_STATUS_TYPE[getExpiryStatus(doc.expiryDate)]} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
