import React, { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Banknote, BookUser, CalendarPlus, Car, Coins, Home, Wrench, Check, Loader2, Phone, Copy, Download, ExternalLink, FileText, Fingerprint, IdCard, Landmark, Pencil, ShieldCheck, Trash2, TrendingUp, X } from 'lucide-react';
import { db } from '../../db';
import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord, NomineeStatus } from '../../types/household';
import { AttachmentField } from '../attachments/AttachmentField';
import { AttachmentGallery } from '../attachments/AttachmentGallery';
import { getAttachments, useObjectUrls } from '../../utils/attachments';
import { MAX_SYNC_ATTACHMENT_BYTES } from '../../utils/cryptoEnvelope';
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

type Variant = 'aadhaar' | 'pan' | 'passport' | 'voter_id' | 'demat' | 'rc' | 'bank_account' | 'insurance' | 'bullion' | 'deed' | 'rental' | 'appliance' | 'loan' | 'generic';

/** Document types whose card photo is read on-device to fill in fields. */
type ScanKind = 'aadhaar' | 'pan' | 'rc';

const DEPOSITORIES = ['CDSL', 'NSDL'] as const;
const FUEL_TYPES = ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'];

const INSURANCE_SUBTYPES = ['mediclaim', 'term_life', 'employer_life', 'cashless_card', 'insurance', 'vehicle_insurance', 'motor_insurance'];

function variantOf(subType: string): Variant {
  if (subType === 'aadhaar' || subType === 'pan' || subType === 'passport' || subType === 'voter_id' || subType === 'demat' || subType === 'rc') return subType;
  if (subType === 'savings_account') return 'bank_account';
  if (subType === 'bullion') return 'bullion';
  if (subType === 'sale_deed' || subType === 'e_khata') return 'deed';
  if (subType === 'rental_agreement') return 'rental';
  if (subType === 'appliance_invoice') return 'appliance';
  if (subType === 'asset_loan') return 'loan';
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
  aadhaar: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Aadhaar Card', Icon: Fingerprint, button: 'btn-gold' },
  pan: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'PAN Card', Icon: IdCard, button: 'btn-gold' },
  passport: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Passport', Icon: BookUser, button: 'btn-gold' },
  voter_id: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Voter ID (EPIC)', Icon: IdCard, button: 'btn-gold' },
  demat: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Demat Account', Icon: TrendingUp, button: 'btn-gold' },
  rc: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Vehicle RC', Icon: Car, button: 'btn-gold' },
  bank_account: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Bank Account', Icon: Landmark, button: 'btn-gold' },
  insurance: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Insurance Policy', Icon: ShieldCheck, button: 'btn-gold' },
  bullion: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Gold & Silver Bullion', Icon: Coins, button: 'btn-gold' },
  deed: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Property Deed', Icon: Landmark, button: 'btn-gold' },
  rental: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Rental Agreement', Icon: Home, button: 'btn-gold' },
  appliance: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Appliance & Invoice', Icon: Wrench, button: 'btn-gold' },
  loan: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: 'Asset Loan', Icon: Banknote, button: 'btn-gold' },
  generic: { edge: 'border-l-[var(--accent-gold)]', icon: 'text-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10', tag: 'text-[color:var(--accent-gold)]', tagText: '', Icon: FileText, button: 'btn-gold' },
};

const BANKS = [
  { pill: 'HDFC', name: 'HDFC Bank' },
  { pill: 'ICICI', name: 'ICICI Bank' },
  { pill: 'SBI', name: 'SBI' },
  { pill: 'Axis', name: 'Axis Bank' },
  { pill: 'Kotak', name: 'Kotak Mahindra Bank' },
];

const input =
  'h-12 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-base text-white placeholder-zinc-600 focus:border-[color:var(--accent-gold)] focus:outline-none';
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
    case 'deed':
      return `${subTypeLabel(subType)}${suffix}`;
    case 'rental':
      return `Rental Agreement${suffix}`;
    case 'appliance':
      return `${org ? `${org} ` : ''}Appliance${suffix}`;
    case 'loan':
      return `${org ? `${org} ` : ''}Loan${suffix}`;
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
        checked ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
      }`}
    >
      <span className="font-mono text-xs font-bold">{text}</span>
      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? 'bg-[color:var(--accent-gold)]' : 'bg-zinc-700'}`} aria-hidden="true">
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
  /** "Save & Add Another": saved, and the form should reopen as a fresh copy of what was just saved. */
  onSavedAnother: (saved: HouseholdRecord) => void;
  onDeleted: () => void;
  /** `record` is a template for a NEW record (Duplicate / Save & Add Another), not one being edited. */
  isCopy?: boolean;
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
const EditForm: React.FC<EditFormProps> = ({ record, defaults, members, assets, onCancel, onSaved, onSavedAnother, onDeleted, isCopy }) => {
  const isExisting = record !== undefined && !isCopy;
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
  // Property deed / lease
  const [sro, setSro] = useState(details.sro ?? '');
  const [regDate, setRegDate] = useState(details.registration_date ?? '');
  const [propNo, setPropNo] = useState(details.property_no ?? '');
  const [regOwners, setRegOwners] = useState(details.registered_owners ?? '');
  const [custody, setCustody] = useState(details.custody ?? '');
  const [landlord, setLandlord] = useState(details.landlord ?? '');
  const [monthlyRent, setMonthlyRent] = useState(digits(details.monthly_rent ?? '', 9));
  const [deposit, setDeposit] = useState(digits(details.security_deposit ?? '', 9));
  const [leaseStart, setLeaseStart] = useState(details.lease_start ?? '');
  const [landlordPhone, setLandlordPhone] = useState(details.landlord_phone ?? '');
  // Appliance
  const [applianceName, setApplianceName] = useState(details.appliance_name ?? '');
  const [brandModel, setBrandModel] = useState(details.brand_model ?? '');
  const [warrantyExpiry, setWarrantyExpiry] = useState(details.warranty_expiry ?? '');
  const [serviceHelpline, setServiceHelpline] = useState(details.service_helpline ?? '');
  // Loan
  const [loanType, setLoanType] = useState(details.loan_type ?? 'Home Loan');
  const [sanctioned, setSanctioned] = useState(digits(details.sanctioned_amount ?? '', 11));
  const [outstanding, setOutstanding] = useState(digits(details.outstanding_amount ?? '', 11));
  const [emi, setEmi] = useState(digits(details.monthly_emi ?? '', 9));
  const [autoDebitBank, setAutoDebitBank] = useState(details.auto_debit_bank ?? '');
  const [loanStatus, setLoanStatus] = useState(details.loan_status ?? 'active_emi');
  const [protectionPolicy, setProtectionPolicy] = useState(details.protection_policy ?? '');
  const [protectionHelpline, setProtectionHelpline] = useState(details.protection_helpline ?? '');
  const [isPrivate, setIsPrivate] = useState(record ? isPrivateRecord(record) : false);
  const [shareTrusted, setShareTrusted] = useState(record ? isSharedWithTrusted(record) : false);
  const { canWrite, space } = useLensAccess();
  // Track F2: in a paired vault a Co-Owner may delete only records they created there as device-only Private.
  const canDelete = canWrite && (space.kind === 'local' || (space.role === 'co_owner' && isExisting && record !== undefined && isPrivateRecord(record)));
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

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSubmit(false);
  };

  const runSubmit = async (another: boolean) => {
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
        // A copy is a brand-new record: new id, never the template's.
        id: isExisting && record ? record.id : scopedNewId(space, 'rec'),
        // New records belong to the space they are created in; existing ones keep theirs.
        sourceVaultId: isExisting && record ? record.sourceVaultId : sourceVaultIdOf(space),
        ownerId,
        category,
        subType,
        title: '',
        createdAt: isExisting && record ? record.createdAt : now,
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
      } else if (variant === 'deed') {
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = undefined; // a deed does not expire
        saved.nomineeStatus = undefined;
        saved.institutionOrIssuer = sro.trim() || undefined;
        setDetail('sro', sro);
        setDetail('registration_date', regDate);
        setDetail('property_no', propNo);
        setDetail('registered_owners', regOwners);
        setDetail('custody', custody);
      } else if (variant === 'rental') {
        saved.institutionOrIssuer = landlord.trim() || undefined;
        saved.expiryDate = expiry || undefined; // lease end / renewal shows on the Schedule
        saved.nomineeStatus = undefined;
        setDetail('landlord', landlord);
        setDetail('monthly_rent', monthlyRent);
        setDetail('security_deposit', deposit);
        setDetail('lease_start', leaseStart);
        setDetail('landlord_phone', landlordPhone);
      } else if (variant === 'appliance') {
        saved.institutionOrIssuer = brandModel.trim() ? brandModel.trim().split(/\s+/)[0] : undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = undefined; // warranty is informational: it never raises an overdue alert
        saved.nomineeStatus = undefined;
        setDetail('appliance_name', applianceName);
        setDetail('brand_model', brandModel);
        setDetail('purchase_date', purchaseDate);
        setDetail('warranty_expiry', warrantyExpiry);
        setDetail('service_helpline', serviceHelpline);
      } else if (variant === 'loan') {
        saved.institutionOrIssuer = institution.trim() || undefined;
        saved.accountOrPolicyNumber = number.trim() || undefined;
        saved.expiryDate = undefined;
        saved.nomineeStatus = undefined;
        setDetail('loan_type', loanType);
        setDetail('sanctioned_amount', sanctioned);
        setDetail('outstanding_amount', outstanding);
        setDetail('monthly_emi', emi);
        setDetail('auto_debit_bank', autoDebitBank);
        setDetail('loan_status', loanStatus);
        setDetail('custody', custody);
        setDetail('protection_policy', protectionPolicy);
        setDetail('protection_helpline', protectionHelpline);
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
      const generated = variant === 'appliance' && applianceName.trim() ? `${applianceName.trim()}${ownerName ? ` - ${ownerName}` : ''}` : autoTitle(variant, subType, saved.institutionOrIssuer ?? '', ownerName);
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
      if (another) onSavedAnother(saved);
      else onSaved(saved);
    } catch {
      setError('Could not save. Please try again.');
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isExisting || !record || !window.confirm(`Delete "${record.title}"? This cannot be undone.`)) return;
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
              <FeatureHintBanner id="attachments">Photos & PDFs (up to 1.5 MB) are compressed, encrypted on-device, and synced to paired family devices (unless marked Private).</FeatureHintBanner>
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
              case 'deed':
                return (
                  <>
                    <Field id="rd-number" text="Registration / Document No.">
                      <input id="rd-number" autoComplete="off" value={number} onChange={(e) => setNumber(e.target.value)} className={`${input} font-mono`} placeholder="e.g. BMH-1-04321-2019-20" />
                    </Field>
                    <Field id="rd-sro" text="Sub-Registrar Office (SRO)">
                      <input id="rd-sro" value={sro} onChange={(e) => setSro(e.target.value)} className={input} placeholder="e.g. Bommanahalli SRO, Bengaluru" />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-regdate" text="Registration Date">
                        <input id="rd-regdate" type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} className={input} />
                      </Field>
                      <Field id="rd-propno" text="Flat / Survey / Khata / PID No.">
                        <input id="rd-propno" value={propNo} onChange={(e) => setPropNo(e.target.value)} className={`${input} font-mono`} />
                      </Field>
                    </div>
                    <Field id="rd-regowners" text="Registered Owner(s)">
                      <input id="rd-regowners" value={regOwners} onChange={(e) => setRegOwners(e.target.value)} className={input} placeholder="Names as on the deed" />
                    </Field>
                    <Field id="rd-custody" text="Original Physical Custody">
                      <input id="rd-custody" type="text" value={custody} onChange={(e) => setCustody(e.target.value)} className={input} placeholder="e.g., HDFC Bank Locker #42, Home Safe, With Lender" />
                    </Field>
                  </>
                );
              case 'rental':
                return (
                  <>
                    <Field id="rd-landlord" text="Landlord Name">
                      <input id="rd-landlord" value={landlord} onChange={(e) => setLandlord(e.target.value)} className={input} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-rent" text="Monthly Rent">
                        <RupeeInput id="rd-rent" value={monthlyRent} onChange={(v) => setMonthlyRent(digits(v, 9))} />
                      </Field>
                      <Field id="rd-deposit" text="Security Deposit">
                        <RupeeInput id="rd-deposit" value={deposit} onChange={(v) => setDeposit(digits(v, 9))} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-lease-start" text="Lease Start Date">
                        <input id="rd-lease-start" type="date" value={leaseStart} onChange={(e) => setLeaseStart(e.target.value)} className={input} />
                      </Field>
                      <Field id="rd-expiry" text="Lease End / Renewal Date">
                        <input id="rd-expiry" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <Field id="rd-landlord-phone" text="Landlord Phone">
                      <input id="rd-landlord-phone" type="tel" inputMode="tel" value={landlordPhone} onChange={(e) => setLandlordPhone(e.target.value)} className={`${input} font-mono`} />
                    </Field>
                  </>
                );
              case 'appliance':
                return (
                  <>
                    <Field id="rd-appliance" text="Appliance Name">
                      <input id="rd-appliance" value={applianceName} onChange={(e) => setApplianceName(e.target.value)} className={input} placeholder="e.g. Refrigerator, Water Purifier" />
                    </Field>
                    <Field id="rd-brand" text="Brand & Model No.">
                      <input id="rd-brand" value={brandModel} onChange={(e) => setBrandModel(e.target.value)} className={input} placeholder="e.g. LG GL-S292" />
                    </Field>
                    <Field id="rd-number" text="Serial No.">
                      <input id="rd-number" autoCapitalize="characters" autoComplete="off" value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} className={`${input} font-mono`} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-purchase" text="Purchase Date">
                        <input id="rd-purchase" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={input} />
                      </Field>
                      <Field id="rd-warranty" text="Warranty Expiry (optional)">
                        <input id="rd-warranty" type="date" value={warrantyExpiry} onChange={(e) => setWarrantyExpiry(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <Field id="rd-service" text="Service Helpline">
                      <input id="rd-service" type="tel" inputMode="tel" value={serviceHelpline} onChange={(e) => setServiceHelpline(e.target.value)} className={`${input} font-mono`} placeholder="e.g. 1800 180 9999" />
                    </Field>
                    <p className="text-[11px] text-zinc-500">Add a photo or PDF of the invoice under Notes &amp; document photos below.</p>
                  </>
                );
              case 'loan':
                return (
                  <>
                    <Field id="rd-loan-type" text="Loan Type">
                      <select id="rd-loan-type" value={loanType} onChange={(e) => setLoanType(e.target.value)} className={input}>
                        {['Home Loan', 'Car / Auto Loan', 'Two-Wheeler Loan', 'Loan Against Property', 'Top-Up Loan'].map((t) => (
                          <option key={t} value={t} className="bg-zinc-900">{t}</option>
                        ))}
                      </select>
                    </Field>
                    <Field id="rd-lender" text="Lender / Bank Name">
                      <input id="rd-lender" value={institution} onChange={(e) => setInstitution(e.target.value)} className={input} placeholder="e.g. HDFC Bank" />
                    </Field>
                    <Field id="rd-number" text="Loan Account No.">
                      <input id="rd-number" autoComplete="off" value={number} onChange={(e) => setNumber(e.target.value)} className={`${input} font-mono`} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-sanctioned" text="Sanctioned Amount">
                        <RupeeInput id="rd-sanctioned" value={sanctioned} onChange={(v) => setSanctioned(digits(v, 11))} />
                      </Field>
                      <Field id="rd-outstanding" text="Outstanding Amount">
                        <RupeeInput id="rd-outstanding" value={outstanding} onChange={(v) => setOutstanding(digits(v, 11))} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field id="rd-emi" text="Monthly EMI">
                        <RupeeInput id="rd-emi" value={emi} onChange={(v) => setEmi(digits(v, 9))} />
                      </Field>
                      <Field id="rd-autodebit" text="Auto-Debit Bank">
                        <input id="rd-autodebit" value={autoDebitBank} onChange={(e) => setAutoDebitBank(e.target.value)} className={input} />
                      </Field>
                    </div>
                    <Field id="rd-loan-status" text="Loan Status / NOC">
                      <select id="rd-loan-status" value={loanStatus} onChange={(e) => setLoanStatus(e.target.value)} className={input}>
                        <option value="active_emi" className="bg-zinc-900">Active EMI</option>
                        <option value="closed_noc_pending" className="bg-zinc-900">Closed – NOC Pending</option>
                        <option value="closed_noc_received" className="bg-zinc-900">Closed – NOC Received</option>
                      </select>
                    </Field>
                    <Field id="rd-custody" text="Original Docs / Hypothecation Custody">
                      <input id="rd-custody" type="text" value={custody} onChange={(e) => setCustody(e.target.value)} className={input} placeholder="e.g., With Lender, Home Safe" />
                    </Field>
                    <Field id="rd-protection" text="Loan Protection / Credit Shield Policy">
                      <input id="rd-protection" value={protectionPolicy} onChange={(e) => setProtectionPolicy(e.target.value)} className={input} placeholder="Policy no. and insurer" />
                    </Field>
                    <Field id="rd-protection-helpline" text="Protection Helpline">
                      <input id="rd-protection-helpline" type="tel" inputMode="tel" value={protectionHelpline} onChange={(e) => setProtectionHelpline(e.target.value)} className={`${input} font-mono`} />
                    </Field>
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
                              !bankOther && institution === b.name ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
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
                            otherActive ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]' : 'border-zinc-800 bg-zinc-950 text-zinc-300'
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

          <details open={variant === 'appliance' || variant === 'bullion'} className="rounded-lg border border-zinc-800">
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
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base text-white focus:border-[color:var(--accent-gold)] focus:outline-none"
                />
              </Field>
              {legacyAttachments.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className={label}>From the original document</span>
                  <AttachmentGallery attachments={legacyAttachments} title={record?.title ?? 'Original document'} />
                </div>
              )}
              {!scanVariant && <FeatureHintBanner id="attachments">Photos & PDFs (up to 1.5 MB) are compressed, encrypted on-device, and synced to paired family devices (unless marked Private).</FeatureHintBanner>}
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
          <button
            type="button"
            onClick={() => void runSubmit(true)}
            disabled={isSaving}
            className="h-11 rounded-lg border border-[color:var(--accent-gold)]/50 bg-[color:var(--accent-gold)]/10 px-4 text-sm font-bold text-[color:var(--accent-gold)] disabled:opacity-60 touch-manipulation"
          >
            Save &amp; Add Another
          </button>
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
  deed: 'Registration / Document No.',
  rental: 'Agreement No.',
  appliance: 'Serial No.',
  loan: 'Loan Account No.',
  generic: 'Number',
};

const NOMINEE_TEXT: Record<NomineeStatus, string> = { registered: 'Registered', missing: 'Missing', na: 'Not applicable' };

interface DetailRow {
  label: string;
  value: string;
  badge?: boolean;
  /** A phone number to offer a 1-tap dialer for. */
  dial?: string;
}

/** The secondary label / value pairs for a record, only for fields it actually has. */
function detailRows(record: HouseholdRecord, variant: Variant, ownerName: string, masked: boolean): DetailRow[] {
  const d = textDetails(record.details);
  const rows: DetailRow[] = [];
  const add = (rowLabel: string, value: string | undefined, badge = false, dial?: string) => {
    if (value && value.trim()) rows.push({ label: rowLabel, value: value.trim(), badge, dial: dial?.trim() ? dial : undefined });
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
    case 'deed':
      add('Sub-Registrar Office (SRO)', d.sro);
      add('Registration Date', d.registration_date);
      add('Flat / Survey / Khata / PID No.', d.property_no);
      add('Registered Owner(s)', d.registered_owners);
      add('Original Physical Custody', d.custody);
      break;
    case 'rental':
      add('Landlord', d.landlord);
      add('Landlord Phone', d.landlord_phone, false, d.landlord_phone);
      add('Monthly Rent', d.monthly_rent ? (masked ? MASK : `₹${groupIndian(Number(d.monthly_rent) || 0)}`) : '');
      add('Security Deposit', d.security_deposit ? (masked ? MASK : `₹${groupIndian(Number(d.security_deposit) || 0)}`) : '');
      add('Lease Start', d.lease_start);
      add('Lease End / Renewal', record.expiryDate, true);
      break;
    case 'appliance':
      add('Appliance', d.appliance_name);
      add('Brand & Model No.', d.brand_model);
      add('Purchase Date', d.purchase_date);
      add('Warranty Expiry', d.warranty_expiry);
      add('Service Helpline', d.service_helpline, false, d.service_helpline);
      break;
    case 'loan': {
      const money = (v?: string) => (v ? (masked ? MASK : `₹${groupIndian(Number(v) || 0)}`) : '');
      add('Loan Type', d.loan_type);
      add('Lender / Bank', record.institutionOrIssuer);
      add('Sanctioned Amount', money(d.sanctioned_amount));
      add('Outstanding Amount', money(d.outstanding_amount));
      add('Monthly EMI', d.monthly_emi ? `${money(d.monthly_emi)}${d.auto_debit_bank ? ` · auto-debit ${d.auto_debit_bank}` : ''}` : '');
      add('Loan Status', d.loan_status === 'closed_noc_pending' ? 'Closed – NOC Pending' : d.loan_status === 'closed_noc_received' ? 'Closed – NOC Received' : d.loan_status ? 'Active EMI' : '');
      add('Original Docs / Hypothecation Custody', d.custody);
      add('Loan Protection / Credit Shield', d.protection_policy);
      add('Protection Helpline', d.protection_helpline, false, d.protection_helpline);
      break;
    }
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
function AttachmentCard({ blobs, title, syncable, skipped }: { blobs: Blob[]; title: string; syncable: Set<Blob>; skipped?: number }) {
  const urls = useObjectUrls(blobs);
  if (blobs.length === 0) return null;
  const action =
    'flex h-10 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:text-white touch-manipulation';
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">Attached documents</span>
      <AttachmentGallery attachments={blobs} title={title} />
      {skipped ? (
        <p className="text-[11px] text-slate-400">
          {skipped} large file{skipped === 1 ? '' : 's'} not synced • kept on the other device
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        {blobs.map((blob, index) => (
          <div key={index} className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-zinc-400">
              {blob.type === 'application/pdf' ? 'PDF' : 'Photo'} {index + 1}
              {syncable.has(blob) && blob.size > MAX_SYNC_ATTACHMENT_BYTES && (
                <span className="ml-2 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">Large file • Local device only</span>
              )}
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
  onDuplicate: () => void;
  onClose: () => void;
}

/** What opening an existing record shows: the identifier up front with a Copy button, then the details. No inputs, so no keyboard. */
function DetailSheet({ record, members, assets, viewerId, onEdit, onDuplicate, onClose }: DetailSheetProps) {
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
                className="flex min-h-11 flex-1 items-center justify-center gap-2 btn-gold rounded-lg px-4 text-sm font-bold touch-manipulation"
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
            onClick={onDuplicate}
            className="flex h-8 items-center gap-1 rounded bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:text-white touch-manipulation"
          >
            <Copy className="h-3 w-3" /> Duplicate
          </button>
        )}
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
              isPrivateRecord(record) ? 'border-rose-500/40 bg-rose-950/30 text-rose-300' : 'border-[color:var(--accent-gold)]/40 bg-[color:var(--accent-gold)]/10 text-[color:var(--accent-gold)]'
            }`}
          >
            {isPrivateRecord(record) ? 'Private' : 'Trusted'}
          </span>
        )}
        <FeatureHintBanner id="record_detail">Tap Copy to grab the number without typing. Tap Edit to change anything, including who can see it.</FeatureHintBanner>
        {health ? healthTop : (
          <>
            {variant !== 'rental' && identifierCard}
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
              {row.dial && (
                <a href={toTelHref(row.dial)} aria-label={`Call ${row.dial}`} className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[color:var(--accent-gold)]/50 bg-[color:var(--accent-gold)]/10 px-3 text-xs font-bold text-[color:var(--accent-gold)] touch-manipulation">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" /> Call
                </a>
              )}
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

        <AttachmentCard blobs={blobs} title={record.title} syncable={new Set(isPrivateRecord(record) ? [] : record.attachments ?? [])} skipped={record.skippedAttachments?.length} />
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
/** A copy of `source` for a NEW record: no id, attachments or legacy link, optionally with its dates a month later. */
function copyTemplate(source: HouseholdRecord, advanceMonth: boolean): HouseholdRecord {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, attachments, attachmentId, legacyDocumentId, skippedAttachments, ...rest } = source;
  const details = rest.details ? { ...rest.details } : undefined;
  if (advanceMonth) {
    if (details && typeof details.purchase_date === 'string' && details.purchase_date) details.purchase_date = addMonthsIso(details.purchase_date, 1);
  }
  return {
    ...rest,
    id: '',
    expiryDate: advanceMonth && rest.expiryDate ? addMonthsIso(rest.expiryDate, 1) : rest.expiryDate,
    ...(details ? { details } : {}),
  };
}

export const RecordDrawer: React.FC<RecordDrawerProps> = ({ record, defaults, members, assets, viewerId, onClose }) => {
  // The record as last saved: the prop is a snapshot from when the drawer opened.
  const [current, setCurrent] = useState(record);
  const [isEditing, setIsEditing] = useState(record === undefined);
  // A template for the next NEW record (Duplicate, or Save & Add Another). Wins over `current` while set.
  const [template, setTemplate] = useState<HouseholdRecord | undefined>();
  const [formKey, setFormKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  // Back closes the drawer; while editing an existing record it first returns to the detail sheet.
  useBackLayer(true, onClose);
  useBackLayer(isEditing && current !== undefined, () => setIsEditing(false));

  const startCopy = (source: HouseholdRecord, advanceMonth: boolean) => {
    setCurrent(undefined);
    setTemplate(copyTemplate(source, advanceMonth));
    setFormKey((k) => k + 1);
    setIsEditing(true);
  };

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
        className="relative flex w-full max-w-md flex-col overflow-hidden border-t border-zinc-800 bg-zinc-950 sm:rounded-lg sm:border"
      >
        {toast && (
          <div role="status" className="pointer-events-none absolute inset-x-3 top-16 z-10 rounded-lg border border-[color:var(--accent-gold)]/50 bg-zinc-900 px-3 py-2 text-center text-xs font-semibold text-[color:var(--accent-gold)] shadow-lg">
            {toast}
          </div>
        )}
        {current && !isEditing ? (
          <DetailSheet record={current} members={members} assets={assets} viewerId={viewerId} onEdit={() => setIsEditing(true)} onDuplicate={() => startCopy(current, false)} onClose={onClose} />
        ) : (
          <EditForm
            // Re-mount on every entry to edit mode so a cancelled edit never leaves stale input behind.
            key={current ? `edit-${current.updatedAt}` : `new-${formKey}`}
            record={current ?? template}
            isCopy={current === undefined && template !== undefined}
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
            onSavedAnother={(saved) => {
              // Everything is kept; only the date moves forward a month. The copy gets its own id when saved.
              setCurrent(undefined);
              setTemplate(copyTemplate(saved, true));
              setFormKey((k) => k + 1);
              setIsEditing(true);
              setToast('Saved. Ready for the next one.');
              setTimeout(() => setToast(null), 2200);
            }}
            onDeleted={onClose}
          />
        )}
      </div>
    </div>
  );
};
