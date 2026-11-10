import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookUser, Check, Copy, Download, ExternalLink, FileText, Fingerprint, IdCard, Landmark, Pencil, ShieldCheck, Trash2, X } from 'lucide-react';
import { db } from '../../db';
import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord, NomineeStatus } from '../../types/household';
import { AttachmentField } from '../attachments/AttachmentField';
import { AttachmentGallery } from '../attachments/AttachmentGallery';
import { getAttachments, useObjectUrls } from '../../utils/attachments';
import { ExpiryBadge } from '../documents/ExpiryBadge';
import { addMonthsIso, todayIso } from '../../utils/cadenceDates';
import { categoriesForOwner, CATEGORY_LABELS, newId, ownerKindOfId, SUBTYPES } from './householdConfig';

interface RecordDrawerProps {
  /** Present when viewing / editing an existing record. */
  record?: HouseholdRecord;
  /** Seeds a new record (owner is required; category / subType are optional pre-selections). */
  defaults?: { ownerId: string; category?: HouseholdCategory; subType?: string };
  members: HouseholdMember[];
  assets: HouseholdAsset[];
  onClose: () => void;
}

type Variant = 'aadhaar' | 'pan' | 'passport' | 'bank_account' | 'insurance' | 'generic';

const INSURANCE_SUBTYPES = ['mediclaim', 'term_life', 'employer_life', 'cashless_card', 'insurance', 'vehicle_insurance', 'motor_insurance'];

function variantOf(subType: string): Variant {
  if (subType === 'aadhaar' || subType === 'pan' || subType === 'passport') return subType;
  if (subType === 'savings_account') return 'bank_account';
  return INSURANCE_SUBTYPES.includes(subType) ? 'insurance' : 'generic';
}

interface VariantStyle {
  /** 4px accent edge on the strip's left. */
  edge: string;
  /** Icon tile: luminous icon on a faint tint of the same colour. */
  icon: string;
  /** The bold tag in the strip. */
  tag: string;
  tagText: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** Save-button colour. */
  button: string;
}

const STYLES: Record<Variant, VariantStyle> = {
  aadhaar: { edge: 'border-l-amber-500', icon: 'text-amber-400 bg-amber-500/10', tag: 'text-amber-400', tagText: 'Aadhaar Card', Icon: Fingerprint, button: 'bg-amber-500 text-zinc-950 hover:bg-amber-400' },
  pan: { edge: 'border-l-cyan-400', icon: 'text-cyan-400 bg-cyan-500/10', tag: 'text-cyan-400', tagText: 'PAN Card', Icon: IdCard, button: 'bg-cyan-400 text-zinc-950 hover:bg-cyan-300' },
  passport: { edge: 'border-l-yellow-400', icon: 'text-yellow-400 bg-yellow-500/10', tag: 'text-yellow-400', tagText: 'Passport', Icon: BookUser, button: 'bg-yellow-400 text-zinc-950 hover:bg-yellow-300' },
  bank_account: { edge: 'border-l-blue-400', icon: 'text-blue-400 bg-blue-500/10', tag: 'text-blue-400', tagText: 'Bank Account', Icon: Landmark, button: 'bg-blue-500 text-white hover:bg-blue-400' },
  insurance: { edge: 'border-l-emerald-400', icon: 'text-emerald-400 bg-emerald-500/10', tag: 'text-emerald-400', tagText: 'Insurance Policy', Icon: ShieldCheck, button: 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400' },
  generic: { edge: 'border-l-zinc-500', icon: 'text-zinc-300 bg-zinc-500/10', tag: 'text-zinc-300', tagText: '', Icon: FileText, button: 'bg-cyan-500 text-zinc-950 hover:bg-cyan-400' },
};

const BANKS = [
  { pill: 'HDFC', name: 'HDFC Bank' },
  { pill: 'ICICI', name: 'ICICI Bank' },
  { pill: 'SBI', name: 'SBI' },
  { pill: 'Axis', name: 'Axis Bank' },
  { pill: 'Kotak', name: 'Kotak Mahindra Bank' },
];

const input =
  'h-12 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-base text-white placeholder-zinc-600 focus:border-amber-500 focus:outline-none';
const label = 'text-xs font-medium text-zinc-400';

const digits = (value: string, max: number) => value.replace(/\D/g, '').slice(0, max);
const formatAadhaar = (value: string) => (digits(value, 12).match(/.{1,4}/g) ?? []).join(' ');

/** Applies the per-document input rules (grouping, casing, length) as the user types. */
function formatNumber(variant: Variant, raw: string): string {
  switch (variant) {
    case 'aadhaar':
      return formatAadhaar(raw);
    case 'pan':
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    case 'passport':
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    case 'bank_account':
      return digits(raw, 18);
    default:
      return raw;
  }
}

const subTypeLabel = (subType: string) => {
  for (const options of Object.values(SUBTYPES)) {
    const match = options.find((o) => o.value === subType);
    if (match) return match.label;
  }
  return subType.replace(/_/g, ' ');
};

/** The record's default title, so nobody has to type "Aadhaar - Asha" by hand. */
function autoTitle(variant: Variant, subType: string, institution: string, ownerName: string): string {
  const who = ownerName.trim();
  const suffix = who ? ` - ${who}` : '';
  const org = institution.trim();
  switch (variant) {
    case 'aadhaar':
      return `Aadhaar${suffix}`;
    case 'pan':
      return `PAN${suffix}`;
    case 'passport':
      return `Passport${suffix}`;
    case 'bank_account':
      return `${org ? `${org} ` : ''}Account${suffix}`;
    case 'insurance':
      return `${org ? `${org} ` : ''}Insurance${suffix}`;
    default:
      return `${subTypeLabel(subType)}${suffix}`;
  }
}

function Field({ id, text, children, hint }: { id: string; text: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={label}>
        {text}
      </label>
      {children}
      {hint}
    </div>
  );
}

interface EditFormProps {
  record?: HouseholdRecord;
  defaults?: RecordDrawerProps['defaults'];
  members: HouseholdMember[];
  assets: HouseholdAsset[];
  /** Cancel / close: back to the detail sheet for an existing record, or out of the drawer for a new one. */
  onCancel: () => void;
  onSaved: (saved: HouseholdRecord) => void;
  onDeleted: () => void;
}

/** The identity strip: neutral surface, 4px accent edge, icon tile, short title (never truncated) and the right-hand actions. */
function DrawerHeader({ variant, title, subtitle, children }: { variant: Variant; title: string; subtitle: string; children: React.ReactNode }) {
  const style = STYLES[variant];
  return (
    <div className={`flex h-14 shrink-0 items-center gap-2.5 border border-l-4 border-zinc-800 bg-zinc-900/95 px-3 ${style.edge}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${style.icon}`}>
        <style.Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block whitespace-nowrap text-sm font-bold leading-tight ${style.tag}`}>{title}</span>
        <span className="block truncate text-[10px] font-medium text-zinc-400">{subtitle}</span>
      </span>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}

const CLOSE_BUTTON = 'shrink-0 rounded-lg p-2.5 text-zinc-400 hover:bg-zinc-800 hover:text-white touch-manipulation';

function headerTitleFor(variant: Variant, subType: string): string {
  return STYLES[variant].tagText || subTypeLabel(subType);
}

function headerSubtitleFor(variant: Variant, institution: string, category: HouseholdCategory): string {
  if (variant === 'aadhaar' || variant === 'pan' || variant === 'passport') return 'Government of India';
  if (variant === 'bank_account' || variant === 'insurance') {
    return institution.trim() || (variant === 'bank_account' ? 'Choose a bank' : 'Enter the insurer');
  }
  return CATEGORY_LABELS[category];
}

/**
 * Add / edit form for a household record. Each document type gets only the fields that belong to it;
 * fields a type doesn't show are left exactly as they were on the stored record.
 */
const EditForm: React.FC<EditFormProps> = ({ record, defaults, members, assets, onCancel, onSaved, onDeleted }) => {
  const isExisting = record !== undefined;
  const firstOwner = defaults?.ownerId ?? record?.ownerId ?? members[0]?.id ?? '';
  const ownerNameOf = (id: string) => members.find((m) => m.id === id)?.name ?? assets.find((a) => a.id === id)?.name ?? '';

  const initialCategory: HouseholdCategory =
    record?.category ?? defaults?.category ?? categoriesForOwner(ownerKindOfId(firstOwner, members, assets))[0];
  const initialSubType = record?.subType ?? defaults?.subType ?? SUBTYPES[initialCategory][0].value;
  const initialVariant = variantOf(initialSubType);
  const details = record?.details ?? {};

  const [ownerId, setOwnerId] = useState(record?.ownerId ?? firstOwner);
  const [category, setCategory] = useState<HouseholdCategory>(initialCategory);
  const [subType, setSubType] = useState(initialSubType);
  const [number, setNumber] = useState(formatNumber(initialVariant, record?.accountOrPolicyNumber ?? ''));
  const [nameOnDoc, setNameOnDoc] = useState(details.nameOnDoc ?? ownerNameOf(record?.ownerId ?? firstOwner));
  const [nameTouched, setNameTouched] = useState(Boolean(details.nameOnDoc));
  const [mobile, setMobile] = useState(digits(details.linkedMobile ?? '', 10));
  const [fatherName, setFatherName] = useState(details.fatherName ?? '');
  const [placeOfIssue, setPlaceOfIssue] = useState(details.placeOfIssue ?? '');
  const [issueDate, setIssueDate] = useState(details.issueDate ?? '');
  const [expiry, setExpiry] = useState(record?.expiryDate ?? '');
  const [institution, setInstitution] = useState(record?.institutionOrIssuer ?? '');
  // "Other" shows a free-text bank name; it is on when the stored bank isn't one of the quick pills, or the user picked it.
  const [bankOther, setBankOther] = useState(() => Boolean(record?.institutionOrIssuer) && !BANKS.some((b) => b.name === record?.institutionOrIssuer));
  const [ifsc, setIfsc] = useState(details.ifsc ?? '');
  const [nomineeName, setNomineeName] = useState(record?.nomineeName ?? '');
  const [nomineeStatus, setNomineeStatus] = useState<NomineeStatus | ''>(record?.nomineeStatus ?? '');
  const [title, setTitle] = useState(() =>
    record && record.title !== autoTitle(initialVariant, record.subType, record.institutionOrIssuer ?? '', ownerNameOf(record.ownerId)) ? record.title : '',
  );
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [attachments, setAttachments] = useState<Blob[]>(record?.attachments ?? []);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const variant = variantOf(subType);
  const style = STYLES[variant];
  const ownerName = ownerNameOf(ownerId);
  const ownerKind = ownerKindOfId(ownerId, members, assets);

  const legacyDoc = useLiveQuery(
    async () => (record?.legacyDocumentId ? ((await db.documents.get(Number(record.legacyDocumentId))) ?? null) : null),
    [record?.legacyDocumentId],
    null,
  );
  const legacyAttachments = legacyDoc ? getAttachments(legacyDoc) : [];

  // Type choices for this owner, grouped by category. A record's current type is always kept selectable so nothing is lost.
  const allowedCategories = categoriesForOwner(ownerKind);
  const groups = allowedCategories.map((c) => ({ category: c, options: SUBTYPES[c] }));
  const currentListed = groups.some((g) => g.options.some((o) => o.value === subType));

  const categoryOfSubType = (value: string, fallback: HouseholdCategory): HouseholdCategory =>
    allowedCategories.find((c) => SUBTYPES[c].some((o) => o.value === value)) ?? fallback;

  const changeSubType = (value: string) => {
    setSubType(value);
    setCategory(categoryOfSubType(value, category));
    setNumber((prev) => formatNumber(variantOf(value), prev));
  };

  const changeOwner = (next: string) => {
    setOwnerId(next);
    if (!nameTouched) setNameOnDoc(ownerNameOf(next));
    const allowed = categoriesForOwner(ownerKindOfId(next, members, assets));
    if (!allowed.some((c) => SUBTYPES[c].some((o) => o.value === subType))) {
      const first = SUBTYPES[allowed[0]][0].value;
      setSubType(first);
      setCategory(allowed[0]);
      setNumber((prev) => formatNumber(variantOf(first), prev));
    }
  };

  const passportWarning = (() => {
    if (variant !== 'passport' || !expiry) return null;
    if (expiry < todayIso()) return { text: 'This passport has expired — renew it.', tone: 'text-rose-400' };
    if (expiry <= addMonthsIso(todayIso(), 9)) return { text: 'Expires within 9 months — renewal window is open.', tone: 'text-amber-400' };
    return null;
  })();

  const validate = (): string | null => {
    if (variant === 'aadhaar' && number && digits(number, 12).length !== 12) return 'Aadhaar must be 12 digits.';
    if (variant === 'aadhaar' && mobile && mobile.length !== 10) return 'Mobile number must be 10 digits.';
    if (variant === 'pan' && number && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(number)) return 'PAN looks like ABCDE1234F.';
    if (variant === 'bank_account' && ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return 'IFSC looks like HDFC0001234.';
    return null;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const nextDetails: Record<string, string> = { ...record?.details };
      const setDetail = (key: string, value: string) => {
        if (value.trim()) nextDetails[key] = value.trim();
        else delete nextDetails[key];
      };

      // Start from the stored record and change only what this document type shows.
      const saved: HouseholdRecord = {
        ...record,
        id: record?.id ?? newId('rec'),
        ownerId,
        category,
        subType,
        title: '',
        createdAt: record?.createdAt ?? now,
        updatedAt: now,
      };

      if (variant === 'aadhaar') {
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('nameOnDoc', nameOnDoc);
        setDetail('linkedMobile', mobile);
      } else if (variant === 'pan') {
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('nameOnDoc', nameOnDoc);
        setDetail('fatherName', fatherName);
      } else if (variant === 'passport') {
        saved.accountOrPolicyNumber = number || undefined;
        saved.expiryDate = expiry || undefined;
        setDetail('placeOfIssue', placeOfIssue);
        setDetail('issueDate', issueDate);
      } else if (variant === 'bank_account') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('ifsc', ifsc);
      } else if (variant === 'insurance') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = expiry || undefined;
      } else {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = expiry || undefined;
      }

      if (variant === 'bank_account' || variant === 'insurance') {
        // Nominee is typed (or picked) as a name: naming one marks it registered; clearing it removes a stale "registered".
        const name = nomineeName.trim();
        saved.nomineeName = name || undefined;
        saved.nomineeStatus = name ? 'registered' : record?.nomineeStatus === 'registered' ? undefined : record?.nomineeStatus;
      } else if (variant === 'generic') {
        saved.nomineeStatus = nomineeStatus || undefined;
        saved.nomineeName = nomineeStatus === 'registered' ? nomineeName.trim() || undefined : undefined;
      }

      // Keep a hand-written title; otherwise (new record, or one that was auto-titled) regenerate it from the current values.
      const originalAuto = record
        ? autoTitle(variantOf(record.subType), record.subType, record.institutionOrIssuer ?? '', ownerNameOf(record.ownerId))
        : '';
      const generated = autoTitle(variant, subType, saved.institutionOrIssuer ?? '', ownerName);
      saved.title =
        variant === 'generic' && title.trim()
          ? title.trim()
          : record && record.title !== originalAuto && variant !== 'generic'
            ? record.title
            : generated;

      saved.notes = notes.trim() || undefined;
      saved.attachments = attachments.length > 0 ? attachments : undefined;
      saved.details = Object.keys(nextDetails).length > 0 ? nextDetails : undefined;

      await db.household_records.put(saved);
      onSaved(saved);
    } catch {
      setError('Could not save. Please try again.');
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!record || !window.confirm(`Delete "${record.title}"? This cannot be undone.`)) return;
    await db.household_records.delete(record.id);
    onDeleted();
  };

  const owners = [
    ...members.map((m) => ({ id: m.id, text: `${m.name} (member)` })),
    ...assets.map((a) => ({ id: a.id, text: `${a.name} (${a.type})` })),
  ];

  const nomineeField = (
    <>
      <Field id="rd-nominee" text="Nominee">
        <input
          id="rd-nominee"
          list="rd-nominee-members"
          value={nomineeName}
          onChange={(e) => setNomineeName(e.target.value)}
          className={input}
          placeholder="Type a name or pick a family member"
        />
      </Field>
      <datalist id="rd-nominee-members">
        {members.map((m) => (
          <option key={m.id} value={m.name} />
        ))}
      </datalist>
    </>
  );

  return (
    <form onSubmit={handleSubmit} className="flex max-h-[92vh] w-full flex-col overflow-hidden">
      <DrawerHeader variant={variant} title={headerTitleFor(variant, subType)} subtitle={headerSubtitleFor(variant, institution, category)}>
        <button type="button" onClick={onCancel} aria-label={isExisting ? 'Cancel edit' : 'Close'} className={CLOSE_BUTTON}>
          <X className="h-4 w-4" />
        </button>
      </DrawerHeader>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
          {error && (
            <p role="alert" className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-sm text-rose-400">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field id="rd-owner" text="Owner">
              <select id="rd-owner" value={ownerId} onChange={(e) => changeOwner(e.target.value)} className={input}>
                {owners.map((o) => (
                  <option key={o.id} value={o.id} className="bg-zinc-900">
                    {o.text}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="rd-type" text="Document">
              <select id="rd-type" value={subType} onChange={(e) => changeSubType(e.target.value)} className={input}>
                {!currentListed && (
                  <option value={subType} className="bg-zinc-900">
                    {subTypeLabel(subType)}
                  </option>
                )}
                {groups.map((g) => (
                  <optgroup key={g.category} label={CATEGORY_LABELS[g.category]}>
                    {g.options.map((o) => (
                      <option key={o.value} value={o.value} className="bg-zinc-900">
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
          </div>

          {(() => {
            switch (variant) {
              case 'aadhaar':
                return (
                  <>
                    <Field id="rd-number" text="Aadhaar Number">
                      <input
                        id="rd-number"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={14}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('aadhaar', e.target.value))}
                        className={`${input} font-mono tracking-wider`}
                        placeholder="1234 5678 9012"
                      />
                    </Field>
                    <Field id="rd-name" text="Full Name on Aadhaar">
                      <input
                        id="rd-name"
                        value={nameOnDoc}
                        onChange={(e) => {
                          setNameOnDoc(e.target.value);
                          setNameTouched(true);
                        }}
                        className={input}
                      />
                    </Field>
                    <Field id="rd-mobile" text="Linked Mobile Number">
                      <div className="flex">
                        <span className="flex h-12 items-center rounded-l-lg border border-r-0 border-zinc-800 bg-zinc-900 px-3 font-mono text-base text-zinc-300">+91</span>
                        <input
                          id="rd-mobile"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={mobile}
                          onChange={(e) => setMobile(digits(e.target.value, 10))}
                          className={`${input} rounded-l-none font-mono`}
                          placeholder="10-digit number"
                        />
                      </div>
                    </Field>
                  </>
                );
              case 'pan':
                return (
                  <>
                    <Field id="rd-number" text="PAN Number">
                      <input
                        id="rd-number"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={10}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('pan', e.target.value))}
                        className={`${input} font-mono uppercase tracking-wider`}
                        placeholder="ABCDE1234F"
                      />
                    </Field>
                    <Field id="rd-name" text="Full Name on PAN">
                      <input
                        id="rd-name"
                        value={nameOnDoc}
                        onChange={(e) => {
                          setNameOnDoc(e.target.value);
                          setNameTouched(true);
                        }}
                        className={input}
                      />
                    </Field>
                    <Field id="rd-father" text="Father's Name">
                      <input id="rd-father" value={fatherName} onChange={(e) => setFatherName(e.target.value)} className={input} />
                    </Field>
                  </>
                );
              case 'passport':
                return (
                  <>
                    <Field id="rd-number" text="Passport Number">
                      <input
                        id="rd-number"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={8}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('passport', e.target.value))}
                        className={`${input} font-mono uppercase tracking-wider`}
                        placeholder="A1234567"
                      />
                    </Field>
                    <Field id="rd-place" text="Place of Issue">
                      <input id="rd-place" value={placeOfIssue} onChange={(e) => setPlaceOfIssue(e.target.value)} className={input} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-issue" text="Date of Issue">
                        <input id="rd-issue" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={input} />
                      </Field>
                      <Field id="rd-expiry" text="Date of Expiry">
                        <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
                      </Field>
                    </div>
                    {passportWarning && <p className={`font-mono text-[11px] ${passportWarning.tone}`}>{passportWarning.text}</p>}
                  </>
                );
              case 'bank_account': {
                const otherActive = bankOther;
                return (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <span className={label}>Bank</span>
                      <div className="flex flex-wrap gap-2">
                        {BANKS.map((b) => (
                          <button
                            key={b.pill}
                            type="button"
                            onClick={() => {
                              setInstitution(b.name);
                              setBankOther(false);
                            }}
                            className={`h-11 rounded-full border px-4 font-mono text-xs font-bold touch-manipulation ${
                              !bankOther && institution === b.name ? 'border-blue-500 bg-blue-950/50 text-blue-300' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                            }`}
                          >
                            {b.pill}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            if (BANKS.some((b) => b.name === institution)) setInstitution('');
                            setBankOther(true);
                          }}
                          className={`h-11 rounded-full border px-4 font-mono text-xs font-bold touch-manipulation ${
                            otherActive ? 'border-blue-500 bg-blue-950/50 text-blue-300' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          Other
                        </button>
                      </div>
                      {otherActive && (
                        <input
                          aria-label="Bank name"
                          value={institution}
                          onChange={(e) => setInstitution(e.target.value)}
                          className={input}
                          placeholder="Bank name"
                        />
                      )}
                    </div>
                    <Field id="rd-number" text="Account Number">
                      <input
                        id="rd-number"
                        inputMode="numeric"
                        autoComplete="off"
                        value={number}
                        onChange={(e) => setNumber(formatNumber('bank_account', e.target.value))}
                        className={`${input} font-mono`}
                      />
                    </Field>
                    <Field id="rd-ifsc" text="IFSC Code">
                      <input
                        id="rd-ifsc"
                        autoCapitalize="characters"
                        maxLength={11}
                        value={ifsc}
                        onChange={(e) => setIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        className={`${input} font-mono uppercase`}
                        placeholder="HDFC0001234"
                      />
                    </Field>
                    {nomineeField}
                  </>
                );
              }
              case 'insurance':
                return (
                  <>
                    <Field id="rd-insurer" text="Insurer / Company">
                      <input id="rd-insurer" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} placeholder="e.g. Star Health, HDFC Life" />
                    </Field>
                    <Field id="rd-number" text="Policy Number">
                      <input id="rd-number" value={number} onChange={(e) => setNumber(e.target.value)} className={`${input} font-mono`} />
                    </Field>
                    <Field id="rd-expiry" text="Renewal / Expiry Date">
                      <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
                    </Field>
                    {nomineeField}
                  </>
                );
              default:
                return (
                  <>
                    <Field id="rd-title" text="Title (optional)">
                      <input
                        id="rd-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className={input}
                        placeholder={autoTitle('generic', subType, institution, ownerName)}
                      />
                    </Field>
                    <Field id="rd-institution" text="Institution / Issuer">
                      <input id="rd-institution" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-number" text="Number">
                        <input id="rd-number" value={number} onChange={(e) => setNumber(e.target.value)} className={`${input} font-mono`} />
                      </Field>
                      <Field id="rd-expiry" text="Expiry Date">
                        <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-nominee-status" text="Nominee Status">
                        <select id="rd-nominee-status" value={nomineeStatus} onChange={(e) => setNomineeStatus(e.target.value as NomineeStatus | '')} className={input}>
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
                      </Field>
                      {nomineeStatus === 'registered' && (
                        <Field id="rd-nominee-name" text="Nominee Name">
                          <input id="rd-nominee-name" value={nomineeName} onChange={(e) => setNomineeName(e.target.value)} className={input} />
                        </Field>
                      )}
                    </div>
                  </>
                );
            }
          })()}

          <details className="rounded-lg border border-zinc-800">
            <summary className="flex min-h-11 cursor-pointer select-none items-center px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400 touch-manipulation">
              Notes &amp; document photos
            </summary>
            <div className="flex flex-col gap-3 p-3 pt-1">
              <Field id="rd-notes" text="Notes">
                <textarea
                  id="rd-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base text-white focus:border-amber-500 focus:outline-none"
                />
              </Field>
              {legacyAttachments.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className={label}>From the original document</span>
                  <AttachmentGallery attachments={legacyAttachments} title={record?.title ?? 'Original document'} />
                </div>
              )}
              <AttachmentField
                attachments={attachments}
                onAdd={(blobs) => setAttachments((prev) => [...prev, ...blobs])}
                onRemove={(index) => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                hint="Photos are compressed on this device; PDFs are stored as-is."
              />
            </div>
          </details>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-800 bg-zinc-950 p-3 pb-safe">
          {isExisting && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={isSaving}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-rose-500/40 text-sm font-semibold text-rose-400 active:bg-rose-950/50 touch-manipulation"
            >
              <Trash2 className="h-4 w-4" /> Delete Record
            </button>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSaving}
              className="h-12 flex-1 rounded-lg px-4 text-sm font-semibold text-zinc-400 active:bg-zinc-900 touch-manipulation"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className={`h-12 flex-[2] rounded-lg px-4 text-sm font-bold disabled:opacity-60 touch-manipulation ${style.button}`}
            >
              {isSaving ? 'Saving…' : isExisting ? 'Save Changes' : 'Save Record'}
            </button>
          </div>
        </div>
      </form>
  );
};

// --- Read-first detail sheet ---------------------------------------------------

const PRIMARY_LABEL: Record<Variant, string> = {
  aadhaar: 'Aadhaar Number',
  pan: 'PAN Number',
  passport: 'Passport Number',
  bank_account: 'Account Number',
  insurance: 'Policy Number',
  generic: 'Number',
};

const NOMINEE_TEXT: Record<NomineeStatus, string> = { registered: 'Registered', missing: 'Missing', na: 'Not applicable' };

interface DetailRow {
  label: string;
  value: string;
  badge?: boolean;
}

/** The secondary label / value pairs for a record, only for fields it actually has. */
function detailRows(record: HouseholdRecord, variant: Variant, ownerName: string): DetailRow[] {
  const d = record.details ?? {};
  const rows: DetailRow[] = [];
  const add = (rowLabel: string, value: string | undefined, badge = false) => {
    if (value && value.trim()) rows.push({ label: rowLabel, value: value.trim(), badge });
  };
  const nominee = record.nomineeName || (record.nomineeStatus ? NOMINEE_TEXT[record.nomineeStatus] : '');

  add('Owner', ownerName);
  switch (variant) {
    case 'aadhaar':
      add('Full Name', d.nameOnDoc);
      add('Linked Mobile', d.linkedMobile ? `+91 ${d.linkedMobile}` : '');
      break;
    case 'pan':
      add('Full Name', d.nameOnDoc);
      add("Father's Name", d.fatherName);
      break;
    case 'passport':
      add('Place of Issue', d.placeOfIssue);
      add('Date of Issue', d.issueDate);
      add('Date of Expiry', record.expiryDate, true);
      break;
    case 'bank_account':
      add('Bank', record.institutionOrIssuer);
      add('IFSC Code', d.ifsc);
      add('Nominee', nominee);
      break;
    case 'insurance':
      add('Insurer', record.institutionOrIssuer);
      add('Renewal / Expiry', record.expiryDate, true);
      add('Nominee', nominee);
      break;
    default:
      add('Issuer', record.institutionOrIssuer);
      add('Expiry', record.expiryDate, true);
      add('Nominee', nominee);
  }
  add('Filed under', `${CATEGORY_LABELS[record.category]} · ${subTypeLabel(record.subType)}`);
  add('Notes', record.notes);
  return rows;
}

function extensionOf(blob: Blob): string {
  return blob.type === 'application/pdf' ? 'pdf' : (blob.type.split('/')[1] ?? 'bin').replace('jpeg', 'jpg');
}

/** Thumbnails (tap for the full-size preview) with an Open and a Download action for each file. */
function AttachmentCard({ blobs, title }: { blobs: Blob[]; title: string }) {
  const urls = useObjectUrls(blobs);
  if (blobs.length === 0) return null;
  const action =
    'flex h-10 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:text-white touch-manipulation';
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">Attached documents</span>
      <AttachmentGallery attachments={blobs} title={title} />
      <div className="flex flex-col gap-1.5">
        {blobs.map((blob, index) => (
          <div key={index} className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-zinc-400">
              {blob.type === 'application/pdf' ? 'PDF' : 'Photo'} {index + 1}
            </span>
            {urls[index] && (
              <span className="flex gap-1.5">
                <a href={urls[index]} target="_blank" rel="noopener noreferrer" className={action}>
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
                <a href={urls[index]} download={`${title}-${index + 1}.${extensionOf(blob)}`} className={action}>
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface DetailSheetProps {
  record: HouseholdRecord;
  members: HouseholdMember[];
  assets: HouseholdAsset[];
  onEdit: () => void;
  onClose: () => void;
}

/** What opening an existing record shows: the identifier up front with a Copy button, then the details. No inputs, so no keyboard. */
function DetailSheet({ record, members, assets, onEdit, onClose }: DetailSheetProps) {
  const variant = variantOf(record.subType);
  const style = STYLES[variant];
  const ownerName = members.find((m) => m.id === record.ownerId)?.name ?? assets.find((a) => a.id === record.ownerId)?.name ?? '';
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const legacyDoc = useLiveQuery(
    async () => (record.legacyDocumentId ? ((await db.documents.get(Number(record.legacyDocumentId))) ?? null) : null),
    [record.legacyDocumentId],
    null,
  );
  const blobs = [...(legacyDoc ? getAttachments(legacyDoc) : []), ...(record.attachments ?? [])];

  const number = record.accountOrPolicyNumber ?? '';
  const display = formatNumber(variant, number);
  const rows = detailRows(record, variant, ownerName);

  const copy = async () => {
    try {
      // The raw number: no grouping spaces, so it pastes cleanly into a form.
      await navigator.clipboard.writeText(number.replace(/\s+/g, ''));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <div className="flex max-h-[92vh] w-full flex-col overflow-hidden">
      <DrawerHeader
        variant={variant}
        title={headerTitleFor(variant, record.subType)}
        subtitle={headerSubtitleFor(variant, record.institutionOrIssuer ?? '', record.category)}
      >
        <button
          type="button"
          onClick={onEdit}
          className="flex h-8 items-center gap-1 rounded bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:text-white touch-manipulation"
        >
          <Pencil className="h-3 w-3" /> Edit
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className={CLOSE_BUTTON}>
          <X className="h-4 w-4" />
        </button>
      </DrawerHeader>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{PRIMARY_LABEL[variant]}</span>
          <div className="mt-1 flex items-center justify-between gap-3">
            {number ? (
              <span className="min-w-0 break-all font-mono text-2xl font-bold tracking-wider text-zinc-100">{display}</span>
            ) : (
              <span className="font-mono text-sm text-zinc-500">[ NO NUMBER ON FILE ]</span>
            )}
            {number && (
              <button
                type="button"
                onClick={copy}
                className={`flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-sm font-bold touch-manipulation ${
                  copyState === 'copied'
                    ? 'border-emerald-500 bg-emerald-950/50 text-emerald-300'
                    : copyState === 'failed'
                      ? 'border-rose-500 bg-rose-950/50 text-rose-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-100 hover:text-white'
                }`}
              >
                {copyState === 'copied' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copyState === 'copied' ? 'Copied!' : copyState === 'failed' ? 'Copy failed' : 'Copy'}
              </button>
            )}
          </div>
        </div>

        {rows.map((row) => (
          <div key={row.label} className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{row.label}</span>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="min-w-0 whitespace-pre-wrap break-words text-base text-zinc-100">{row.value}</span>
              {row.badge && <ExpiryBadge expiryDate={row.value} />}
            </div>
          </div>
        ))}

        <AttachmentCard blobs={blobs} title={record.title} />
      </div>

      <div className="shrink-0 border-t border-zinc-800 bg-zinc-950 p-3 pb-safe">
        <button type="button" onClick={onClose} className={`h-12 w-full rounded-lg px-4 text-sm font-bold touch-manipulation ${style.button}`}>
          Done
        </button>
      </div>
    </div>
  );
}

/**
 * Bottom sheet for household records. An existing record opens read-first, as a detail sheet; Edit switches to
 * the form. A new record goes straight to the form. Saving an existing record returns to the (updated) detail sheet.
 */
export const RecordDrawer: React.FC<RecordDrawerProps> = ({ record, defaults, members, assets, onClose }) => {
  // The record as last saved: the prop is a snapshot from when the drawer opened.
  const [current, setCurrent] = useState(record);
  const [isEditing, setIsEditing] = useState(record === undefined);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={current ? (isEditing ? 'Edit record' : 'Record details') : 'Add record'}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col overflow-hidden border-t border-zinc-800 bg-zinc-950 sm:rounded-lg sm:border"
      >
        {current && !isEditing ? (
          <DetailSheet record={current} members={members} assets={assets} onEdit={() => setIsEditing(true)} onClose={onClose} />
        ) : (
          <EditForm
            // Re-mount on every entry to edit mode so a cancelled edit never leaves stale input behind.
            key={current ? `edit-${current.updatedAt}` : 'new'}
            record={current}
            defaults={defaults}
            members={members}
            assets={assets}
            onCancel={() => (current ? setIsEditing(false) : onClose())}
            onSaved={(saved) => {
              if (current) {
                setCurrent(saved);
                setIsEditing(false);
              } else {
                onClose();
              }
            }}
            onDeleted={onClose}
          />
        )}
      </div>
    </div>
  );
};
