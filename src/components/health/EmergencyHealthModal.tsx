import React, { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { useBackLayer } from '../../utils/backNavigation';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'] as const;

const inputClass =
  'rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]';
const labelClass = 'text-xs font-medium text-gray-400';

interface EmergencyHealthModalProps {
  /** When set, edits the existing health profile record instead of creating a new one. */
  documentId?: number;
  onSaved: (id: number) => void;
  onClose: () => void;
}

/**
 * A dedicated, human-friendly form for the Emergency Health Note. Unlike the
 * generic DocumentForm, it deliberately skips "Document Number" and "Expiry
 * Date" — neither means anything for a medical profile — in favor of the
 * details that actually matter in an emergency: blood group, allergies,
 * chronic conditions, and how to reach the primary doctor.
 */
export const EmergencyHealthModal: React.FC<EmergencyHealthModalProps> = ({ documentId, onSaved, onClose }) => {
  useBackLayer(true, onClose);
  const isEditing = documentId !== undefined;
  const [isLoading, setIsLoading] = useState(isEditing);
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [doctorPhone, setDoctorPhone] = useState('');
  const [nearestErName, setNearestErName] = useState('');
  const [nearestErPhone, setNearestErPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (documentId === undefined) return;

    let isActive = true;
    db.documents.get(documentId).then((doc) => {
      if (!isActive || !doc) return;
      setBloodGroup(doc.bloodGroup ?? '');
      setAllergies(doc.allergies ?? '');
      setChronicConditions(doc.chronicConditions ?? '');
      setDoctorName(doc.doctorName ?? '');
      setDoctorPhone(doc.doctorPhone ?? '');
      setNearestErName(doc.nearestErName ?? '');
      setNearestErPhone(doc.nearestErPhone ?? '');
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, [documentId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const hasAnyDetail =
      bloodGroup ||
      allergies.trim() ||
      chronicConditions.trim() ||
      doctorName.trim() ||
      doctorPhone.trim() ||
      nearestErName.trim() ||
      nearestErPhone.trim();
    if (!hasAnyDetail) {
      setError('Add at least one detail before saving.');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const now = new Date().toISOString();
      const payload = {
        title: 'Emergency Health Note',
        category: 'Medical' as const,
        documentNumber: '',
        issuedDate: null,
        expiryDate: null,
        notes: '',
        isImportantForEmergency: true,
        recordType: 'health_profile' as const,
        bloodGroup,
        allergies: allergies.trim(),
        chronicConditions: chronicConditions.trim(),
        doctorName: doctorName.trim(),
        doctorPhone: doctorPhone.trim(),
        nearestErName: nearestErName.trim(),
        nearestErPhone: nearestErPhone.trim(),
        updatedAt: now,
      };

      const savedId =
        documentId === undefined
          ? await db.documents.add({ ...payload, createdAt: now })
          : await db.documents.update(documentId, payload).then(() => documentId);

      onSaved(savedId);
    } catch {
      setError('Something went wrong while saving. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4 py-6">
      <div className="w-full max-w-sm max-h-full overflow-y-auto rounded-3xl bg-vault-card border border-vault shadow-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-100">
            {isEditing ? 'Edit Emergency Health Note' : 'Emergency Health Note'}
          </h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-vault-base transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <p
                className="rounded-lg bg-accent-crimson/10 border border-accent-crimson/30 px-3 py-2 text-xs text-accent-crimson"
                role="alert"
              >
                {error}
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <span className={labelClass}>Blood Group</span>
              <div className="flex flex-wrap gap-1.5">
                {BLOOD_GROUPS.map((group) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setBloodGroup(group)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                      bloodGroup === group
                        ? 'bg-accent-crimson text-white'
                        : 'bg-vault-base border border-vault text-gray-300 hover:text-gray-100'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="health-allergies" className={labelClass}>
                Known Allergies
              </label>
              <input
                id="health-allergies"
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                className={inputClass}
                placeholder="e.g. Penicillin, Aspirin, Food — or 'No Known Allergies'"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="health-conditions" className={labelClass}>
                Chronic Conditions / Key Notes
              </label>
              <textarea
                id="health-conditions"
                rows={2}
                value={chronicConditions}
                onChange={(e) => setChronicConditions(e.target.value)}
                className={inputClass}
                placeholder="e.g. Type 2 Diabetes, High BP, Pacemaker"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="health-doctor-name" className={labelClass}>
                  Primary Doctor
                </label>
                <input
                  id="health-doctor-name"
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Dr. Sharma"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="health-doctor-phone" className={labelClass}>
                  Doctor's Phone
                </label>
                <input
                  id="health-doctor-phone"
                  type="tel"
                  value={doctorPhone}
                  onChange={(e) => setDoctorPhone(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. +91 98765 43210"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="health-er-name" className={labelClass}>
                  Nearest ER / Hospital
                </label>
                <input
                  id="health-er-name"
                  type="text"
                  value={nearestErName}
                  onChange={(e) => setNearestErName(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Apollo Hospital"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="health-er-phone" className={labelClass}>
                  ER Phone
                </label>
                <input
                  id="health-er-phone"
                  type="tel"
                  value={nearestErPhone}
                  onChange={(e) => setNearestErPhone(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. 108 or hospital line"
                />
              </div>
            </div>

            <div className="mt-1 flex gap-2">
              <ActionButton type="submit" disabled={isSaving} className="flex-1 clip-chamfer rounded-none" size="sm">
                {isSaving ? 'Saving…' : 'Save'}
              </ActionButton>
              <ActionButton
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={isSaving}
                className="flex-1"
                size="sm"
              >
                Cancel
              </ActionButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
