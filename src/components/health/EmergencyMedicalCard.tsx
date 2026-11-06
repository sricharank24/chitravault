import React from 'react';
import { Phone, ShieldAlert } from 'lucide-react';
import { ActionButton } from '../ui/ActionButton';
import type { VaultDocument } from '../../db';

interface EmergencyMedicalCardProps {
  doc: VaultDocument;
}

/**
 * A high-contrast Medical ID Card for the Emergency Health Note — designed to
 * be legible at a glance (blood group, allergies) and to get a bystander or
 * paramedic on the phone with the primary doctor in one tap.
 */
export const EmergencyMedicalCard: React.FC<EmergencyMedicalCardProps> = ({ doc }) => {
  const hasAllergies = Boolean(doc.allergies?.trim());
  const hasConditions = Boolean(doc.chronicConditions?.trim());
  const hasDoctor = Boolean(doc.doctorName?.trim() || doc.doctorPhone?.trim());

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-rose-600 to-rose-800 text-white p-5 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-100" />
          <span className="text-xs font-bold uppercase tracking-widest text-rose-100">Emergency Medical ID</span>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <div className="flex items-center justify-center min-w-16 h-16 px-2 rounded-2xl bg-white text-rose-700 font-black text-lg shrink-0 shadow-inner">
          {doc.bloodGroup || '—'}
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-200">Blood Group</span>
          <p className="text-sm font-medium text-rose-50 mt-2">
            {hasAllergies ? doc.allergies : 'No known allergies on file'}
          </p>
        </div>
      </div>

      {hasConditions && (
        <div className="mt-3 pt-3 border-t border-white/15">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-200">
            Chronic Conditions / Notes
          </span>
          <p className="text-sm text-rose-50 mt-1 whitespace-pre-wrap">{doc.chronicConditions}</p>
        </div>
      )}

      {hasDoctor && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-3 py-2.5">
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-200">Primary Doctor</span>
            <p className="text-sm font-semibold text-white truncate">{doc.doctorName || 'Doctor'}</p>
          </div>
          {doc.doctorPhone && (
            <ActionButton
              type="button"
              variant="call"
              size="sm"
              icon={<Phone className="w-3.5 h-3.5" />}
              onClick={() => {
                window.location.href = `tel:${doc.doctorPhone}`;
              }}
            >
              Call
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
};
