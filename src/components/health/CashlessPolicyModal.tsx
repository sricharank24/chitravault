import React, { useState } from 'react';
import { Phone, Plus, X } from 'lucide-react';
import type { VaultDocument } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { DataField } from '../ui/DataField';
import { AttachmentGallery } from '../attachments/AttachmentGallery';
import { getAttachments } from '../../utils/attachments';
import { useBackLayer } from '../../utils/backNavigation';

interface CashlessPolicyModalProps {
  policies: VaultDocument[];
  /** Id of the policy to show first. */
  initialId?: number;
  onAddPolicy: () => void;
  onClose: () => void;
}

function dial(phone?: string) {
  if (phone) window.location.href = `tel:${phone}`;
}

/** Detail sheet for a cashless health policy, with a switcher when the household has several. */
export const CashlessPolicyModal: React.FC<CashlessPolicyModalProps> = ({ policies, initialId, onAddPolicy, onClose }) => {
  useBackLayer(true, onClose);
  const [selectedId, setSelectedId] = useState(initialId ?? policies[0]?.id);
  const policy = policies.find((p) => p.id === selectedId) ?? policies[0];
  // Records saved before the fast-save forms kept the helpline in `supportContact`.
  const cashless = policy?.emergencyPhone || policy?.supportContact;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Cashless health policy"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-full overflow-y-auto bg-vault-card border border-vault shadow-2xl p-5 clip-chamfer flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs uppercase tracking-widest text-accent-cyan">Cashless Health</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2.5 rounded-lg text-gray-400 hover:text-gray-100 active:bg-zinc-800 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {policies.length > 1 && (
          <div className="flex overflow-x-auto no-scrollbar whitespace-nowrap gap-1.5" role="tablist" aria-label="Policies">
            {policies.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={p.id === policy?.id}
                onClick={() => setSelectedId(p.id)}
                className={`shrink-0 text-xs font-mono font-medium tracking-wide uppercase px-2.5 py-1.5 rounded-md border transition-colors ${
                  p.id === policy?.id
                    ? 'bg-accent-cyan/15 border-accent-cyan text-accent-cyan'
                    : 'bg-[color:var(--bg-surface)] border-vault text-gray-400'
                }`}
              >
                {p.title}
              </button>
            ))}
          </div>
        )}

        {policy && (
          <>
            <p className="text-base font-bold text-gray-100">{policy.title}</p>
            <div className="grid grid-cols-2 gap-3">
              <DataField label="Policy Number" value={policy.documentNumber} isMono allowCopy />
              <DataField label="Policyholder" value={policy.holderName} />
              <DataField label="Sum Insured" value={policy.details?.sumInsured} isMono />
              <DataField label="TPA Name" value={policy.details?.tpaName} />
              <DataField label="TPA Card ID" value={policy.details?.tpaCardId} isMono allowCopy />
              <DataField label="Cashless Emergency Contact" value={cashless} isMono />
            </div>

            <div className="flex flex-col gap-2">
              {cashless && (
                <ActionButton variant="call" icon={<Phone className="w-4 h-4" />} onClick={() => dial(cashless)}>
                  Call Cashless Emergency Contact
                </ActionButton>
              )}
            </div>

            <AttachmentGallery attachments={getAttachments(policy)} title={policy.title} />
          </>
        )}

        <ActionButton variant="secondary" icon={<Plus className="w-4 h-4" />} onClick={onAddPolicy} className="justify-center">
          [ + Add Policy ]
        </ActionButton>
      </div>
    </div>
  );
};
