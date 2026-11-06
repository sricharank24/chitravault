import React from 'react';
import { Landmark, Phone, UserRound } from 'lucide-react';
import { ActionButton } from '../ui/ActionButton';
import { DataField } from '../ui/DataField';
import type { VaultDocument } from '../../db';

interface ContinuityDossierCardProps {
  doc: VaultDocument;
}

/**
 * Financial Continuity & Life Cover dossier card. Deliberately leads with
 * "who gets this and how do they claim it" rather than generic document
 * metadata — that's the only thing that matters to a survivor under stress.
 */
export const ContinuityDossierCard: React.FC<ContinuityDossierCardProps> = ({ doc }) => {
  const hasNominee = Boolean(doc.nomineeName?.trim());

  return (
    <div className="clip-chamfer bg-vault-card border border-vault p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-vault-base border border-accent-cyan/40 text-accent-cyan-bright shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-100 truncate">{doc.title}</p>
            <p className="text-xs text-gray-500">{doc.category}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <DataField label="Account / Policy No." value={doc.documentNumber} isMono allowCopy />
        <DataField label="Sum Assured / Facility" value={doc.sumAssuredOrFacility} />
      </div>

      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${
          hasNominee ? 'bg-accent-mint/10 border-accent-mint/40' : 'bg-vault-base border-vault'
        }`}
      >
        <UserRound className={`w-4 h-4 shrink-0 ${hasNominee ? 'text-accent-mint' : 'text-gray-500'}`} />
        {hasNominee ? (
          <p className="text-sm font-semibold text-accent-mint truncate">
            Nominee: {doc.nomineeName}
            {doc.nomineeRelationship && <span className="font-normal"> ({doc.nomineeRelationship})</span>}
          </p>
        ) : (
          <p className="text-xs text-gray-500">No nominee on file yet.</p>
        )}
      </div>

      {doc.claimsHelpline && (
        <ActionButton
          type="button"
          variant="secondary"
          size="sm"
          icon={<Phone className="w-3.5 h-3.5" />}
          onClick={() => {
            window.location.href = `tel:${doc.claimsHelpline}`;
          }}
        >
          Call Claims Helpline
        </ActionButton>
      )}
    </div>
  );
};
