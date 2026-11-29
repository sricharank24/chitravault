import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords, useLegacyDocuments, useLensAccess } from '../utils/personaLens'
import { MASK, usePrivacyMask } from '../utils/privacyMode'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Pencil, Radar, Sparkles, Trash2 } from 'lucide-react'
import { db, type Cadence, type VaultDocument } from '../db'
import { ActionButton } from '../components/ui/ActionButton'
import { getDaysUntil, getExpiryStatus } from '../components/documents/expiryStatus'
import { RowShatterButton } from '../components/RowShatterButton'
import { FlowToggle } from '../components/ui/FlowToggle'
import { useShockwave } from '../components/ShockwaveOverlay'
import { getDocumentCashflow, type FlowType } from '../utils/recordSchemas'
import { buildHouseholdTimeline, type HouseholdTimelineItem } from '../utils/householdTimeline'
import { RecordDrawer } from '../components/household/RecordDrawer'
import { playTacticalChirp, triggerHapticPulse, triggerTacticalHaptic } from '../utils/tacticalFeedback'
import { QuickAddCadenceBar, FREQUENCY_OPTIONS, cadenceInputClass } from '../components/QuickAddCadenceBar'
import { useRowBurst, RowBurstOverlay, RowGlitchScanline } from '../components/RowBurstEffect'
import { completeCadence, undoCadence } from '../utils/cadenceActions'
import { addMonthsIso, todayIso } from '../utils/cadenceDates'
import { resolveRadarBucket, type CycleBucket, type RecurringItem } from '../utils/radarLifecycle'
import {
  formatCycleRange,
  getCurrentCycleWindow,
  getNextCycleWindow,
  getStoredAnchorDay,
  ordinalSuffix,
  setStoredAnchorDay,
} from '../utils/radarCycles'

type SavedCadence = Cadence & { id: number }

/** How long the "resolved" stamp holds on a row before it tears away. Matches the shockwave. */
const RESOLVE_STAMP_MS = 650

/** When acknowledging a document should stop hiding it: the end of the cycle it sat in (a year out for dormant ones). */
function getSnoozeBoundaryIso(bucket: CycleBucket, anchorDay: number): string {
  if (bucket === 'DORMANT_FUTURE') return addMonthsIso(todayIso(), 12)
  return bucket === 'THIS_CYCLE' ? getCurrentCycleWindow(anchorDay).endIso : getNextCycleWindow(anchorDay).endIso
}

const rupees = (amount: number, masked = false) => (masked ? MASK : `₹${amount.toLocaleString('en-IN')}`)

/** The row's signed amount: money out reads as -₹, money in as +₹. */
function SignedAmount({ amount, flow, dimmed }: { amount: number; flow: FlowType; dimmed: boolean }) {
  const masked = usePrivacyMask()
  const color = dimmed ? 'text-zinc-600' : flow === 'incoming' ? 'text-emerald-400' : 'text-gray-200'
  return (
    <span className={`font-mono text-xs font-bold ${color}`}>
      {flow === 'incoming' ? '+' : '-'}
      {rupees(amount, masked)}
    </span>
  )
}

function ResolvedStamp() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/70">
      <span className="animate-stamp-slam border-2 border-emerald-400 px-3 py-1 font-mono text-[11px] font-black uppercase tracking-widest text-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.5)]">
        [ // NEUTRALIZED ]
      </span>
    </div>
  )
}

/** Signed net of the active items in a section: outgo counts positive, incoming negative. Null if nothing in it has a value. */
function sectionNet(items: RadarRowItem[]): number | null {
  let net = 0
  let hasMoney = false
  for (const item of items) {
    const cash =
      item.kind === 'cadence'
        ? item.cadence.amount != null && item.cadence.amount > 0
          ? { amount: item.cadence.amount, flow: item.cadence.flowType ?? 'outgo' }
          : null
        : item.kind === 'document'
          ? getDocumentCashflow(item.doc)
          : null // household expiries carry no money
    if (!cash) continue
    hasMoney = true
    net += cash.flow === 'incoming' ? -cash.amount : cash.amount
  }
  return hasMoney ? net : null
}

function NetBadge({ net, label = 'NET:', suffix = '' }: { net: number; label?: string; suffix?: string }) {
  const masked = usePrivacyMask()
  const tone =
    net > 0
      ? 'text-amber-400 bg-amber-950/40 border-amber-500/30'
      : net < 0
        ? 'text-emerald-400 bg-emerald-950/40 border-emerald-500/30'
        : 'text-zinc-400 bg-zinc-900/60 border-zinc-700'
  const sign = net > 0 ? '-' : net < 0 ? '+' : ''
  return (
    <span className={`shrink-0 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[11px] ${tone}`}>
      {label} {sign}
      {rupees(Math.abs(net), masked)}
      {suffix}
    </span>
  )
}

interface RadarViewProps {
  /** Jumps to this document's detail sheet in the Ledger tab. */
  onOpenDocument?: (doc: VaultDocument) => void
}

const SUGGESTED_CADENCES: Array<Pick<Cadence, 'title' | 'category' | 'frequencyMonths'>> = [
  { title: 'Water Purifier Filter Service', category: 'appliance', frequencyMonths: 6 },
  { title: 'Monthly SIP & Mandate Audit', category: 'finance', frequencyMonths: 1 },
  { title: 'Motorcycle / Vehicle Periodic Service', category: 'vehicle', frequencyMonths: 4 },
]

// Passports/licenses should start surfacing 6–12 months ahead of their real expiry, not just in the final 30 days.
const IDENTITY_LEAD_MONTHS = 9

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatCompactDate(dateStr: string): string {
  const [, month, day] = dateStr.split('-').map(Number)
  return `${MONTH_ABBR[month - 1]} ${day}`
}

/** e.g. "Oct 15 (5d)" / "Oct 2 (-3d)" — compact enough for a 1-line row. */
function formatCompactDue(dateStr: string, days: number): string {
  return `${formatCompactDate(dateStr)} (${days}d)`
}

/** The date used to decide WHEN a document starts appearing in the radar — not what's shown on the row. */
function getDocumentClassificationDate(doc: VaultDocument): string {
  if (doc.category === 'Identity' && doc.expiryDate) {
    return addMonthsIso(doc.expiryDate, -IDENTITY_LEAD_MONTHS)
  }
  return doc.expiryDate as string
}

interface CadenceRowProps {
  cadence: SavedCadence
  isCompleted: boolean
  isEditing: boolean
  onStartEdit: () => void
  onStopEdit: () => void
  /** Fires the full-screen shockwave from the given element. */
  onResolveFx: (el: HTMLElement | null) => void
}

function CadenceRow({ cadence, isCompleted, isEditing, onStartEdit, onStopEdit, onResolveFx }: CadenceRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isStamped, setIsStamped] = useState(false)
  const { shards, direction, isTriggered, isGlitching, burst } = useRowBurst(rowRef)

  const [editTitle, setEditTitle] = useState(cadence.title)
  const [editDueDate, setEditDueDate] = useState(cadence.nextDueDate)
  const [editAmount, setEditAmount] = useState(cadence.amount != null ? String(cadence.amount) : '')
  const [editFrequencyMonths, setEditFrequencyMonths] = useState(cadence.frequencyMonths)
  const [editFlow, setEditFlow] = useState<FlowType>(cadence.flowType ?? 'outgo')

  // Re-sync the edit form from the live record every time edit mode opens, so stale/discarded edits never linger.
  useEffect(() => {
    if (!isEditing) return
    setEditTitle(cadence.title)
    setEditDueDate(cadence.nextDueDate)
    setEditAmount(cadence.amount != null ? String(cadence.amount) : '')
    setEditFrequencyMonths(cadence.frequencyMonths)
    setEditFlow(cadence.flowType ?? 'outgo')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing])

  const days = getDaysUntil(cadence.nextDueDate)
  const status = getExpiryStatus(cadence.nextDueDate)
  const dueColorClass = isCompleted
    ? 'text-zinc-600'
    : status === 'expired'
      ? 'text-accent-crimson'
      : status === 'expiring-soon'
        ? 'text-accent-amber'
        : 'text-zinc-500'

  const handleToggle = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (isBusy) return
    setIsBusy(true)
    if (isCompleted) {
      triggerHapticPulse([20, 30])
      burst('in', async () => {
        await undoCadence(cadence)
        setIsBusy(false)
      })
      return
    }
    // Resolving: haptic + chirp + shockwave, hold the stamp, then tear the row away.
    triggerTacticalHaptic()
    playTacticalChirp()
    onResolveFx(rowRef.current)
    setIsStamped(true)
    setTimeout(() => {
      burst('out', async () => {
        await completeCadence(cadence)
        setIsStamped(false)
        setIsBusy(false)
      })
    }, RESOLVE_STAMP_MS)
  }

  const handleDelete = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    await db.cadences.delete(cadence.id)
    onStopEdit()
  }

  const handleEditPencil = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    onStartEdit()
  }

  const handleSaveEdit = async () => {
    if (!editTitle.trim()) return
    await db.cadences.update(cadence.id, {
      title: editTitle.trim(),
      nextDueDate: editDueDate,
      amount: editAmount.trim() ? Number(editAmount) : undefined,
      flowType: editAmount.trim() ? editFlow : undefined,
      // A changed due date re-anchors the day-of-month; an unchanged one keeps the original (e.g. a 31st).
      anchorDay:
        editDueDate === cadence.nextDueDate && cadence.anchorDay
          ? cadence.anchorDay
          : Number(editDueDate.slice(8, 10)) || undefined,
      frequencyMonths: editFrequencyMonths,
    })
    onStopEdit()
  }

  if (isEditing) {
    return (
      <div className="flex flex-col gap-2 border border-accent-cyan/40 bg-vault-card p-3 text-left">
        <input
          autoFocus
          type="text"
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          placeholder="Task title"
          className={cadenceInputClass}
        />
        <input
          type="date"
          value={editDueDate}
          onChange={(e) => setEditDueDate(e.target.value)}
          className={cadenceInputClass}
        />
        <input
          type="number"
          min={0}
          value={editAmount}
          onChange={(e) => setEditAmount(e.target.value)}
          placeholder="Amount (₹, optional)"
          className={cadenceInputClass}
        />
        <FlowToggle value={editFlow} onChange={setEditFlow} disabled={!editAmount.trim()} />

        <div className="flex flex-wrap gap-1.5">
          {FREQUENCY_OPTIONS.map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setEditFrequencyMonths(option.months)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                editFrequencyMonths === option.months
                  ? 'border-accent-cyan bg-accent-cyan/10 text-accent-cyan-bright'
                  : 'border-vault text-gray-400 hover:text-gray-200'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <ActionButton
            type="button"
            size="sm"
            disabled={!editTitle.trim()}
            onClick={handleSaveEdit}
            className="clip-chamfer rounded-none"
          >
            Save Changes
          </ActionButton>
          <ActionButton type="button" variant="secondary" size="sm" onClick={onStopEdit}>
            Cancel
          </ActionButton>
          <ActionButton
            type="button"
            variant="danger"
            size="sm"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={handleDelete}
            className="clip-chamfer rounded-none"
          >
            Delete Task
          </ActionButton>
        </div>
      </div>
    )
  }

  return (
    <div ref={rowRef} className="relative overflow-hidden">
      <div
        onClick={onStartEdit}
        className={`flex cursor-pointer items-start justify-between gap-2 px-3 py-2 text-left ${
          isGlitching ? 'animate-row-glitch' : ''
        }`}
      >
        <p className={`min-w-0 flex-1 line-clamp-2 text-left text-sm ${isCompleted ? 'text-zinc-500 line-through' : 'text-gray-100'}`}>
          {cadence.title}
        </p>

        <div className="flex shrink-0 items-center gap-2">
          {cadence.amount != null && (
            <SignedAmount amount={cadence.amount} flow={cadence.flowType ?? 'outgo'} dimmed={isCompleted} />
          )}

          <span className={`text-[11px] ${dueColorClass}`}>
            {isCompleted
              ? cadence.frequencyMonths > 0
                ? `Next: ${formatCompactDate(cadence.nextDueDate)}`
                : 'Done'
              : formatCompactDue(cadence.nextDueDate, days)}
          </span>

          <button
            type="button"
            onClick={handleEditPencil}
            aria-label="Edit task"
            className="shrink-0 text-zinc-500 hover:text-accent-cyan-bright"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          {isCompleted && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Delete task"
              className="shrink-0 text-zinc-500 hover:text-accent-crimson"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          <RowShatterButton isChecked={isCompleted} disabled={isBusy} onClick={handleToggle} />
        </div>
      </div>

      {isStamped && <ResolvedStamp />}
      {isGlitching && <RowGlitchScanline />}
      <RowBurstOverlay shards={shards} direction={direction} isTriggered={isTriggered} />
    </div>
  )
}

interface DocumentRadarRowProps {
  doc: VaultDocument
  isAcknowledged: boolean
  anchorDay: number
  onOpen?: (doc: VaultDocument) => void
  onResolveFx: (el: HTMLElement | null) => void
}

function DocumentRadarRow({ doc, isAcknowledged, anchorDay, onOpen, onResolveFx }: DocumentRadarRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isStamped, setIsStamped] = useState(false)
  const { shards, direction, isTriggered, isGlitching, burst } = useRowBurst(rowRef)
  const cashflow = getDocumentCashflow(doc)

  const displayDate = doc.expiryDate as string
  const days = getDaysUntil(displayDate)
  const status = getExpiryStatus(displayDate)
  const dueColorClass = isAcknowledged
    ? 'text-zinc-600'
    : status === 'expired'
      ? 'text-accent-crimson'
      : status === 'expiring-soon'
        ? 'text-accent-amber'
        : 'text-zinc-500'

  const handleAcknowledge = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (isBusy) return
    setIsBusy(true)
    if (isAcknowledged) {
      triggerHapticPulse([20, 30])
      burst('in', async () => {
        await db.documents.update(doc.id, { radarAcknowledgedUntil: undefined })
        setIsBusy(false)
      })
      return
    }
    triggerTacticalHaptic()
    playTacticalChirp()
    onResolveFx(rowRef.current)
    setIsStamped(true)
    setTimeout(() => {
      burst('out', async () => {
        const bucket = resolveRadarBucket(toRecurringItem({ kind: 'document', doc }), new Date(), anchorDay)
        await db.documents.update(doc.id, { radarAcknowledgedUntil: getSnoozeBoundaryIso(bucket, anchorDay) })
        setIsStamped(false)
        setIsBusy(false)
      })
    }, RESOLVE_STAMP_MS)
  }

  return (
    <div ref={rowRef} className="relative overflow-hidden">
      <div
        onClick={() => !isAcknowledged && onOpen?.(doc)}
        className={`flex items-start justify-between gap-2 px-3 py-2 text-left ${
          isAcknowledged ? '' : 'cursor-pointer'
        } ${isGlitching ? 'animate-row-glitch' : ''}`}
      >
        <div className="min-w-0 flex-1 text-left">
          <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-accent-cyan-bright">
            [DOC: {doc.category.toUpperCase()}]
          </span>
          <p className={`line-clamp-2 text-sm ${isAcknowledged ? 'text-zinc-500 line-through' : 'text-gray-100'}`}>
            {doc.title}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {cashflow ? (
            <SignedAmount amount={cashflow.amount} flow={cashflow.flow} dimmed={isAcknowledged} />
          ) : (
            <span className={`font-mono text-xs font-bold ${isAcknowledged ? 'text-zinc-600' : 'text-gray-500'}`}>—</span>
          )}
          <span className={`text-[11px] ${dueColorClass}`}>{formatCompactDue(displayDate, days)}</span>
          <RowShatterButton isChecked={isAcknowledged} disabled={isBusy} onClick={handleAcknowledge} />
        </div>
      </div>

      {isStamped && <ResolvedStamp />}
      {isGlitching && <RowGlitchScanline />}
      <RowBurstOverlay shards={shards} direction={direction} isTriggered={isTriggered} />
    </div>
  )
}

interface HouseholdRadarRowProps {
  entry: HouseholdTimelineItem
  onOpen: (recordId: string) => void
}

const CATEGORY_TAGS: Record<string, string> = {
  identity: 'ID',
  health: 'HEALTH',
  life: 'LIFE',
  banking: 'BANK',
  investments: 'INVEST',
  vehicles: 'VEHICLE',
  property: 'PROPERTY',
  next_of_kin: 'NEXT OF KIN',
}

/** A household record's expiry on the Radar. Read-only here: tapping opens the record so the date can be renewed there. */
function HouseholdRadarRow({ entry, onOpen }: HouseholdRadarRowProps) {
  const days = getDaysUntil(entry.expiryDate)
  const status = getExpiryStatus(entry.expiryDate)
  const dueColorClass =
    status === 'expired' ? 'text-accent-crimson' : status === 'expiring-soon' ? 'text-accent-amber' : 'text-zinc-500'

  return (
    <button
      type="button"
      onClick={() => onOpen(entry.recordId)}
      className="flex w-full items-start justify-between gap-2 px-3 py-2 text-left active:bg-zinc-900 touch-manipulation"
    >
      <div className="min-w-0 flex-1 text-left">
        <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-accent-cyan-bright">
          [HOUSEHOLD: {CATEGORY_TAGS[entry.category] ?? entry.category.toUpperCase()}]
        </span>
        <p className="line-clamp-2 text-sm text-gray-100">{entry.title}</p>
        {entry.badge && (
          <span
            className={`mt-1 inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide ${
              entry.badge === 'urgent'
                ? 'border-rose-500/50 bg-rose-950/40 text-rose-400'
                : 'border-amber-500/50 bg-amber-950/40 text-amber-400'
            }`}
          >
            {entry.badge === 'urgent' ? 'Urgent' : 'Renewal due'}
          </span>
        )}
      </div>
      <span className={`shrink-0 text-[11px] ${dueColorClass}`}>{formatCompactDue(entry.expiryDate, days)}</span>
    </button>
  )
}

type RadarRowItem =
  | { kind: 'cadence'; id: string; classificationDate: string; cadence: SavedCadence }
  | { kind: 'document'; id: string; classificationDate: string; doc: VaultDocument }
  | { kind: 'household'; id: string; classificationDate: string; entry: HouseholdTimelineItem }

/** Adapts a Radar row to the lifecycle engine's shape. Documents aren't recurring: their (lead-adjusted) expiry is the due date. */
function toRecurringItem(item: Pick<RadarRowItem, 'kind'> & { cadence?: SavedCadence; doc?: VaultDocument; entry?: HouseholdTimelineItem }): RecurringItem {
  if (item.kind === 'cadence' && item.cadence) {
    const { cadence } = item
    return {
      id: `cadence-${cadence.id}`,
      title: cadence.title,
      amount: cadence.amount ?? 0,
      frequencyMonths: cadence.frequencyMonths,
      nextDueDate: cadence.nextDueDate,
      lastPaidDate: cadence.lastPaidDate,
      isCompletedForCycle: false,
      category: cadence.category,
      type: cadence.flowType === 'incoming' ? 'INCOMING' : 'OUTGO',
    }
  }
  if (item.kind === 'household' && item.entry) {
    // Same horizon rules as documents: the (lead-adjusted) date is the due date, with a 30-day lead window.
    return {
      id: item.entry.id,
      title: item.entry.title,
      amount: 0,
      frequencyMonths: 12,
      leadTimeDays: 30,
      nextDueDate: item.entry.classificationDate,
      isCompletedForCycle: false,
      category: item.entry.category,
    }
  }
  const doc = item.doc as VaultDocument
  return {
    id: `document-${doc.id}`,
    title: doc.title,
    amount: 0,
    frequencyMonths: 12,
    leadTimeDays: 30,
    nextDueDate: getDocumentClassificationDate(doc),
    isCompletedForCycle: false,
    category: doc.category,
  }
}

const BUCKET_SECTIONS: { id: Exclude<CycleBucket, 'DORMANT_FUTURE'>; label: string }[] = [
  { id: 'THIS_CYCLE', label: 'This Cycle' },
  { id: 'NEXT_CYCLE', label: 'Next Cycle' },
]

const hasExpiry = (doc: VaultDocument) => Boolean(doc.expiryDate)

export function RadarView({ onOpenDocument }: RadarViewProps) {
  const expiringDocuments = useLegacyDocuments(hasExpiry)
  const { canWrite, isLocalSpace } = useLensAccess()
  // Cadences are this device's own tasks and carry no sharing flags: a paired vault and the read-only Trusted lens never show them.
  const ownCadences = canWrite && isLocalSpace
  const allCadences = useLiveQuery(() => (ownCadences ? db.cadences.toArray() : []), [ownCadences])
  const householdRecords = useHouseholdRecords()
  const householdMembers = useHouseholdMembers()
  const householdAssets = useHouseholdAssets()
  const [openRecordId, setOpenRecordId] = useState<string | null>(null)
  const [anchorDay, setAnchorDay] = useState(() => getStoredAnchorDay())
  const [isDormantExpanded, setIsDormantExpanded] = useState(false)
  const [isCompletedExpanded, setIsCompletedExpanded] = useState(false)
  const [editingCadenceId, setEditingCadenceId] = useState<number | null>(null)
  const shockwave = useShockwave()
  const fireShockwave = (el: HTMLElement | null) => {
    const rect = el?.getBoundingClientRect()
    shockwave.fire(rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined)
  }

  const today = todayIso()
  // Only one-time tasks are archived when completed. A recurring task has already rolled to its next due
  // date, so it stays on the Radar (even if an older version left an undo snapshot on it).
  const isArchived = (c: SavedCadence) => c.frequencyMonths === 0 && Boolean(c.pendingUndo)
  const activeCadences = ((allCadences ?? []) as SavedCadence[]).filter((c) => !isArchived(c))
  const completedCadences = ((allCadences ?? []) as SavedCadence[]).filter(isArchived)

  const isDocumentAcknowledged = (doc: VaultDocument) => Boolean(doc.radarAcknowledgedUntil && doc.radarAcknowledgedUntil >= today)

  // Household expiries (read-only). A record migrated from a legacy document replaces that document's row so the same
  // expiry isn't listed twice — unless the document is currently acknowledged, in which case it stays under Completed.
  const timeline = buildHouseholdTimeline(householdRecords ?? [], householdMembers ?? [], householdAssets ?? [])
  // The record is the source of truth for its legacy document from the moment it exists, even if its expiry was since cleared.
  const legacyIdsOnTimeline = new Set((householdRecords ?? []).filter((r) => r.legacyDocumentId).map((r) => Number(r.legacyDocumentId)))
  const ackedLegacy = new Set((expiringDocuments ?? []).filter(isDocumentAcknowledged).map((d) => d.id))
  const supersededLegacyIds = new Set([...legacyIdsOnTimeline].filter((id) => !ackedLegacy.has(id)))
  const visibleTimeline = timeline.filter((t) => {
    const legacyId = (householdRecords ?? []).find((r) => r.id === t.recordId)?.legacyDocumentId
    return !(legacyId && ackedLegacy.has(Number(legacyId)))
  })

  const radarDocuments = (expiringDocuments ?? []).filter((doc) => !supersededLegacyIds.has(doc.id))
  const activeDocuments = radarDocuments.filter((doc) => !isDocumentAcknowledged(doc))
  const acknowledgedDocuments = radarDocuments.filter(isDocumentAcknowledged)

  const activeItems: RadarRowItem[] = [
    ...activeCadences.map((cadence) => ({
      kind: 'cadence' as const,
      id: `cadence-${cadence.id}`,
      classificationDate: cadence.nextDueDate,
      cadence,
    })),
    ...activeDocuments.map((doc) => ({
      kind: 'document' as const,
      id: `document-${doc.id}`,
      classificationDate: getDocumentClassificationDate(doc),
      doc,
    })),
    ...visibleTimeline.map((entry) => ({
      kind: 'household' as const,
      id: entry.id,
      classificationDate: entry.classificationDate,
      entry,
    })),
  ].sort((a, b) => a.classificationDate.localeCompare(b.classificationDate))

  const now = new Date()
  const bucketOf = (item: RadarRowItem) => resolveRadarBucket(toRecurringItem(item), now, anchorDay)
  const itemsIn = (bucket: CycleBucket) => activeItems.filter((item) => bucketOf(item) === bucket)
  const dormantItems = itemsIn('DORMANT_FUTURE')

  const isEmpty = allCadences !== undefined && allCadences.length === 0 && activeItems.length === 0

  const renderActiveRow = (item: RadarRowItem) =>
    item.kind === 'cadence' ? (
      <CadenceRow
        key={item.id}
        cadence={item.cadence}
        isCompleted={false}
        isEditing={editingCadenceId === item.cadence.id}
        onStartEdit={() => setEditingCadenceId(item.cadence.id)}
        onStopEdit={() => setEditingCadenceId((prev) => (prev === item.cadence.id ? null : prev))}
        onResolveFx={fireShockwave}
      />
    ) : item.kind === 'household' ? (
      <HouseholdRadarRow key={item.id} entry={item.entry} onOpen={setOpenRecordId} />
    ) : (
      <DocumentRadarRow key={item.id} doc={item.doc} isAcknowledged={false} anchorDay={anchorDay} onOpen={onOpenDocument} onResolveFx={fireShockwave} />
    )

  const handleAnchorChange = (day: number) => {
    setAnchorDay(day)
    setStoredAnchorDay(day)
  }

  const handleInitializeSuggested = async () => {
    const todayStr = todayIso()
    await db.cadences.bulkAdd(
      SUGGESTED_CADENCES.map((suggested) => ({
        ...suggested,
        lastCompletedDate: todayStr,
        nextDueDate: addMonthsIso(todayStr, suggested.frequencyMonths),
        anchorDay: Number(addMonthsIso(todayStr, suggested.frequencyMonths).slice(8, 10)),
        history: [],
      }))
    )
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-6 overflow-x-hidden text-left">
      <div className="text-left">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-100">
          <Radar className="h-5 w-5 text-accent-cyan-bright" />
          Household Radar
        </h1>
        <p className="mt-0.5 text-left text-xs text-gray-400">
          Active dues and recurring household operations — fully offline.
        </p>
        <div className="mt-2 flex w-full items-center justify-between gap-2 overflow-hidden whitespace-nowrap">
          <span className="min-w-0 truncate rounded border border-cyan-500/30 bg-cyan-950/30 px-2 py-0.5 font-mono text-[11px] text-cyan-400">
            [ CYCLE: {formatCycleRange(getCurrentCycleWindow(anchorDay)).replace(' – ', ' - ')} ]
          </span>
          <label className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-zinc-500">
            STARTS
            <select
              aria-label="Cycle start day"
              value={anchorDay}
              onChange={(e) => handleAnchorChange(Number(e.target.value))}
              className="rounded-none border border-vault bg-[#0D0F14] px-1.5 py-1 text-xs text-gray-100 focus:border-accent-cyan focus:outline-none"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                <option key={day} value={day} className="bg-vault-card">
                  {day}
                  {ordinalSuffix(day)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {ownCadences && <QuickAddCadenceBar />}

      <section className="flex flex-col gap-3 text-left">
        {allCadences === undefined && <p className="py-6 text-left text-sm text-gray-500">Loading…</p>}

        {isEmpty && ownCadences && (
          <div className="flex flex-col items-start gap-3 border border-dashed border-vault px-3 py-8 text-left">
            <p className="text-sm font-medium text-gray-300">Nothing on the radar yet</p>
            <ActionButton
              type="button"
              variant="secondary"
              size="sm"
              icon={<Sparkles className="h-4 w-4" />}
              onClick={handleInitializeSuggested}
            >
              Initialize Suggested Cadences
            </ActionButton>
          </div>
        )}

        {BUCKET_SECTIONS.map((section) => {
          const items = itemsIn(section.id)
          if (items.length === 0) return null
          // Each cycle's net is computed from its own items only — Next Cycle is never blended into This Cycle's total.
          const net = sectionNet(items)
          return (
            <div key={section.id} className="flex flex-col gap-2 text-left">
              <div className="flex w-full items-center justify-between gap-2 overflow-hidden whitespace-nowrap">
                <span className="min-w-0 truncate text-sm font-semibold text-zinc-200">{section.label}</span>
                {net !== null &&
                  (section.id === 'THIS_CYCLE' ? <NetBadge net={net} /> : <NetBadge net={net} label="[ NEXT CYCLE NET:" suffix=" ]" />)}
              </div>
              <div className="clip-chamfer-sm divide-y divide-vault border border-vault bg-vault-card">
                {items.map(renderActiveRow)}
              </div>
            </div>
          )
        })}

        {dormantItems.length > 0 && (
          <div className="flex flex-col gap-2 text-left">
            <button
              type="button"
              onClick={() => setIsDormantExpanded((v) => !v)}
              aria-expanded={isDormantExpanded}
              className="flex w-full items-center gap-1.5 overflow-hidden whitespace-nowrap text-left font-mono text-[11px] font-semibold tracking-wider text-zinc-500 hover:text-zinc-300"
            >
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isDormantExpanded ? '' : '-rotate-90'}`} />
              <span className="truncate">[ // DORMANT HORIZONS ({dormantItems.length}) ]</span>
            </button>
            {isDormantExpanded && (
              <div className="clip-chamfer-sm divide-y divide-vault border border-vault bg-vault-card opacity-80">
                {dormantItems.map(renderActiveRow)}
              </div>
            )}
          </div>
        )}
      </section>

      {(completedCadences.length > 0 || acknowledgedDocuments.length > 0) && (
        <section className="flex flex-col gap-2 text-left">
          <button
            type="button"
            onClick={() => setIsCompletedExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-left text-sm font-semibold uppercase tracking-wide text-gray-400 hover:text-gray-200"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${isCompletedExpanded ? '' : '-rotate-90'}`} />
            Completed
          </button>

          {isCompletedExpanded && (
            <div className="clip-chamfer-sm divide-y divide-vault border border-vault bg-vault-card">
              {completedCadences.map((cadence) => (
                <CadenceRow
                  key={cadence.id}
                  cadence={cadence}
                  isCompleted
                  isEditing={editingCadenceId === cadence.id}
                  onStartEdit={() => setEditingCadenceId(cadence.id)}
                  onStopEdit={() => setEditingCadenceId((prev) => (prev === cadence.id ? null : prev))}
                  onResolveFx={fireShockwave}
                />
              ))}
              {acknowledgedDocuments.map((doc) => (
                <DocumentRadarRow
                  key={doc.id}
                  doc={doc}
                  isAcknowledged
                  anchorDay={anchorDay}
                  onOpen={onOpenDocument}
                  onResolveFx={fireShockwave}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {shockwave.overlay}

      {openRecordId !== null &&
        (() => {
          const record = (householdRecords ?? []).find((r) => r.id === openRecordId)
          return record ? (
            <RecordDrawer
              record={record}
              members={householdMembers ?? []}
              assets={householdAssets ?? []}
              onClose={() => setOpenRecordId(null)}
            />
          ) : null
        })()}
    </div>
  )
}
