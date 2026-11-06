import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Trash2, X } from 'lucide-react';
import { db } from '../../db';
import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord, NomineeStatus } from '../../types/household';
import { ActionButton } from '../ui/ActionButton';
import { AttachmentField } from '../attachments/AttachmentField';
import { AttachmentGallery } from '../attachments/AttachmentGallery';
import { getAttachments } from '../../utils/attachments';
import { CATEGORY_LABELS, categoriesForOwner, newId, ownerKindOfId, SUBTYPES } from './householdConfig';

interface RecordDrawerProps {
  /** Present when viewing / editing an existing record. */
  record?: HouseholdRecord;
  /** Seeds a new record (owner is required; category / subType are optional pre-selections). */
  defaults?: { ownerId: string; category?: HouseholdCategory; subType?: string };
  members: HouseholdMember[];
  assets: HouseholdAsset[];
  onClose: () => void;
}

const inputClass =
  'w-full rounded border border-zinc-800 bg-black/60 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-cyan-500 focus:outline-none';
const labelClass = 'text-xs font-medium text-zinc-400';

/** Bottom sheet for adding, viewing, editing, re-assigning and deleting a household record. Writes straight to IndexedDB; the live queries refresh the screen. */
export const RecordDrawer: React.FC<RecordDrawerProps> = ({ record, defaults, members, assets, onClose }) => {
  const isEditing = record !== undefined;
  const firstOwner = defaults?.ownerId ?? record?.ownerId ?? members[0]?.id ?? '';

  const [ownerId, setOwnerId] = useState(record?.ownerId ?? firstOwner);
  const [category, setCategory] = useState<HouseholdCategory>(
    record?.category ?? defaults?.category ?? categoriesForOwner(ownerKindOfId(firstOwner, members, assets))[0],
  );
  const [subType, setSubType] = useState(record?.subType ?? defaults?.subType ?? SUBTYPES[category][0].value);
  const [title, setTitle] = useState(record?.title ?? '');
  const [institution, setInstitution] = useState(record?.institutionOrIssuer ?? '');
  const [number, setNumber] = useState(record?.accountOrPolicyNumber ?? '');
  const [expiry, setExpiry] = useState(record?.expiryDate ?? '');
  const [nomineeStatus, setNomineeStatus] = useState<NomineeStatus | ''>(record?.nomineeStatus ?? '');
  const [nomineeName, setNomineeName] = useState(record?.nomineeName ?? '');
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [attachments, setAttachments] = useState<Blob[]>(record?.attachments ?? []);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const legacyDoc = useLiveQuery(
    async () => (record?.legacyDocumentId ? ((await db.documents.get(Number(record.legacyDocumentId))) ?? null) : null),
    [record?.legacyDocumentId],
    null,
  );
  const legacyAttachments = legacyDoc ? getAttachments(legacyDoc) : [];

  const categories = categoriesForOwner(ownerKindOfId(ownerId, members, assets));
  // A record may already carry a category / subType outside the lists (e.g. migrated ones); keep it selectable so nothing is lost.
  const categoryOptions = categories.includes(category) ? categories : [category, ...categories];
  const subTypeOptions = SUBTYPES[category].some((s) => s.value === subType)
    ? SUBTYPES[category]
    : [{ value: subType, label: subType.replace(/_/g, ' ') }, ...SUBTYPES[category]];

  const changeCategory = (next: HouseholdCategory) => {
    setCategory(next);
    if (!SUBTYPES[next].some((s) => s.value === subType)) setSubType(SUBTYPES[next][0].value);
  };

  const changeOwner = (next: string) => {
    setOwnerId(next);
    const allowed = categoriesForOwner(ownerKindOfId(next, members, assets));
    if (!allowed.includes(category)) changeCategory(allowed[0]);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const finalTitle = title.trim() || SUBTYPES[category].find((s) => s.value === subType)?.label || '';
    if (!finalTitle) {
      setError('Add a title.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const saved: HouseholdRecord = {
        ...record,
        id: record?.id ?? newId('rec'),
        ownerId,
        category,
        subType,
        title: finalTitle,
        institutionOrIssuer: institution.trim() || undefined,
        accountOrPolicyNumber: number.trim() || undefined,
        expiryDate: expiry || undefined,
        nomineeStatus: nomineeStatus || undefined,
        nomineeName: nomineeStatus === 'registered' ? nomineeName.trim() || undefined : undefined,
        notes: notes.trim() || undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
        createdAt: record?.createdAt ?? now,
        updatedAt: now,
      };
      await db.household_records.put(saved);
      onClose();
    } catch {
      setError('Could not save. Please try again.');
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!record || !window.confirm(`Delete "${record.title}"? This cannot be undone.`)) return;
    await db.household_records.delete(record.id);
    onClose();
  };

  const owners = [
    ...members.map((m) => ({ id: m.id, label: `${m.name} (member)` })),
    ...assets.map((a) => ({ id: a.id, label: `${a.name} (${a.type})` })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit record' : 'Add record'}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto border-t border-zinc-800 bg-zinc-950 p-4 pb-safe sm:rounded-lg sm:border"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-cyan-400">{isEditing ? 'Edit Record' : 'Add Record'}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2.5 text-zinc-400 active:bg-zinc-800 touch-manipulation">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-sm text-rose-400">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="rd-owner" className={labelClass}>
            Owner
          </label>
          <select id="rd-owner" value={ownerId} onChange={(e) => changeOwner(e.target.value)} className={inputClass}>
            {owners.map((o) => (
              <option key={o.id} value={o.id} className="bg-zinc-900">
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="rd-category" className={labelClass}>
              Category
            </label>
            <select id="rd-category" value={category} onChange={(e) => changeCategory(e.target.value as HouseholdCategory)} className={inputClass}>
              {categoryOptions.map((c) => (
                <option key={c} value={c} className="bg-zinc-900">
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="rd-subtype" className={labelClass}>
              Type
            </label>
            <select id="rd-subtype" value={subType} onChange={(e) => setSubType(e.target.value)} className={inputClass}>
              {subTypeOptions.map((s) => (
                <option key={s.value} value={s.value} className="bg-zinc-900">
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="rd-title" className={labelClass}>
            Title
          </label>
          <input
            id="rd-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
            placeholder="e.g. HDFC Salary Account, Star Health Floater, Creta PUC"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="rd-institution" className={labelClass}>
            Institution / Issuer
          </label>
          <input id="rd-institution" value={institution} onChange={(e) => setInstitution(e.target.value)} className={inputClass} placeholder="e.g. HDFC Bank, Star Health, KA-01 RTO" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="rd-number" className={labelClass}>
              Account / Policy / Doc No.
            </label>
            <input id="rd-number" value={number} onChange={(e) => setNumber(e.target.value)} className={`${inputClass} font-mono`} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="rd-expiry" className={labelClass}>
              Expiry Date
            </label>
            <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={inputClass} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="rd-nominee-status" className={labelClass}>
              Nominee Status
            </label>
            <select id="rd-nominee-status" value={nomineeStatus} onChange={(e) => setNomineeStatus(e.target.value as NomineeStatus | '')} className={inputClass}>
              <option value="" className="bg-zinc-900">
                —
              </option>
              <option value="registered" className="bg-zinc-900">
                Registered
              </option>
              <option value="missing" className="bg-zinc-900">
                Missing
              </option>
              <option value="na" className="bg-zinc-900">
                Not applicable
              </option>
            </select>
          </div>
          {nomineeStatus === 'registered' && (
            <div className="flex flex-col gap-1">
              <label htmlFor="rd-nominee-name" className={labelClass}>
                Nominee Name
              </label>
              <input id="rd-nominee-name" value={nomineeName} onChange={(e) => setNomineeName(e.target.value)} className={inputClass} />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="rd-notes" className={labelClass}>
            Notes
          </label>
          <textarea id="rd-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>

        {legacyAttachments.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className={labelClass}>From the original document</span>
            <AttachmentGallery attachments={legacyAttachments} title={record?.title ?? 'Original document'} />
          </div>
        )}

        <AttachmentField
          attachments={attachments}
          onAdd={(blobs) => setAttachments((prev) => [...prev, ...blobs])}
          onRemove={(index) => setAttachments((prev) => prev.filter((_, i) => i !== index))}
          hint="Photos are compressed on this device; PDFs are stored as-is."
        />

        <div className="flex gap-2">
          <ActionButton type="submit" disabled={isSaving} className="flex-1 rounded">
            {isSaving ? 'Saving…' : '[ Save Record ]'}
          </ActionButton>
          {isEditing && (
            <ActionButton type="button" variant="danger" onClick={handleDelete} disabled={isSaving} icon={<Trash2 className="h-4 w-4" />} className="rounded">
              Delete
            </ActionButton>
          )}
        </div>
      </form>
    </div>
  );
};
