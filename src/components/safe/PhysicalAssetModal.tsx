import React, { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { useBackLayer } from '../../utils/backNavigation';

interface PhysicalAssetModalProps {
  /** When set, edits the existing registry entry instead of creating a new one. */
  documentId?: number;
  onSaved: (id: number) => void;
  onClose: () => void;
}

const inputClass =
  'rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]';
const labelClass = 'text-xs font-medium text-gray-400';

/**
 * The Physical Safe & Key Registry Dossier — a stamped ledger entry for a
 * physical key or asset. Deliberately has no document number or expiry date;
 * the only things that matter are where it is and who else can get to it.
 */
export const PhysicalAssetModal: React.FC<PhysicalAssetModalProps> = ({ documentId, onSaved, onClose }) => {
  useBackLayer(true, onClose);
  const isEditing = documentId !== undefined;
  const [isLoading, setIsLoading] = useState(isEditing);
  const [assetLabel, setAssetLabel] = useState('');
  const [physicalLocation, setPhysicalLocation] = useState('');
  const [backupCustodian, setBackupCustodian] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (documentId === undefined) return;

    let isActive = true;
    db.documents.get(documentId).then((doc) => {
      if (!isActive || !doc) return;
      setAssetLabel(doc.title);
      setPhysicalLocation(doc.physicalLocation ?? '');
      setBackupCustodian(doc.backupCustodian ?? '');
      setAccessNotes(doc.notes ?? '');
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, [documentId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!assetLabel.trim()) {
      setError('Key / Asset Label is required.');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const now = new Date().toISOString();
      const payload = {
        title: assetLabel.trim(),
        category: 'Property' as const,
        documentNumber: '',
        issuedDate: null,
        expiryDate: null,
        notes: accessNotes.trim(),
        isImportantForEmergency: true,
        recordType: 'physical_asset' as const,
        physicalLocation: physicalLocation.trim(),
        backupCustodian: backupCustodian.trim(),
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
            {isEditing ? 'Edit Registry Entry' : 'Physical Safe & Key Registry'}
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
              <label htmlFor="asset-label" className={labelClass}>
                Key / Asset Label
              </label>
              <input
                id="asset-label"
                type="text"
                required
                value={assetLabel}
                onChange={(e) => setAssetLabel(e.target.value)}
                className={inputClass}
                placeholder="e.g. Bank Locker Key, Home Safe"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="asset-location" className={labelClass}>
                Exact Physical Location
              </label>
              <input
                id="asset-location"
                type="text"
                value={physicalLocation}
                onChange={(e) => setPhysicalLocation(e.target.value)}
                className={inputClass}
                placeholder="e.g. Master Bedroom Locker, Shelf 2"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="asset-custodian" className={labelClass}>
                Backup Key Custodian
              </label>
              <input
                id="asset-custodian"
                type="text"
                value={backupCustodian}
                onChange={(e) => setBackupCustodian(e.target.value)}
                className={inputClass}
                placeholder="e.g. Sister — holds a spare set"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="asset-notes" className={labelClass}>
                Access Notes
              </label>
              <textarea
                id="asset-notes"
                rows={2}
                value={accessNotes}
                onChange={(e) => setAccessNotes(e.target.value)}
                className={inputClass}
                placeholder="e.g. Branch requires ID + nominee signature"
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
