import React, { useState } from 'react';
import { Phone } from 'lucide-react';
import type { VaultDocument } from '../../db';
import { EmergencyHealthModal } from '../health/EmergencyHealthModal';
import { CashlessPolicyModal } from '../health/CashlessPolicyModal';

interface EmergencyHudStripProps {
  documents: VaultDocument[];
  /** Opens the full-screen "Health Insurance" create flow, pre-tagged as the cashless card. */
  onAddCashlessCard: () => void;
}

function dial(phone?: string) {
  if (!phone) return;
  window.location.href = `tel:${phone}`;
}

/** Makes a non-button card behave like one: tap, plus Enter/Space for keyboards. */
function tapProps(onActivate: () => void, label: string) {
  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': label,
    onClick: onActivate,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    },
  };
}

/**
 * Zone 1: the Critical Emergency HUD. Two dense, always-visible columns —
 * Medical ID and Cashless Health — so a bystander (or the user, in a panic)
 * never has to dig through categories to find a blood group or a policy
 * number.
 */
export const EmergencyHudStrip: React.FC<EmergencyHudStripProps> = ({ documents, onAddCashlessCard }) => {
  const [isAddingMedicalId, setIsAddingMedicalId] = useState(false);
  const [isEditingMedicalId, setIsEditingMedicalId] = useState(false);
  const [isViewingPolicies, setIsViewingPolicies] = useState(false);
  const medicalId = documents.find((doc) => doc.recordType === 'health_profile');
  const healthPolicies = documents.filter((doc) => doc.insuranceKind === 'health');
  const cashlessCard = healthPolicies[0];

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        {/* Column A — Medical ID */}
        <div
          {...(medicalId ? tapProps(() => setIsEditingMedicalId(true), 'Open Medical ID') : {})}
          className={`clip-chamfer relative bg-vault-card border border-vault p-3 pl-4 flex flex-col gap-2 min-h-28 ${medicalId ? 'cursor-pointer hover:border-accent-crimson/50 active:bg-zinc-900 touch-manipulation' : ''}`}
        >
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-accent-crimson" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-accent-crimson">Medical ID</span>

          {medicalId ? (
            <div className="flex flex-1 flex-col justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center min-w-9 h-7 px-1.5 rounded-md bg-accent-crimson text-white text-xs font-black shrink-0">
                  {medicalId.bloodGroup || '—'}
                </span>
                <span className="text-[11px] text-gray-300 line-clamp-2">
                  {medicalId.allergies?.trim() || 'No known allergies'}
                </span>
              </div>
              {medicalId.doctorPhone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dial(medicalId.doctorPhone);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-accent-crimson/15 border border-accent-crimson/40 text-accent-crimson text-[11px] font-semibold py-1.5"
                >
                  <Phone className="w-3 h-3" /> Call Doctor
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsAddingMedicalId(true)}
              className="self-start mt-auto font-mono text-[11px] font-semibold text-accent-crimson hover:underline"
            >
              [ + ADD MEDICAL ID ]
            </button>
          )}
        </div>

        {/* Column B — Cashless Health */}
        <div
          {...(cashlessCard ? tapProps(() => setIsViewingPolicies(true), 'Open cashless health policy') : {})}
          className={`clip-chamfer relative bg-vault-card border border-vault p-3 pl-4 flex flex-col gap-2 min-h-28 ${cashlessCard ? 'cursor-pointer hover:border-accent-cyan/50 active:bg-zinc-900 touch-manipulation' : ''}`}
        >
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-accent-cyan" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-accent-cyan">Cashless Health</span>

          {cashlessCard ? (
            <div className="flex flex-1 flex-col justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-semibold text-gray-100 truncate">{cashlessCard.title}</span>
                {cashlessCard.documentNumber && (
                  <span className="text-[11px] font-mono text-gray-400 truncate">{cashlessCard.documentNumber}</span>
                )}
              </div>
              {cashlessCard.emergencyPhone && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dial(cashlessCard.emergencyPhone);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-accent-cyan/15 border border-accent-cyan/40 text-accent-cyan-bright text-[11px] font-semibold py-1.5"
                >
                  <Phone className="w-3 h-3" /> Call TPA
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onAddCashlessCard}
              className="self-start mt-auto font-mono text-[11px] font-semibold text-accent-cyan hover:underline"
            >
              [ + ADD CASHLESS CARD ]
            </button>
          )}
        </div>
      </div>

      {isEditingMedicalId && medicalId && (
        <EmergencyHealthModal
          documentId={medicalId.id}
          onSaved={() => setIsEditingMedicalId(false)}
          onClose={() => setIsEditingMedicalId(false)}
        />
      )}

      {isViewingPolicies && healthPolicies.length > 0 && (
        <CashlessPolicyModal
          policies={healthPolicies}
          initialId={cashlessCard?.id}
          onAddPolicy={() => {
            setIsViewingPolicies(false);
            onAddCashlessCard();
          }}
          onClose={() => setIsViewingPolicies(false)}
        />
      )}

      {isAddingMedicalId && (
        <EmergencyHealthModal onSaved={() => setIsAddingMedicalId(false)} onClose={() => setIsAddingMedicalId(false)} />
      )}
    </>
  );
};
