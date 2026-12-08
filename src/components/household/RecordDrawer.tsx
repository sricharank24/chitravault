import React, { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookUser, CalendarPlus, Car, Coins, Check, Loader2, Phone, Copy, Download, ExternalLink, FileText, Fingerprint, IdCard, Landmark, Pencil, ShieldCheck, Trash2, TrendingUp, X } from 'lucide-react';
import { db } from '../../db';
import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord, NomineeStatus } from '../../types/household';
import { AttachmentField } from '../attachments/AttachmentField';
import { AttachmentGallery } from '../attachments/AttachmentGallery';
import { getAttachments, useObjectUrls } from '../../utils/attachments';
import { ExpiryBadge } from '../documents/ExpiryBadge';
import { addMonthsIso, todayIso } from '../../utils/cadenceDates';
import { disposeOcrWorker, isScannableImage, scanIdImage } from '../../utils/ocrWorker';
import { formatIndianCompact, formatIndianWords, groupIndian } from '../../utils/indianCurrency';
import { extractPhoneNumbers, toTelHref } from '../../utils/phone';
import { MASK, usePrivacyMask } from '../../utils/privacyMode';
import { useBackLayer } from '../../utils/backNavigation';
import { scopedNewId } from '../../utils/spaceIds';
import { sourceVaultIdOf } from '../../utils/vaultSpace';
import { isPrivateRecord, isSharedWithTrusted, useLensAccess } from '../../utils/personaLens';
import { FeatureHintBanner } from '../common/FeatureHintBanner';
import { downloadIcs } from '../../utils/ics';
import { categoriesForOwner, CATEGORY_LABELS, ownerKindOfId, SUBTYPES } from './householdConfig';

interface RecordDrawerProps {
  /** Present when viewing / editing an existing record. */
  record?: HouseholdRecord;
  /** Seeds a new record (owner is required; category / subType are optional pre-selections). */
  defaults?: { ownerId: string; category?: HouseholdCategory; subType?: string };
  members: HouseholdMember[];
  assets: HouseholdAsset[];
  /** The member whose page the record was opened from: their own TPA id is highlighted on a floater policy. */
  viewerId?: string;
  onClose: () => void;
}

type Variant = 'aadhaar' | 'pan' | 'passport' | 'voter_id' | 'demat' | 'rc' | 'bank_account' | 'insurance' | 'bullion' | 'generic';

/** Document types whose card photo is read on-device to fill in fields. */
type ScanKind = 'aadhaar' | 'pan' | 'rc';

const DEPOSITORIES = ['CDSL', 'NSDL'] as const;
const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'];

const INSURANCE_SUBTYPES = ['mediclaim', 'term_life', 'employer_life', 'cashless_card', 'insurance', 'vehicle_insurance', 'motor_insurance'];

function variantOf(subType: string): Variant {
  if (subType === 'aadhaar' || subType === 'pan' || subType === 'passport' || subType === 'voter_id' || subType === 'demat' || subType === 'rc') return subType;
  if (subType === 'savings_account') return 'bank_account';
  if (subType === 'bullion') return 'bullion';
  return INSURANCE_SUBTYPES.includes(subType) ? 'insurance' : 'generic';
}

/** Term / life cover (as opposed to a health or vehicle policy): it carries the extra sum assured, premium and term fields. */
const isLifePolicy = (variant: Variant, category: HouseholdCategory, subType: string) =>
  variant === 'insurance' && (category === 'life' || subType === 'term_life' || subType === 'employer_life');

/** A health policy (as opposed to life or vehicle cover): it carries plan type, covered members, sum insured and TPA. */
const isHealthPolicy = (variant: Variant, category: HouseholdCategory) => variant === 'insurance' && category === 'health';

type PlanType = 'floater' | 'individual';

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
  aadhaar: { edge: 'border-l-amber-500', icon: 'text-amber-400 bg-amber-500/10', tag: 'text-amber-400', tagText: 'Aadhaar Card', Icon: Fingerprint, button: 'btn-gold' },
  pan: { edge: 'border-l-cyan-400', icon: 'text-cyan-400 bg-cyan-500/10', tag: 'text-cyan-400', tagText: 'PAN Card', Icon: IdCard, button: 'btn-gold' },
  passport: { edge: 'border-l-yellow-400', icon: 'text-yellow-400 bg-yellow-500/10', tag: 'text-yellow-400', tagText: 'Passport', Icon: BookUser, button: 'btn-gold' },
  voter_id: { edge: 'border-l-orange-400', icon: 'text-orange-400 bg-orange-500/10', tag: 'text-orange-400', tagText: 'Voter ID (EPIC)', Icon: IdCard, button: 'btn-gold' },
  demat: { edge: 'border-l-violet-400', icon: 'text-violet-400 bg-violet-500/10', tag: 'text-violet-400', tagText: 'Demat Account', Icon: TrendingUp, button: 'btn-gold' },
  rc: { edge: 'border-l-sky-400', icon: 'text-sky-400 bg-sky-500/10', tag: 'text-sky-400', tagText: 'Vehicle RC', Icon: Car, button: 'btn-gold' },
  bank_account: { edge: 'border-l-blue-400', icon: 'text-blue-400 bg-blue-500/10', tag: 'text-blue-400', tagText: 'Bank Account', Icon: Landmark, button: 'btn-gold' },
  insurance: { edge: 'border-l-emerald-400', icon: 'text-emerald-400 bg-emerald-500/10', tag: 'text-emerald-400', tagText: 'Insurance Policy', Icon: ShieldCheck, button: 'btn-gold' },
  bullion: { edge: 'border-l-yellow-500', icon: 'text-yellow-300 bg-yellow-500/10', tag: 'text-yellow-300', tagText: 'Gold & Silver Bullion', Icon: Coins, button: 'btn-gold' },
  generic: { edge: 'border-l-zinc-500', icon: 'text-zinc-300 bg-zinc-500/10', tag: 'text-zinc-300', tagText: '', Icon: FileText, button: 'btn-gold' },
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
    case 'bullion':
      return raw.toUpperCase().slice(0, 40);
    case 'voter_id':
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    case 'demat':
      // CDSL: 16 digits; NSDL: "IN" + 14 digits. Either way 16 letters / digits.
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    case 'rc':
      return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    default:
      return raw;
  }
}

type Details = NonNullable<HouseholdRecord['details']>;

/** The text-valued entries of a record's details (everything except list values such as covered_members). */
function textDetails(details: HouseholdRecord['details']): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(details ?? {})) if (typeof value === 'string') out[key] = value;
  return out;
}

/** Ids of the members a health policy covers, tolerating records that never had the field. */
function coveredIdsOf(details: HouseholdRecord['details']): string[] {
  const value = (details ?? {}).covered_members;
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

const isIndividualPlanOf = (record: HouseholdRecord) => record.details?.plan_type === 'individual';

/** Each covered member's own TPA / beneficiary id on a floater policy (member id → id). */
function memberTpaIdsOf(details: HouseholdRecord['details']): Record<string, string> {
  const value = (details ?? {}).member_tpa_ids;
  const out: Record<string, string> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, tpaId] of Object.entries(value)) if (typeof tpaId === 'string' && tpaId.trim()) out[id] = tpaId.trim();
  }
  return out;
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
    case 'voter_id':
      return `Voter ID${suffix}`;
    case 'demat':
      return `${org ? `${org} ` : ''}Demat${suffix}`;
    case 'bank_account':
      return `${org ? `${org} ` : ''}Account${suffix}`;
    case 'bullion':
      return `Gold & Silver Bullion${suffix}`;
    case 'insurance':
      return `${org ? `${org} ` : ''}Insurance${suffix}`;
    default:
      return `${subTypeLabel(subType)}${suffix}`;
  }
}

/** Numeric input with a fixed ₹ prefix, matching the +91 mobile field. */
function RupeeInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <div className="flex">
      <span className="flex h-12 items-center rounded-l-lg border border-r-0 border-zinc-800 bg-zinc-900 px-3 font-mono text-base text-zinc-300">₹</span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${input} rounded-l-none font-mono`}
        placeholder={placeholder}
      />
    </div>
  );
}

/** Compact labelled switch: one short word, the long explanation lives in Settings → Access & Sharing Guide. */
function ToggleSwitch({ label: text, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex h-11 items-center justify-between gap-2 rounded-lg border px-3 touch-manipulation disabled:opacity-40 ${
        checked ? 'border-cyan-400 bg-cyan-950/40 text-cyan-300' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
      }`}
    >
      <span className="font-mono text-xs font-bold">{text}</span>
      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? 'bg-cyan-400' : 'bg-zinc-700'}`} aria-hidden="true">
        <span className={`h-4 w-4 rounded-full bg-zinc-950 transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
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
  if (variant === 'voter_id') return 'Election Commission of India';
  if (variant === 'bank_account' || variant === 'insurance' || variant === 'demat') {
    return institution.trim() || (variant === 'bank_account' ? 'Choose a bank' : variant === 'demat' ? 'Enter the broker' : 'Enter the insurer');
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
  const details = textDetails(record?.details);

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
  const [planType, setPlanType] = useState<PlanType>(details.plan_type === 'individual' ? 'individual' : 'floater');
  const [covered, setCovered] = useState<string[]>(() => {
    const stored = coveredIdsOf(record?.details);
    return stored.length > 0 ? stored : [record?.ownerId ?? firstOwner];
  });
  // Until the user picks members, the covered member simply follows the owner.
  const [coveredTouched, setCoveredTouched] = useState(coveredIdsOf(record?.details).length > 0);
  const [memberTpaIds, setMemberTpaIds] = useState<Record<string, string>>(() => memberTpaIdsOf(record?.details));
  const [sumInsured, setSumInsured] = useState(digits(details.sum_insured ?? '', 12));
  const [tpa, setTpa] = useState(details.tpa ?? '');
  const [tollFree, setTollFree] = useState(details.toll_free ?? '');
  const [sumAssured, setSumAssured] = useState(digits(details.sum_assured ?? '', 12));
  const [annualPremium, setAnnualPremium] = useState(digits(details.annual_premium ?? '', 9));
  const [policyTerm, setPolicyTerm] = useState(details.policy_term ?? '');
  const [metal, setMetal] = useState(details.metal ?? 'Gold');
  const [metalForm, setMetalForm] = useState(details.form ?? 'Coin');
  const [netWeight, setNetWeight] = useState(details.net_weight_g ?? '');
  const [purchaseDate, setPurchaseDate] = useState(details.purchase_date ?? '');
  const [invoiceAmount, setInvoiceAmount] = useState(digits(details.invoice_amount ?? '', 12));
  const [storageLocation, setStorageLocation] = useState(details.storage_location ?? '');
  const [isPrivate, setIsPrivate] = useState(record ? isPrivateRecord(record) : false);
  const [shareTrusted, setShareTrusted] = useState(record ? isSharedWithTrusted(record) : false);
  const { canWrite, space } = useLensAccess();
  // Track F2: in a paired vault a Co-Owner may delete only records they created there as device-only Private.
  const canDelete = canWrite && (space.kind === 'local' || (space.role === 'co_owner' && record !== undefined && isPrivateRecord(record)));
  const [electorName, setElectorName] = useState(details.elector_name ?? '');
  const [constituency, setConstituency] = useState(details.constituency ?? '');
  const [partSerial, setPartSerial] = useState(details.part_serial ?? '');
  const [depository, setDepository] = useState(details.depository ?? '');
  const [clientCode, setClientCode] = useState(details.client_code ?? '');
  const [settlementBank, setSettlementBank] = useState(details.settlement_bank ?? '');
  const [chassis, setChassis] = useState(details.chassis_number ?? '');
  const [fuel, setFuel] = useState(details.fuel_type ?? '');
  const [nomineeStatus, setNomineeStatus] = useState<NomineeStatus | ''>(record?.nomineeStatus ?? '');
  const [title, setTitle] = useState(() =>
    record && record.title !== autoTitle(initialVariant, record.subType, record.institutionOrIssuer ?? '', ownerNameOf(record.ownerId)) ? record.title : '',
  );
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [attachments, setAttachments] = useState<Blob[]>(record?.attachments ?? []);
  // Reading the card photo on-device: idle → scanning → detected (number filled, or already matching) | suggest (differs from what was typed).
  // Raw OCR text of the last scan (null until a scan has run), so a field hidden by glare can still be copied by hand.
  const [scanText, setScanText] = useState<string | null>(null);
  const [scan, setScan] = useState<{ state: 'idle' | 'scanning' | 'detected' | 'suggest'; progress: number; value?: string }>({
    state: 'idle',
    progress: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const variant = variantOf(subType);
  const style = STYLES[variant];
  const ownerName = ownerNameOf(ownerId);

  // Latest values for the async scan callback, which would otherwise see stale state.
  const latest = useRef({ variant, number, chassis, fuel, expiry });
  useEffect(() => {
    latest.current = { variant, number, chassis, fuel, expiry };
  });
  const scanId = useRef(0);
  const scanVariant = variant === 'aadhaar' || variant === 'pan' || variant === 'rc';

  // Release the OCR worker's memory when the form goes away.
  useEffect(() => () => disposeOcrWorker(), []);

  const runScan = async (file: File, kind: ScanKind) => {
    const id = ++scanId.current;
    setScan({ state: 'scanning', progress: 0 });
    try {
      const result = await scanIdImage(file, (progress) =>
        setScan((prev) => (prev.state === 'scanning' ? { ...prev, progress } : prev)),
      );
      // The user may have moved on (changed document type, or scanned another photo) while this ran.
      if (id !== scanId.current || latest.current.variant !== kind) return;
      setScanText(result.rawText);
      if (kind === 'rc') {
        // Fill only what is still empty: never overwrite what the user typed.
        const { registrationNumber, chassisNumber, fuelType, validUpto } = result.rc;
        const cur = latest.current;
        let filled = false;
        if (registrationNumber && !cur.number) {
          setNumber(registrationNumber);
          filled = true;
        }
        if (chassisNumber && !cur.chassis) {
          setChassis(chassisNumber);
          filled = true;
        }
        if (fuelType && !cur.fuel) {
          setFuel(fuelType);
          filled = true;
        }
        if (validUpto && !cur.expiry) {
          setExpiry(validUpto);
          filled = true;
        }
        return setScan(filled ? { state: 'detected', progress: 1 } : { state: 'idle', progress: 0 });
      }
      const found = kind === 'aadhaar' ? result.aadhaar : result.pan;
      if (!found) return setScan({ state: 'idle', progress: 0 }); // no match: stay quiet, they can type it
      const typed = latest.current.number;
      if (!typed) {
        setNumber(found);
        setScan({ state: 'detected', progress: 1, value: found });
      } else if (typed.replace(/\s+/g, '') === found.replace(/\s+/g, '')) {
        setScan({ state: 'detected', progress: 1, value: found });
      } else {
        // Never overwrite what the user typed: offer the detected number instead.
        setScan({ state: 'suggest', progress: 1, value: found });
      }
    } catch {
      if (id === scanId.current) setScan({ state: 'idle', progress: 0 }); // OCR trouble is not the user's problem
    }
  };

  const handleAttachmentsAdded = (blobs: Blob[], firstImage?: File) => {
    setAttachments((prev) => [...prev, ...blobs]);
    // Only photos (jpeg / png / webp) are read; PDFs and other types are skipped without comment.
    if ((variant === 'aadhaar' || variant === 'pan' || variant === 'rc') && firstImage && isScannableImage(firstImage)) void runScan(firstImage, variant);
  };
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
    scanId.current++; // a scan still running for the old document type is discarded
    setScan({ state: 'idle', progress: 0 });
    setScanText(null);
    setSubType(value);
    setCategory(categoryOfSubType(value, category));
    setNumber((prev) => formatNumber(variantOf(value), prev));
  };

  const changeOwner = (next: string) => {
    setOwnerId(next);
    if (!nameTouched) setNameOnDoc(ownerNameOf(next));
    if (!coveredTouched) setCovered([next]);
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
    if (variant === 'demat' && number) {
      if (number.length !== 16) return 'BO ID must be 16 characters.';
      if (depository === 'CDSL' && !/^\d{16}$/.test(number)) return 'A CDSL BO ID is 16 digits.';
    }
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
      const nextDetails: Details = { ...record?.details };
      const setDetail = (key: string, value: string) => {
        if (value.trim()) nextDetails[key] = value.trim();
        else delete nextDetails[key];
      };

      // Start from the stored record and change only what this document type shows.
      const saved: HouseholdRecord = {
        ...record,
        id: record?.id ?? scopedNewId(space, 'rec'),
        // New records belong to the space they are created in; existing ones keep theirs.
        sourceVaultId: record ? record.sourceVaultId : sourceVaultIdOf(space),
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
      } else if (variant === 'voter_id') {
        // Expiry and nominee don't apply to a voter ID: those fields are left exactly as stored.
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('elector_name', electorName);
        setDetail('constituency', constituency);
        setDetail('part_serial', partSerial);
      } else if (variant === 'demat') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('depository', depository);
        setDetail('client_code', clientCode);
        setDetail('settlement_bank', settlementBank);
      } else if (variant === 'rc') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number || undefined;
        saved.expiryDate = expiry || undefined;
        setDetail('chassis_number', chassis);
        setDetail('fuel_type', fuel);
      } else if (variant === 'bullion') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        setDetail('metal', metal);
        setDetail('form', metalForm);
        setDetail('net_weight_g', netWeight);
        setDetail('purchase_date', purchaseDate);
        setDetail('invoice_amount', invoiceAmount);
        setDetail('storage_location', storageLocation);
      } else if (variant === 'bank_account') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number || undefined;
        setDetail('ifsc', ifsc);
      } else if (variant === 'insurance') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = expiry || undefined;
        setDetail('toll_free', tollFree);
        if (isLifePolicy(variant, category, subType)) {
          setDetail('sum_assured', sumAssured);
          setDetail('annual_premium', annualPremium);
          setDetail('policy_term', policyTerm);
        }
        if (isHealthPolicy(variant, category)) {
          nextDetails.plan_type = planType;
          setDetail('sum_insured', sumInsured);
          setDetail('tpa', tpa);
          // Only people who still exist: a deleted member's id shouldn't linger in the policy.
          const ids = covered.filter((id) => members.some((m) => m.id === id));
          if (ids.length > 0) nextDetails.covered_members = planType === 'individual' ? ids.slice(0, 1) : ids;
          else delete nextDetails.covered_members;
          // Per-member ids only make sense for a floater, and only for members still on the policy.
          const tpaIds: Record<string, string> = {};
          if (planType === 'floater') {
            for (const id of ids) if (memberTpaIds[id]?.trim()) tpaIds[id] = memberTpaIds[id].trim();
          }
          if (Object.keys(tpaIds).length > 0) nextDetails.member_tpa_ids = tpaIds;
          else delete nextDetails.member_tpa_ids;
        }
      } else {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = expiry || undefined;
      }

      if (variant === 'bank_account' || variant === 'insurance' || variant === 'demat') {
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

      // Flags are stored only when on. The legacy `visibility` tier is dropped: its meaning is carried by the flags now.
      saved.isPrivate = isPrivate || undefined;
      saved.shareWithTrusted = shareTrusted && !isPrivate ? true : undefined;
      saved.visibility = undefined;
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
  // A record whose owner was removed keeps its (now unknown) owner until the user picks a new one.
  if (!owners.some((o) => o.id === ownerId)) owners.unshift({ id: ownerId, text: 'Unassigned' });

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

          <FeatureHintBanner id="private_trusted">Private stays on this device only. Trusted lets your read-only emergency viewer see this record. Co-Owners see everything not Private.</FeatureHintBanner>
          <div className="grid grid-cols-2 gap-2">
            <ToggleSwitch label="Private" checked={isPrivate} onChange={(next) => {
              setIsPrivate(next);
              if (next) setShareTrusted(false);
            }} />
            <ToggleSwitch label="Trusted" checked={shareTrusted && !isPrivate} disabled={isPrivate} onChange={setShareTrusted} />
          </div>

          {scanVariant && (
            <div className="flex flex-col gap-2">
              <FeatureHintBanner id="attachments">Photos are compressed and kept on this device. They never sync to paired devices.</FeatureHintBanner>
              <AttachmentField
                attachments={attachments}
                onAdd={handleAttachmentsAdded}
                onRemove={(index) => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                hint="Add a photo of the card: it is read on this device (nothing is uploaded) to fill in the number."
              />
              {scan.state === 'scanning' && (
                <p role="status" className="flex items-center gap-2 font-mono text-xs text-zinc-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Scanning card details… {Math.round(scan.progress * 100)}%
                </p>
              )}
              {scan.state === 'detected' && (
                <span
                  role="status"
                  className="flex w-fit items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-300"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Card number detected
                </span>
              )}
              {scan.state === 'suggest' && scan.value && (
                <button
                  type="button"
                  onClick={() => {
                    setNumber(scan.value ?? '');
                    setScan({ state: 'detected', progress: 1, value: scan.value });
                  }}
                  className="flex min-h-11 w-fit items-center rounded-md border border-amber-500/50 bg-amber-950/30 px-3 py-1.5 font-mono text-xs font-bold text-amber-300 touch-manipulation"
                >
                  Detected: {scan.value} · Tap to use
                </button>
              )}
              {scanText !== null && (
                <details className="rounded-lg border border-zinc-800 bg-zinc-950/60">
                  <summary className="flex min-h-11 cursor-pointer select-none items-center px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400 touch-manipulation">
                    View Scanned Text
                  </summary>
                  <div className="flex flex-col gap-2 p-3 pt-1">
                    <textarea
                      readOnly
                      rows={6}
                      value={scanText.trim() || '(no text recognised)'}
                      aria-label="Scanned text"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(scanText).catch(() => undefined)}
                      className="flex h-10 w-fit items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 touch-manipulation"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy text
                    </button>
                  </div>
                </details>
              )}
            </div>
          )}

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
              case 'voter_id':
                return (
                  <>
                    <Field id="rd-number" text="EPIC Number">
                      <input
                        id="rd-number"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={10}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('voter_id', e.target.value))}
                        className={`${input} font-mono uppercase tracking-wider`}
                        placeholder="ABC1234567"
                      />
                    </Field>
                    <Field id="rd-elector" text="Elector's Name (as printed on card)">
                      <input id="rd-elector" value={electorName} onChange={(e) => setElectorName(e.target.value)} className={input} />
                    </Field>
                    <Field id="rd-constituency" text="Assembly Constituency">
                      <input id="rd-constituency" value={constituency} onChange={(e) => setConstituency(e.target.value)} className={input} placeholder="174 - Mahadevapura" />
                    </Field>
                    <Field id="rd-part-serial" text="Part & Serial Number">
                      <input id="rd-part-serial" value={partSerial} onChange={(e) => setPartSerial(e.target.value)} className={input} placeholder="Part 42 / Sl. 318" />
                    </Field>
                  </>
                );
              case 'demat':
                return (
                  <>
                    <Field id="rd-broker" text="Broker / Platform">
                      <input id="rd-broker" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} placeholder="e.g. Kotak Neo, Zerodha" />
                    </Field>
                    <Field id="rd-depository" text="Depository">
                      <select id="rd-depository" value={depository} onChange={(e) => setDepository(e.target.value)} className={input}>
                        <option value="" className="bg-zinc-900">
                          —
                        </option>
                        {DEPOSITORIES.map((d) => (
                          <option key={d} value={d} className="bg-zinc-900">
                            {d}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field id="rd-number" text="BO ID / Demat Number (16 characters)">
                      <input
                        id="rd-number"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={16}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('demat', e.target.value))}
                        className={`${input} font-mono uppercase tracking-wider`}
                        placeholder="1208160012345678"
                      />
                    </Field>
                    <Field id="rd-client-code" text="Trading Client Code">
                      <input id="rd-client-code" value={clientCode} onChange={(e) => setClientCode(e.target.value)} className={`${input} font-mono`} />
                    </Field>
                    <Field id="rd-settlement-bank" text="Linked Settlement Bank">
                      <input id="rd-settlement-bank" value={settlementBank} onChange={(e) => setSettlementBank(e.target.value)} className={input} placeholder="e.g. HDFC Bank" />
                    </Field>
                    {nomineeField}
                  </>
                );
              case 'bullion':
                return (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-metal" text="Metal">
                        <select id="rd-metal" value={metal} onChange={(e) => setMetal(e.target.value)} className={input}>
                          {['Gold', 'Silver'].map((m) => <option key={m} value={m} className="bg-zinc-900">{m}</option>)}
                        </select>
                      </Field>
                      <Field id="rd-form" text="Form">
                        <select id="rd-form" value={metalForm} onChange={(e) => setMetalForm(e.target.value)} className={input}>
                          {['Coin', 'Bar', 'Jewellery', 'Biscuit', 'Other'].map((m) => <option key={m} value={m} className="bg-zinc-900">{m}</option>)}
                        </select>
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-weight" text="Net Weight (g)">
                        <input id="rd-weight" inputMode="decimal" value={netWeight} onChange={(e) => setNetWeight(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))} className={`${input} font-mono`} placeholder="10.000" />
                      </Field>
                      <Field id="rd-purchase" text="Purchase Date">
                        <input id="rd-purchase" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <Field id="rd-number" text="Purity / HUID / Assay No.">
                      <input id="rd-number" autoCapitalize="characters" autoComplete="off" value={number} onChange={(e) => setNumber(formatNumber('bullion', e.target.value))} className={`${input} font-mono uppercase`} placeholder="22K · HUID AB12CD" />
                    </Field>
                    <Field id="rd-invoice" text="Total Invoice Amount">
                      <RupeeInput id="rd-invoice" value={invoiceAmount} onChange={(v) => setInvoiceAmount(digits(v, 12))} placeholder="75000" />
                    </Field>
                    <Field id="rd-jeweller" text="Jeweller / Mint">
                      <input id="rd-jeweller" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} placeholder="e.g. Tanishq, MMTC-PAMP" />
                    </Field>
                    <Field id="rd-storage" text="Physical Storage Location">
                      <input id="rd-storage" value={storageLocation} onChange={(e) => setStorageLocation(e.target.value)} className={input} placeholder="e.g. SBI locker no. 214" />
                    </Field>
                    <p className="text-[11px] text-zinc-500">Add a photo of the invoice under Notes &amp; document photos below. It is compressed on this device.</p>
                  </>
                );
              case 'rc':
                return (
                  <>
                    <Field id="rd-number" text="Registration Number">
                      <input
                        id="rd-number"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={11}
                        value={number}
                        onChange={(e) => setNumber(formatNumber('rc', e.target.value))}
                        className={`${input} font-mono uppercase tracking-wider`}
                        placeholder="KA01AB1234"
                      />
                    </Field>
                    <Field id="rd-chassis" text="Chassis Number (VIN)">
                      <input
                        id="rd-chassis"
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={17}
                        value={chassis}
                        onChange={(e) => setChassis(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        className={`${input} font-mono uppercase tracking-wider`}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-fuel" text="Fuel Type">
                        <select id="rd-fuel" value={fuel} onChange={(e) => setFuel(e.target.value)} className={input}>
                          <option value="" className="bg-zinc-900">
                            —
                          </option>
                          {FUEL_TYPES.map((f) => (
                            <option key={f} value={f} className="bg-zinc-900">
                              {f}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field id="rd-expiry" text="Valid Upto">
                        <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <Field id="rd-institution" text="RTO / Issuer">
                      <input id="rd-institution" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} />
                    </Field>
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
                    {isLifePolicy(variant, category, subType) && (
                      <>
                        <Field
                          id="rd-sum-assured"
                          text="Sum Assured (Life Cover)"
                          hint={
                            formatIndianWords(Number(sumAssured)) && (
                              <span
                                aria-live="polite"
                                className="self-start rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300"
                              >
                                {formatIndianWords(Number(sumAssured))}
                              </span>
                            )
                          }
                        >
                          <RupeeInput id="rd-sum-assured" value={sumAssured} onChange={(v) => setSumAssured(digits(v, 12))} placeholder="10000000" />
                        </Field>
                        <Field id="rd-premium" text="Annual Premium">
                          <RupeeInput id="rd-premium" value={annualPremium} onChange={(v) => setAnnualPremium(digits(v, 9))} placeholder="25000" />
                        </Field>
                        <Field id="rd-term" text="Policy Term / Cover Till Age">
                          <input
                            id="rd-term"
                            value={policyTerm}
                            onChange={(e) => setPolicyTerm(e.target.value)}
                            className={input}
                            placeholder="Age 65 or Year 2050"
                          />
                        </Field>
                      </>
                    )}
                    {isHealthPolicy(variant, category) && (
                      <>
                        <div className="flex flex-col gap-1.5">
                          <span className={label}>Plan Type</span>
                          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plan type">
                            {(
                              [
                                ['floater', 'Family Floater'],
                                ['individual', 'Individual'],
                              ] as const
                            ).map(([value, text]) => (
                              <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={planType === value}
                                onClick={() => {
                                  setPlanType(value);
                                  // An individual plan covers one person.
                                  if (value === 'individual') setCovered((prev) => (prev[0] ? [prev[0]] : [ownerId]));
                                }}
                                className={`h-11 rounded-full border text-xs font-semibold transition-colors touch-manipulation ${
                                  planType === value
                                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                                }`}
                              >
                                {text}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <span className={label}>{planType === 'floater' ? 'Covered Members' : 'Insured Member'}</span>
                          <div className="flex flex-wrap gap-2">
                            {members.map((m) => {
                              const checked = covered.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  aria-pressed={checked}
                                  onClick={() => {
                                    setCoveredTouched(true);
                                    setCovered((prev) =>
                                      planType === 'individual' ? [m.id] : prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                                    );
                                  }}
                                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors touch-manipulation ${
                                    checked
                                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                                  }`}
                                >
                                  {m.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        {planType === 'floater' &&
                          members
                            .filter((m) => covered.includes(m.id))
                            .map((m) => (
                              <Field key={m.id} id={`rd-tpa-id-${m.id}`} text={`TPA / Member ID for ${m.name}`}>
                                <input
                                  id={`rd-tpa-id-${m.id}`}
                                  value={memberTpaIds[m.id] ?? ''}
                                  onChange={(e) => setMemberTpaIds((prev) => ({ ...prev, [m.id]: e.target.value }))}
                                  className={`${input} font-mono`}
                                  placeholder="MA ID / Beneficiary ID"
                                  autoComplete="off"
                                />
                              </Field>
                            ))}
                        <Field
                          id="rd-sum-insured"
                          text="Base Sum Insured"
                          hint={
                            formatIndianWords(Number(sumInsured)) && (
                              <span
                                aria-live="polite"
                                className="self-start rounded-md border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300"
                              >
                                {formatIndianWords(Number(sumInsured))} {planType === 'floater' ? 'Floater Cover' : 'Cover'}
                              </span>
                            )
                          }
                        >
                          <RupeeInput id="rd-sum-insured" value={sumInsured} onChange={(v) => setSumInsured(digits(v, 12))} placeholder="2500000" />
                        </Field>
                        <Field id="rd-tpa" text="TPA / Cashless Desk">
                          <input
                            id="rd-tpa"
                            value={tpa}
                            onChange={(e) => setTpa(e.target.value)}
                            className={input}
                            placeholder="Medi Assist, Vidal, Paramount, Star In-house"
                          />
                        </Field>
                      </>
                    )}
                    <Field
                      id="rd-toll-free"
                      text="Emergency Helpline / Toll-Free Number"
                      hint={<span className="text-[11px] text-zinc-500">24x7 claims and cashless hospitalization desk</span>}
                    >
                      <input
                        id="rd-toll-free"
                        type="tel"
                        inputMode="tel"
                        value={tollFree}
                        onChange={(e) => setTollFree(e.target.value)}
                        className={`${input} font-mono`}
                        placeholder="e.g. 1800 425 2255 or 1800 102 4477"
                      />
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
              {!scanVariant && <FeatureHintBanner id="attachments">Photos are compressed and kept on this device. They never sync to paired devices.</FeatureHintBanner>}
              {!scanVariant && (
                <AttachmentField
                  attachments={attachments}
                  onAdd={(blobs) => setAttachments((prev) => [...prev, ...blobs])}
                  onRemove={(index) => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                  hint="Photos are compressed on this device; PDFs are stored as-is."
                />
              )}
            </div>
          </details>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-800 bg-zinc-950 p-3 pb-safe">
          {isExisting && canDelete && (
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
  voter_id: 'EPIC Number',
  demat: 'BO ID / Demat Number',
  rc: 'Registration Number',
  bank_account: 'Account Number',
  insurance: 'Policy Number',
  bullion: 'Purity / HUID / Assay No.',
  generic: 'Number',
};

const NOMINEE_TEXT: Record<NomineeStatus, string> = { registered: 'Registered', missing: 'Missing', na: 'Not applicable' };

interface DetailRow {
  label: string;
  value: string;
  badge?: boolean;
}

/** The secondary label / value pairs for a record, only for fields it actually has. */
function detailRows(record: HouseholdRecord, variant: Variant, ownerName: string, masked: boolean): DetailRow[] {
  const d = textDetails(record.details);
  const rows: DetailRow[] = [];
  const add = (rowLabel: string, value: string | undefined, badge = false) => {
    if (value && value.trim()) rows.push({ label: rowLabel, value: value.trim(), badge });
  };
  const nominee = record.nomineeName || (record.nomineeStatus ? NOMINEE_TEXT[record.nomineeStatus] : '');

  const life = isLifePolicy(variant, record.category, record.subType);
  if (!life) add('Owner', ownerName);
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
    case 'voter_id':
      add("Elector's Name", d.elector_name);
      add('Assembly Constituency', d.constituency);
      add('Part & Serial Number', d.part_serial);
      break;
    case 'demat':
      add('Broker / Platform', record.institutionOrIssuer);
      add('Depository', d.depository);
      add('Trading Client Code', d.client_code);
      add('Linked Settlement Bank', d.settlement_bank);
      add('Registered Nominee', nominee);
      break;
    case 'rc':
      add('Chassis Number (VIN)', d.chassis_number);
      add('Fuel Type', d.fuel_type);
      add('Valid Upto', record.expiryDate, true);
      add('RTO / Issuer', record.institutionOrIssuer);
      break;
    case 'bullion':
      add('Metal & Form', [d.metal, d.form].filter(Boolean).join(' · '));
      add('Net Weight', d.net_weight_g ? `${d.net_weight_g} g` : '');
      add('Purchase Date', d.purchase_date);
      add('Total Invoice Amount', d.invoice_amount ? (masked ? MASK : `₹${groupIndian(Number(d.invoice_amount) || 0)}`) : '');
      add('Jeweller / Mint', record.institutionOrIssuer);
      add('Storage Location', d.storage_location);
      break;
    case 'bank_account':
      add('Bank', record.institutionOrIssuer);
      add('IFSC Code', d.ifsc);
      add('Nominee', nominee);
      break;
    case 'insurance':
      if (life) {
        // The sum assured is the headline metric card above; premium, term and nominee follow it.
        add('Annual Premium', masked && d.annual_premium ? MASK : d.annual_premium ? `${formatIndianCompact(Number(d.annual_premium)) ?? `₹${d.annual_premium}`} / year` : '');
        add('Policy Term / Cover Till', d.policy_term);
        add('Nominee', nominee);
        add('Insurer', record.institutionOrIssuer);
        add('Renewal / Expiry', record.expiryDate, true);
        add('Owner', ownerName);
      } else {
        if (isHealthPolicy(variant, record.category)) {
          add('TPA / Cashless Desk', d.tpa);
          add('Plan Type', d.plan_type === 'individual' ? 'Individual' : d.plan_type === 'floater' ? 'Family Floater' : '');
        }
        add('Insurer', record.institutionOrIssuer);
        add('Renewal / Expiry', record.expiryDate, true);
        add('Nominee', nominee);
      }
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
  viewerId?: string;
  onEdit: () => void;
  onClose: () => void;
}

/** What opening an existing record shows: the identifier up front with a Copy button, then the details. No inputs, so no keyboard. */
function DetailSheet({ record, members, assets, viewerId, onEdit, onClose }: DetailSheetProps) {
  const variant = variantOf(record.subType);
  const style = STYLES[variant];
  const ownerName = members.find((m) => m.id === record.ownerId)?.name ?? assets.find((a) => a.id === record.ownerId)?.name ?? '';
  const canWrite = useLensAccess().canWrite;
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const legacyDoc = useLiveQuery(
    async () => (record.legacyDocumentId ? ((await db.documents.get(Number(record.legacyDocumentId))) ?? null) : null),
    [record.legacyDocumentId],
    null,
  );
  const blobs = [...(legacyDoc ? getAttachments(legacyDoc) : []), ...(record.attachments ?? [])];

  const number = record.accountOrPolicyNumber ?? '';
  const display = formatNumber(variant, number);
  const masked = usePrivacyMask();
  const rows = detailRows(record, variant, ownerName, masked);
  const health = isHealthPolicy(variant, record.category);
  const textExtras = textDetails(record.details);
  const sumInsuredValue = health ? Number(textExtras.sum_insured) || 0 : 0;
  const isIndividualPlan = textExtras.plan_type === 'individual';
  const tpaIdOf = memberTpaIdsOf(record.details);
  const covered = health
    ? coveredIdsOf(record.details).flatMap((id) => {
        const name = members.find((m) => m.id === id)?.name;
        return name ? [{ id, name, tpaId: tpaIdOf[id] as string | undefined }] : [];
      })
    : [];
  const hasMemberIds = !isIndividualPlanOf(record) && covered.some((c) => c.tpaId);
  const viewer = covered.find((c) => c.id === viewerId && c.tpaId);
  const [viewerCopied, setViewerCopied] = useState(false);
  const sumAssuredValue = isLifePolicy(variant, record.category, record.subType) ? Number(textDetails(record.details).sum_assured) || 0 : 0;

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

  const identifierCard = (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{PRIMARY_LABEL[variant]}</span>
          <div className="mt-1 flex items-center justify-between gap-3">
            {number ? (
              <span className="min-w-0 break-all font-mono text-2xl font-bold uppercase tracking-wider text-zinc-100">{display}</span>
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
  );

  const helplines = variant === 'insurance' ? extractPhoneNumbers(textExtras.toll_free ?? '') : [];
  const tollFreeCard =
    variant === 'insurance' && (textExtras.toll_free ?? '').trim() ? (
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-500/80">Emergency Helpline</span>
        <div className="mt-1 flex items-center gap-2 text-zinc-100">
          <Phone className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span className="min-w-0 break-words font-mono text-lg font-bold">{(textExtras.toll_free ?? '').trim()}</span>
        </div>
        <p className="text-[11px] text-zinc-400">24x7 Claim / Cashless Desk</p>
        {helplines.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {helplines.slice(0, 3).map((number) => (
              <a
                key={number}
                href={toTelHref(number)}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-bold text-zinc-950 active:bg-emerald-400 touch-manipulation"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                Call{helplines.length > 1 ? ` ${number}` : ''}
              </a>
            ))}
          </div>
        )}
      </div>
    ) : null;

  const healthTop = health ? (
    <>
      {sumInsuredValue > 0 && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-500/80">Sum Insured</span>
          <p className="mt-0.5 text-2xl font-black text-emerald-400">
            {masked ? MASK : `${formatIndianCompact(sumInsuredValue)} ${isIndividualPlan ? 'Cover' : 'Floater Cover'}`}
          </p>
          {!masked && <p className="font-mono text-xs text-zinc-400">₹{groupIndian(sumInsuredValue)}</p>}
        </div>
      )}
      {viewer && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-500/80">
            TPA / Member ID · {viewer.name}
          </span>
          <div className="mt-1 flex items-center justify-between gap-3">
            <span className="min-w-0 break-all font-mono text-xl font-bold tracking-wider text-zinc-100">{viewer.tpaId}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(viewer.tpaId ?? '');
                  setViewerCopied(true);
                  setTimeout(() => setViewerCopied(false), 2000);
                } catch {
                  // Clipboard blocked: the id is on screen to read out.
                }
              }}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-zinc-900 px-3.5 text-sm font-bold text-emerald-300 touch-manipulation"
            >
              {viewerCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {viewerCopied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
      )}
      {covered.length > 0 && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            {isIndividualPlan ? 'Insured Member' : 'Covered Members'}
          </span>
          {isIndividualPlan ? (
            <p className="mt-0.5 text-base text-zinc-100">{covered[0].name}</p>
          ) : hasMemberIds ? (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {covered.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5">
                  <span className="text-sm font-medium text-emerald-300">{c.name}</span>
                  <span className="break-all font-mono text-xs text-zinc-200">{c.tpaId ?? '—'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-2">
              {covered.map((c) => (
                <span key={c.id} className="rounded-full border border-emerald-500 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300">
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {identifierCard}
      {tollFreeCard}
    </>
  ) : null;

  return (
    <div className="flex max-h-[92vh] w-full flex-col overflow-hidden">
      <DrawerHeader
        variant={variant}
        title={headerTitleFor(variant, record.subType)}
        subtitle={headerSubtitleFor(variant, record.institutionOrIssuer ?? '', record.category)}
      >
        {canWrite && (
          <button
            type="button"
            onClick={onEdit}
            className="flex h-8 items-center gap-1 rounded bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:text-white touch-manipulation"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Close" className={CLOSE_BUTTON}>
          <X className="h-4 w-4" />
        </button>
      </DrawerHeader>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {(isPrivateRecord(record) || isSharedWithTrusted(record)) && (
          <span
            className={`w-fit rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest ${
              isPrivateRecord(record) ? 'border-rose-500/40 bg-rose-950/30 text-rose-300' : 'border-cyan-500/40 bg-cyan-950/30 text-cyan-300'
            }`}
          >
            {isPrivateRecord(record) ? 'Private' : 'Trusted'}
          </span>
        )}
        <FeatureHintBanner id="record_detail">Tap Copy to grab the number without typing. Tap Edit to change anything, including who can see it.</FeatureHintBanner>
        {health ? healthTop : (
          <>
            {identifierCard}
            {tollFreeCard}
          </>
        )}

        {sumAssuredValue > 0 && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-500/80">Sum Assured</span>
            <p className="mt-0.5 text-2xl font-black text-emerald-400">{masked ? MASK : `${formatIndianCompact(sumAssuredValue)} Cover`}</p>
            {!masked && <p className="font-mono text-xs text-zinc-400">₹{groupIndian(sumAssuredValue)}</p>}
          </div>
        )}

        {rows.map((row) => (
          <div key={row.label} className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">{row.label}</span>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="min-w-0 whitespace-pre-wrap break-words text-base text-zinc-100">{row.value}</span>
              {row.badge && <ExpiryBadge expiryDate={row.value} />}
            </div>
          </div>
        ))}

        {record.expiryDate && (
          <button
            type="button"
            onClick={() => downloadIcs(`${record.title} - renewal`, record.expiryDate as string, `${record.title} expires on ${record.expiryDate}.`)}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 text-sm font-semibold text-zinc-100 touch-manipulation"
          >
            <CalendarPlus className="h-4 w-4" /> Add to Calendar
          </button>
        )}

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
export const RecordDrawer: React.FC<RecordDrawerProps> = ({ record, defaults, members, assets, viewerId, onClose }) => {
  // The record as last saved: the prop is a snapshot from when the drawer opened.
  const [current, setCurrent] = useState(record);
  const [isEditing, setIsEditing] = useState(record === undefined);
  // Back closes the drawer; while editing an existing record it first returns to the detail sheet.
  useBackLayer(true, onClose);
  useBackLayer(isEditing && current !== undefined, () => setIsEditing(false));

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
          <DetailSheet record={current} members={members} assets={assets} viewerId={viewerId} onEdit={() => setIsEditing(true)} onClose={onClose} />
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
