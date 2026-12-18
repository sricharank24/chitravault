import React, { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db, type DocumentCategory } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { useBackLayer } from '../../utils/backNavigation';

interface ContinuityDossierModalProps {
  /** When set, edits the existing dossier instead of creating a new one. */
  documentId?: number;
  /** Category to save under when creating — ignored when editing an existing record. */
  defaultCategory: DocumentCategory;
  /** Tags a newly created Insurance record (e.g. 'life') so Emergency/Context Lenses can find it. Never applied when editing. */
  insuranceKind?: 'health' | 'motor' | 'life';
  onSaved: (id: number) => void;
  onClose: () => void;
}

const inputClass =
  'rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]';
const labelClass = 'text-xs font-medium text-gray-400';

/**
 * The Financial Continuity & Life Cover Dossier — one flexible schema shared
 * by both a life insurance policy and a bank/demat account, since what a
 * survivor actually needs from either is the same shape: who to contact,
 * what account/policy it is, and who's named to receive it.
 */
export const ContinuityDossierModal: React.FC<ContinuityDossierModalProps> = ({
  documentId,
  defaultCategory,
  insuranceKind,
  onSaved,
  onClose,
}) => {
  useBackLayer(true, onClose);
  const isEditing = documentId !== undefined;
  const [isLoading, setIsLoading] = useState(isEditing);
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [institution, setInstitution] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [sumAssuredOrFacility, setSumAssuredOrFacility] = useState('');
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelationship, setNomineeRelationship] = useState('');
  const [claimsHelpline, setClaimsHelpline] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (documentId === undefined) return;

    let isActive = true;
    db.documents.get(documentId).then((doc) => {
      if (!isActive || !doc) return;
      setCategory(doc.category);
      setInstitution(doc.title);
      setAccountNumber(doc.documentNumber);
      setSumAssuredOrFacility(doc.sumAssuredOrFacility ?? '');
      setNomineeName(doc.nomineeName ?? '');
      setNomineeRelationship(doc.nomineeRelationship ?? '');
      setClaimsHelpline(doc.claimsHelpline ?? '');
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, [documentId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!institution.trim()) {
      setError('Institution / Provider is required.');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const now = new Date().toISOString();
      const payload = {
        title: institution.trim(),
        category,
        documentNumber: accountNumber.trim(),
        issuedDate: null,
        expiryDate: null,
        notes: '',
        isImportantForEmergency: true,
        recordType: 'continuity_dossier' as const,
        sumAssuredOrFacility: sumAssuredOrFacility.trim(),
        nomineeName: nomineeName.trim(),
        nomineeRelationship: nomineeRelationship.trim(),
        claimsHelpline: claimsHelpline.trim(),
        ...(insuranceKind && !isEditing ? { insuranceKind } : {}),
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
            {isEditing ? 'Edit Continuity Dossier' : 'Financial Continuity Dossier'}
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
              <p className="rounded-lg bg-accent-crimson/10 border border-accent-crimson/30 px-3 py-2 text-xs text-accent-crimson" role="alert">
                {error}
              </p>
            )}

            <div className="flex flex-col gap-1">
              <label htmlFor="continuity-institution" className={labelClass}>
                Institution / Provider
              </label>
              <input
                id="continuity-institution"
                type="text"
                required
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                className={inputClass}
                placeholder="e.g. LIC, HDFC Bank"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="continuity-account" className={labelClass}>
                  Account / Policy Number
                </label>
                <input
                  id="continuity-account"
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="continuity-facility" className={labelClass}>
                  Sum Assured / Facility Type
                </label>
                <input
                  id="continuity-facility"
                  type="text"
                  value={sumAssuredOrFacility}
                  onChange={(e) => setSumAssuredOrFacility(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. ₹50L, Savings"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="continuity-nominee-name" className={labelClass}>
                  Nominee Name
                </label>
                <input
                  id="continuity-nominee-name"
                  type="text"
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="continuity-nominee-relationship" className={labelClass}>
                  Relationship
                </label>
                <input
                  id="continuity-nominee-relationship"
                  type="text"
                  value={nomineeRelationship}
                  onChange={(e) => setNomineeRelationship(e.target.value)}
                  className={inputClass}
                  placeholder="e.g. Spouse"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="continuity-helpline" className={labelClass}>
                Claims Helpline
              </label>
              <input
                id="continuity-helpline"
                type="tel"
                value={claimsHelpline}
                onChange={(e) => setClaimsHelpline(e.target.value)}
                className={inputClass}
                placeholder="e.g. 1800-XXX-XXXX"
              />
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
