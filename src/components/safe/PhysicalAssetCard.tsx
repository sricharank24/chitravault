import React from 'react';
import { KeyRound, MapPin, UserRound } from 'lucide-react';
import type { VaultDocument } from '../../db';

interface PhysicalAssetCardProps {
  doc: VaultDocument;
}

/**
 * Stamped-ledger card for the Physical Safe & Key Registry — intentionally
 * plain compared to the other dossiers: no expiry, no document number, just
 * where the thing is and who else can reach it.
 */
export const PhysicalAssetCard: React.FC<PhysicalAssetCardProps> = ({ doc }) => {
  return (
    <div className="clip-chamfer bg-vault-card border border-vault p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-vault-base border border-accent-amber/40 text-accent-amber shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <p className="text-sm font-bold text-gray-100 truncate">{doc.title}</p>
        </div>
      </div>

      {doc.physicalLocation && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-vault-base border border-vault">
          <MapPin className="w-4 h-4 text-accent-amber shrink-0 mt-0.5" />
          <p className="text-sm text-gray-200">{doc.physicalLocation}</p>
        </div>
      )}

      {doc.backupCustodian && (
        <div className="flex items-center gap-2 text-sm text-gray-300">
          <UserRound className="w-4 h-4 text-gray-500 shrink-0" />
          <span>
            Backup custodian: <span className="font-medium text-gray-100">{doc.backupCustodian}</span>
          </span>
        </div>
      )}

      {doc.notes && (
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Access Notes</span>
          <p className="mt-1 text-sm text-gray-300 whitespace-pre-wrap">{doc.notes}</p>
        </div>
      )}
    </div>
  );
};
