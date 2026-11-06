import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../../db';
import type { AssetType, BloodGroup, HouseholdAsset, HouseholdMember, MemberRole } from '../../types/household';
import { ActionButton } from '../ui/ActionButton';
import { newId, ROLE_LABELS } from './householdConfig';

type AddEntityModalProps =
  | { type: 'member'; existing?: HouseholdMember; onSaved: (id: string) => void; onClose: () => void }
  | { type: 'asset'; existing?: HouseholdAsset; onSaved: (id: string) => void; onClose: () => void };

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN'];
const ROLES: MemberRole[] = ['self', 'spouse', 'child', 'parent'];

const inputClass =
  'w-full rounded border border-zinc-800 bg-black/60 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-cyan-500 focus:outline-none';
const labelClass = 'text-xs font-medium text-zinc-400';

/** Creates (or edits) a household member or a vehicle / property, then hands back its id so the caller can select it. */
export const AddEntityModal: React.FC<AddEntityModalProps> = (props) => {
  const { type, onSaved, onClose } = props;
  const member = props.type === 'member' ? props.existing : undefined;
  const asset = props.type === 'asset' ? props.existing : undefined;
  const isEditing = Boolean(member ?? asset);

  const [name, setName] = useState(member?.name ?? asset?.name ?? '');
  const [role, setRole] = useState<MemberRole>(member?.role ?? 'child');
  const [dob, setDob] = useState(member?.dob ?? '');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | ''>(member?.bloodGroup ?? '');
  const [assetType, setAssetType] = useState<AssetType>(asset?.type ?? 'vehicle');
  const [identifier, setIdentifier] = useState(asset?.identifier ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      if (type === 'member') {
        const saved: HouseholdMember = {
          id: member?.id ?? newId('member'),
          name: name.trim(),
          role,
          dob: dob || undefined,
          bloodGroup: bloodGroup || undefined,
          isPrimary: member?.isPrimary,
          createdAt: member?.createdAt ?? now,
          updatedAt: now,
        };
        await db.household_members.put(saved);
        onSaved(saved.id);
      } else {
        const saved: HouseholdAsset = {
          id: asset?.id ?? newId('asset'),
          type: assetType,
          name: name.trim(),
          identifier: identifier.trim() || undefined,
          createdAt: asset?.createdAt ?? now,
          updatedAt: now,
        };
        await db.household_assets.put(saved);
        onSaved(saved.id);
      }
    } catch {
      setError('Could not save. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? `Edit ${type}` : `Add ${type}`}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col gap-3 overflow-y-auto border-t border-zinc-800 bg-zinc-950 p-4 pb-safe sm:rounded-lg sm:border"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-cyan-400">
            {isEditing ? 'Edit' : 'Add'} {type === 'member' ? 'Member' : 'Asset'}
          </h3>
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
          <label htmlFor="entity-name" className={labelClass}>
            Name
          </label>
          <input
            id="entity-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            placeholder={type === 'member' ? 'Full name' : 'e.g. Honda City, 2BHK Whitefield'}
          />
        </div>

        {type === 'member' ? (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-role" className={labelClass}>
                Role
              </label>
              <select id="entity-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)} className={inputClass}>
                {ROLES.map((r) => (
                  <option key={r} value={r} className="bg-zinc-900">
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="entity-dob" className={labelClass}>
                  Date of Birth
                </label>
                <input id="entity-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputClass} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="entity-blood" className={labelClass}>
                  Blood Group
                </label>
                <select id="entity-blood" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value as BloodGroup | '')} className={inputClass}>
                  <option value="" className="bg-zinc-900">
                    —
                  </option>
                  {BLOOD_GROUPS.map((g) => (
                    <option key={g} value={g} className="bg-zinc-900">
                      {g === 'UNKNOWN' ? 'Unknown' : g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="font-mono text-[10px] text-zinc-500">Date of birth sets the life stage (minor / adult), which decides which shields apply.</p>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-type" className={labelClass}>
                Type
              </label>
              <select id="entity-type" value={assetType} onChange={(e) => setAssetType(e.target.value as AssetType)} className={inputClass}>
                <option value="vehicle" className="bg-zinc-900">
                  Vehicle
                </option>
                <option value="property" className="bg-zinc-900">
                  Property
                </option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-identifier" className={labelClass}>
                {assetType === 'vehicle' ? 'Registration Number' : 'PID / SAS Number'}
              </label>
              <input
                id="entity-identifier"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className={`${inputClass} font-mono`}
                placeholder={assetType === 'vehicle' ? 'KA-01-XX-0000' : 'Property ID'}
              />
            </div>
          </>
        )}

        <ActionButton type="submit" disabled={isSaving} className="w-full rounded">
          {isSaving ? 'Saving…' : isEditing ? '[ Save Changes ]' : `[ Add ${type === 'member' ? 'Member' : 'Asset'} ]`}
        </ActionButton>
      </form>
    </div>
  );
};
