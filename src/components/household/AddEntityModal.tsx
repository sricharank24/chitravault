import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../../db';
import { countOwnedRecords, deleteHouseholdMember } from '../../utils/householdMembers';
import type { AssetType, BloodGroup, HouseholdAsset, HouseholdMember, MemberRole } from '../../types/household';
import { ActionButton } from '../ui/ActionButton';
import { useLensAccess } from '../../utils/personaLens';
import { scopedNewId } from '../../utils/spaceIds';
import { sourceVaultIdOf } from '../../utils/vaultSpace';
import { ROLE_LABELS } from './householdConfig';
import { useBackLayer } from '../../utils/backNavigation';

type AddEntityModalProps =
  | { type: 'member'; existing?: HouseholdMember; /** Set when this is the only member, who can't be removed. */ isLastMember?: boolean; onSaved: (id: string) => void; onDeleted?: () => void; onClose: () => void }
  | { type: 'asset'; existing?: HouseholdAsset; onSaved: (id: string) => void; onClose: () => void };

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN'];
const ROLES: MemberRole[] = ['self', 'spouse', 'child', 'parent'];

const inputClass =
  'w-full rounded border border-zinc-800 bg-black/60 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-[color:var(--accent-gold)] focus:outline-none';
const labelClass = 'text-xs font-medium text-zinc-400';

/** Creates (or edits) a household member or a vehicle / property, then hands back its id so the caller can select it. */
export const AddEntityModal: React.FC<AddEntityModalProps> = (props) => {
  // Deleting is owner-only; it would also reveal how many records (private ones included) a member owns.
  const { canExport: canDelete, space } = useLensAccess();
  const { type, onSaved, onClose } = props;
  useBackLayer(true, onClose);
  const member = props.type === 'member' ? props.existing : undefined;
  const asset = props.type === 'asset' ? props.existing : undefined;
  const isEditing = Boolean(member ?? asset);

  const [name, setName] = useState(member?.name ?? asset?.name ?? '');
  const [role, setRole] = useState<MemberRole>(member?.role ?? 'child');
  const [dob, setDob] = useState(member?.dob ?? '');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | ''>(member?.bloodGroup ?? '');
  const [allergies, setAllergies] = useState(member?.allergies ?? '');
  const [iceName, setIceName] = useState(member?.iceName ?? '');
  const [icePhone, setIcePhone] = useState(member?.icePhone ?? '');
  const [assetType, setAssetType] = useState<AssetType>(asset?.type ?? 'vehicle');
  const [identifier, setIdentifier] = useState(asset?.identifier ?? '');
  // Owned vs rented: a name like "Harsha arcade - rent" selects Rented until the user picks one themselves.
  const [tenure, setTenure] = useState<'owned' | 'rented'>(asset?.tenure ?? (/rent/i.test(asset?.name ?? '') ? 'rented' : 'owned'));
  const [tenureTouched, setTenureTouched] = useState(Boolean(asset?.tenure));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Delete flow: null = not asked yet; a number = confirming, with that many records owned.
  const [confirmingOwned, setConfirmingOwned] = useState<number | null>(null);

  const askToDelete = async () => {
    if (!member) return;
    setConfirmingOwned(await countOwnedRecords(member.id));
  };

  const confirmDelete = async () => {
    if (!member || props.type !== 'member') return;
    setIsSaving(true);
    try {
      await deleteHouseholdMember(member.id);
      props.onDeleted?.();
    } catch {
      setError('Could not remove this member. Nothing was changed.');
      setConfirmingOwned(null);
      setIsSaving(false);
    }
  };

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
          id: member?.id ?? scopedNewId(space, 'member'),
          name: name.trim(),
          role,
          dob: dob || undefined,
          bloodGroup: bloodGroup || undefined,
          isPrimary: member?.isPrimary,
          isSample: member?.isSample,
          allergies: allergies.trim() || undefined,
          iceName: iceName.trim() || undefined,
          icePhone: icePhone.trim() || undefined,
          sourceVaultId: member ? member.sourceVaultId : sourceVaultIdOf(space),
          createdAt: member?.createdAt ?? now,
          updatedAt: now,
        };
        await db.household_members.put(saved);
        onSaved(saved.id);
      } else {
        const saved: HouseholdAsset = {
          id: asset?.id ?? scopedNewId(space, 'asset'),
          type: assetType,
          name: name.trim(),
          identifier: identifier.trim() || undefined,
          tenure: assetType === 'property' ? tenure : undefined,
          sourceVaultId: asset ? asset.sourceVaultId : sourceVaultIdOf(space),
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
          <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-[color:var(--accent-gold)]">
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
            onChange={(e) => {
              setName(e.target.value);
              if (type === 'asset' && !tenureTouched) setTenure(/rent/i.test(e.target.value) ? 'rented' : 'owned');
            }}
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
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-allergies" className={labelClass}>Allergies</label>
              <input id="entity-allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} className={inputClass} placeholder="e.g. Penicillin, peanuts" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="entity-ice-name" className={labelClass}>Emergency contact</label>
                <input id="entity-ice-name" value={iceName} onChange={(e) => setIceName(e.target.value)} className={inputClass} placeholder="Name" />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="entity-ice-phone" className={labelClass}>Contact phone</label>
                <input id="entity-ice-phone" type="tel" inputMode="tel" value={icePhone} onChange={(e) => setIcePhone(e.target.value)} className={inputClass} placeholder="Phone" />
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
            {assetType === 'property' && (
              <div className="flex flex-col gap-1">
                <span className={labelClass}>Ownership</span>
                <div role="radiogroup" aria-label="Ownership" className="grid grid-cols-2 gap-2">
                  {(['owned', 'rented'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={tenure === t}
                      onClick={() => {
                        setTenure(t);
                        setTenureTouched(true);
                      }}
                      className={`h-11 rounded-lg border text-xs font-bold uppercase tracking-[0.12em] touch-manipulation ${tenure === t ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]' : 'border-white/[0.08] bg-[color:var(--bg-surface)] text-slate-400'}`}
                    >
                      {t === 'owned' ? 'Owned' : 'Rented'}
                    </button>
                  ))}
                </div>
              </div>
            )}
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

        <ActionButton type="submit" disabled={isSaving || confirmingOwned !== null} className="w-full rounded">
          {isSaving ? 'Saving…' : isEditing ? '[ Save Changes ]' : `[ Add ${type === 'member' ? 'Member' : 'Asset'} ]`}
        </ActionButton>

        {member && props.type === 'member' && canDelete && (
          <div className="mt-1 flex flex-col gap-2 border-t border-zinc-800 pt-3">
            {confirmingOwned === null ? (
              props.isLastMember ? (
                <p className="font-mono text-[11px] text-zinc-500">The only household member can&apos;t be removed.</p>
              ) : (
                <button
                  type="button"
                  onClick={askToDelete}
                  disabled={isSaving}
                  className="flex h-11 items-center justify-center rounded-lg border border-rose-500/40 text-sm font-semibold text-rose-400 active:bg-rose-950/50 touch-manipulation"
                >
                  Delete Member
                </button>
              )
            ) : (
              <div role="alertdialog" aria-label="Confirm member deletion" className="flex flex-col gap-2 rounded-lg border border-rose-500/50 bg-rose-950/30 p-3">
                <p className="text-sm text-rose-200">
                  {confirmingOwned > 0
                    ? `This member owns ${confirmingOwned} record${confirmingOwned === 1 ? '' : 's'}. Are you sure you want to delete them? The records will be preserved as unassigned.`
                    : 'Delete this household member?'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingOwned(null)}
                    disabled={isSaving}
                    className="h-11 flex-1 rounded-lg px-3 text-sm font-semibold text-zinc-300 active:bg-zinc-900 touch-manipulation"
                  >
                    Keep Member
                  </button>
                  <button
                    type="button"
                    onClick={confirmDelete}
                    disabled={isSaving}
                    className="h-11 flex-1 rounded-lg bg-rose-500 px-3 text-sm font-bold text-white active:bg-rose-400 disabled:opacity-60 touch-manipulation"
                  >
                    {isSaving ? 'Removing…' : 'Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </div>
  );
};
