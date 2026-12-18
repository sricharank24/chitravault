import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords, useLegacyDocuments, useLensAccess } from '../utils/personaLens'
import { MASK, usePrivacyMask } from '../utils/privacyMode'
import { useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarPlus, ChevronDown, Sparkles, Trash2 } from 'lucide-react'
import { db, type Cadence, type VaultDocument } from '../db'
import { ActionButton } from '../components/ui/ActionButton'
import { getDaysUntil } from '../components/documents/expiryStatus'
import { FlowToggle } from '../components/ui/FlowToggle'
import { getDocumentCashflow, type FlowType } from '../utils/recordSchemas'
import { buildHouseholdTimeline, type HouseholdTimelineItem } from '../utils/householdTimeline'
import { RecordDrawer } from '../components/household/RecordDrawer'
import { QuickAddCadenceBar, FREQUENCY_OPTIONS, cadenceInputClass, type CadencePrefill } from '../components/QuickAddCadenceBar'
import { completeCadence, undoCadence } from '../utils/cadenceActions'
import { addMonthsIso, todayIso } from '../utils/cadenceDates'
import { downloadIcs } from '../utils/ics'
import { FeatureHintBanner } from '../components/common/FeatureHintBanner'
import { HorizonArc } from '../components/schedule/HorizonArc'
import { buildWindows, horizonOf, HORIZONS, windowLabel, type HorizonId } from '../utils/horizons'
import { getStoredAnchorDay } from '../utils/radarCycles'

type SavedCadence = Cadence & { id: number }

const rupees = (amount: number, masked = false) => (masked ? MASK : `₹${amount.toLocaleString('en-IN')}`)

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatCompactDate(dateStr: string): string {
  const [, month, day] = dateStr.split('-').map(Number)
  return `${MONTH_ABBR[month - 1]} ${day}`
}

/** e.g. "Dec 10 • in 2d" / "Dec 2 • 3d overdue" / "Dec 10 • today". */
function formatDue(dateStr: string): string {
  const days = getDaysUntil(dateStr)
  const relative = days === 0 ? 'today' : days > 0 ? `in ${days}d` : `${-days}d overdue`
  return `${formatCompactDate(dateStr)} • ${relative}`
}

/** Passports and licences surface 9 months before they expire, as before. */
const IDENTITY_LEAD_MONTHS = 9
function getDocumentClassificationDate(doc: VaultDocument): string {
  return doc.category === 'Identity' && doc.expiryDate ? addMonthsIso(doc.expiryDate, -IDENTITY_LEAD_MONTHS) : (doc.expiryDate as string)
}

const CATEGORY_TAGS: Record<string, string> = {
  identity: 'ID', health: 'HEALTH', life: 'LIFE', banking: 'BANK', investments: 'INVEST', vehicles: 'VEHICLE', property: 'PROPERTY', next_of_kin: 'NEXT OF KIN',
}

// --- Card pieces -------------------------------------------------------------------------------

const calendarButton =
  'micro-label flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 !font-semibold text-slate-200 active:bg-white/10 touch-manipulation'
const markPaidButton =
  'micro-label flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/[0.12] px-2 !font-semibold text-emerald-300 active:bg-emerald-500/20 disabled:opacity-60 touch-manipulation'

function CardShell({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <article className="sched-card">
      {children}
      <div className="mt-2 border-t border-white/[0.08] pt-2">{footer}</div>
    </article>
  )
}

function TitleRow({ title, date, dimmed }: { title: string; date: string; dimmed?: boolean }) {
  const overdue = getDaysUntil(date) < 0 && !dimmed
  return (
    <span className="flex items-start justify-between gap-3">
      <span className={`min-w-0 flex-1 break-words text-sm font-semibold leading-snug ${dimmed ? 'text-slate-500 line-through' : 'text-white'}`}>{title}</span>
      <span className={`shrink-0 whitespace-nowrap text-xs tabular-nums ${overdue ? 'text-[color:var(--danger)]' : 'text-[color:var(--accent-gold)]'}`}>{formatDue(date)}</span>
    </span>
  )
}

function Amount({ amount, flow }: { amount: number; flow: FlowType }) {
  const masked = usePrivacyMask()
  return (
    <span className={`font-mono text-sm font-bold tabular-nums ${flow === 'incoming' ? 'text-[color:var(--success)]' : 'text-[color:var(--text-primary)]'}`}>
      {flow === 'incoming' ? '+' : '-'}
      {rupees(amount, masked)}
    </span>
  )
}

/** "Mark Paid" for money going out, "Mark Received" for money coming in, "Done" for a task with no amount. */
function completionLabels(c: Pick<Cadence, 'amount' | 'flowType'>): { button: string; done: string } {
  if (!c.amount || c.amount <= 0) return { button: 'Done', done: 'Marked Done' }
  return (c.flowType ?? 'outgo') === 'incoming' ? { button: 'Mark Received', done: 'Marked Received' } : { button: 'Mark Paid', done: 'Marked Paid' }
}

interface CadenceRowProps {
  cadence: SavedCadence
  isCompleted: boolean
  isEditing: boolean
  onStartEdit: () => void
  onStopEdit: () => void
  canDelete: boolean
  /** Opens the composer pre-filled from this task. */
  onDuplicate: (prefill: Omit<CadencePrefill, 'nonce'>) => void
  /** Reports a completion so the screen can confirm it. */
  onCompleted: (message: string) => void
}

function CadenceRow({ cadence, isCompleted, isEditing, onStartEdit, onStopEdit, canDelete, onDuplicate, onCompleted }: CadenceRowProps) {
  const [isBusy, setIsBusy] = useState(false)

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


  const handleDelete = async (event?: MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation()
    await db.cadences.delete(cadence.id)
    onStopEdit()
  }

  const prefillFromEdit = (advanceMonth: boolean): Omit<CadencePrefill, 'nonce'> => ({
    title: editTitle.trim(),
    dueDate: advanceMonth && editDueDate ? addMonthsIso(editDueDate, 1) : editDueDate,
    frequencyMonths: editFrequencyMonths,
    amount: editAmount.trim(),
    flow: editFlow,
    keepPrivate: Boolean(cadence.isPrivate),
  })

  const handleSaveEdit = async (andAnother = false) => {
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
    // Save & Add Another: the saved task stays, and a copy opens in the composer a month later (it gets its own id and syncId).
    if (andAnother) onDuplicate(prefillFromEdit(true))
  }


  const markPaid = async () => {
    if (isBusy) return
    setIsBusy(true)
    navigator.vibrate?.(10) // haptic tick only: no sound
    try {
      await completeCadence(cadence)
      onCompleted(completionLabels(cadence).done)
    } finally {
      setIsBusy(false)
    }
  }

  const undo = async () => {
    if (isBusy) return
    setIsBusy(true)
    try {
      await undoCadence(cadence)
    } finally {
      setIsBusy(false)
    }
  }

  if (isEditing) {
    return (
      <div className="sched-card flex flex-col gap-2 !border-[color:var(--accent-gold)]/40 text-left">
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
            onClick={() => void handleSaveEdit()}
          >
            Save Changes
          </ActionButton>
          <ActionButton type="button" variant="secondary" size="sm" disabled={!editTitle.trim()} onClick={() => void handleSaveEdit(true)}>
            Save &amp; Add Another
          </ActionButton>
          <ActionButton type="button" variant="secondary" size="sm" disabled={!editTitle.trim()} onClick={() => { onStopEdit(); onDuplicate(prefillFromEdit(false)) }}>
            Duplicate
          </ActionButton>
          <ActionButton type="button" variant="secondary" size="sm" onClick={onStopEdit}>
            Cancel
          </ActionButton>
          {canDelete && <ActionButton
            type="button"
            variant="danger"
            size="sm"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={handleDelete}
            
          >
            Delete Task
          </ActionButton>}
        </div>
      </div>
    )
  }

  const date = cadence.nextDueDate
  return (
    <CardShell
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => downloadIcs(cadence.title, date, `${cadence.title} is due on ${date}.`)} className={calendarButton}>
            <CalendarPlus className="h-3.5 w-3.5" /> Add to Calendar
          </button>
          {isCompleted ? (
            <button type="button" onClick={() => void undo()} disabled={isBusy} className={calendarButton}>
              Undo
            </button>
          ) : (
            <button type="button" onClick={() => void markPaid()} disabled={isBusy} className={markPaidButton}>
              ✓ {completionLabels(cadence).button}
            </button>
          )}
        </div>
      }
    >
      <button type="button" onClick={onStartEdit} className="block w-full space-y-1.5 text-left touch-manipulation">
        <TitleRow title={cadence.title} date={date} dimmed={isCompleted} />
        <span className="flex items-center justify-between gap-2 text-xs text-slate-400">
          {cadence.amount != null ? <Amount amount={cadence.amount} flow={cadence.flowType ?? 'outgo'} /> : <span>{cadence.frequencyMonths > 0 ? `Repeats every ${cadence.frequencyMonths} month${cadence.frequencyMonths === 1 ? '' : 's'}` : 'One-time reminder'}</span>}
          {isCompleted && canDelete && (
            <span role="button" tabIndex={0} aria-label="Delete task" onClick={(e) => { e.stopPropagation(); void handleDelete() }} onKeyDown={(e) => e.key === 'Enter' && void handleDelete()} className="shrink-0 text-slate-500 hover:text-rose-400">
              <Trash2 className="h-4 w-4" />
            </span>
          )}
        </span>
      </button>
    </CardShell>
  )
}

interface DocumentRadarRowProps {
  doc: VaultDocument
  isAcknowledged: boolean
  onOpen?: (doc: VaultDocument) => void
}

function DocumentRadarRow({ doc, isAcknowledged, onOpen }: DocumentRadarRowProps) {
  const cashflow = getDocumentCashflow(doc)
  const date = doc.expiryDate as string
  return (
    <CardShell
      footer={
        isAcknowledged ? (
          <button type="button" onClick={() => void db.documents.update(doc.id, { radarAcknowledgedUntil: undefined })} className={`${calendarButton} w-full`}>
            Restore to Schedule
          </button>
        ) : (
          <button type="button" onClick={() => downloadIcs(`${doc.title} - renewal`, date, `${doc.title} expires on ${date}.`)} className={`${calendarButton} w-full`}>
            <CalendarPlus className="h-3.5 w-3.5" /> Add to Calendar
          </button>
        )
      }
    >
      <button type="button" onClick={() => !isAcknowledged && onOpen?.(doc)} className="block w-full space-y-1.5 text-left touch-manipulation">
        <TitleRow title={doc.title} date={date} dimmed={isAcknowledged} />
        <span className="flex items-center gap-2 text-xs text-slate-400">
          <span>{doc.category}</span>
          {cashflow && <Amount amount={cashflow.amount} flow={cashflow.flow} />}
        </span>
      </button>
    </CardShell>
  )
}

function HouseholdRadarRow({ entry, onOpen }: { entry: HouseholdTimelineItem; onOpen: (recordId: string) => void }) {
  return (
    <CardShell
      footer={
        <button type="button" onClick={() => downloadIcs(`${entry.title} - renewal`, entry.expiryDate, `${entry.title} expires on ${entry.expiryDate}.`)} className={`${calendarButton} w-full`}>
          <CalendarPlus className="h-3.5 w-3.5" /> Add to Calendar
        </button>
      }
    >
      <button type="button" onClick={() => onOpen(entry.recordId)} className="block w-full space-y-1.5 text-left touch-manipulation">
        <TitleRow title={entry.title} date={entry.expiryDate} />
        <span className="flex items-center gap-2 text-xs text-slate-400">
          <span>{CATEGORY_TAGS[entry.category] ?? entry.category}</span>
          {entry.badge && <span className={entry.badge === 'urgent' ? 'text-[color:var(--danger)]' : 'text-[color:var(--accent-gold)]'}>{entry.badge === 'urgent' ? 'Urgent' : 'Renewal due'}</span>}
        </span>
      </button>
    </CardShell>
  )
}

type RadarRowItem =
  | { kind: 'cadence'; id: string; classificationDate: string; cadence: SavedCadence }
  | { kind: 'document'; id: string; classificationDate: string; doc: VaultDocument }
  | { kind: 'household'; id: string; classificationDate: string; entry: HouseholdTimelineItem }

const SUGGESTED_CADENCES: Array<Pick<Cadence, 'title' | 'category' | 'frequencyMonths'>> = [
  { title: 'Water Purifier Filter Service', category: 'appliance', frequencyMonths: 6 },
  { title: 'Monthly SIP & Mandate Audit', category: 'finance', frequencyMonths: 1 },
  { title: 'Motorcycle / Vehicle Periodic Service', category: 'vehicle', frequencyMonths: 4 },
]

const hasExpiry = (doc: VaultDocument) => Boolean(doc.expiryDate)

interface RadarViewProps {
  /** Jumps to this document's detail sheet in the Ledger tab. */
  onOpenDocument?: (doc: VaultDocument) => void
}

export function RadarView({ onOpenDocument }: RadarViewProps) {
  const expiringDocuments = useLegacyDocuments(hasExpiry)
  const { canWrite, space } = useLensAccess()
  const masked = usePrivacyMask()
  // Cadences are this device's own reminders (they never sync). Owner and Co-Owner can add and see them; read-only Trusted cannot.
  const ownCadences = canWrite
  // A paired vault shows its shared schedule (the owner's and Co-Owners' tasks); your own space shows your own.
  const spaceKey = space.kind === 'external' ? space.vaultId : ''
  const allCadences = useLiveQuery(async () => (ownCadences ? (await db.cadences.toArray()).filter((c) => (spaceKey ? c.sourceVaultId === spaceKey : !c.sourceVaultId)) : []), [ownCadences, spaceKey])
  // A Co-Owner may delete only tasks they kept private; shared ones belong to everyone.
  const canDeleteTask = (c: Cadence) => space.kind === 'local' || Boolean(c.isPrivate)
  const householdRecords = useHouseholdRecords()
  const householdMembers = useHouseholdMembers()
  const householdAssets = useHouseholdAssets()
  const [openRecordId, setOpenRecordId] = useState<string | null>(null)
  const [isCompletedExpanded, setIsCompletedExpanded] = useState(false)
  const [editingCadenceId, setEditingCadenceId] = useState<number | null>(null)
  const [horizon, setHorizon] = useState<HorizonId>('current')
  const [prefill, setPrefill] = useState<CadencePrefill | undefined>()
  const [toast, setToast] = useState<string | null>(null)
  const showToast = (message: string) => {
    setToast(message)
    setTimeout(() => setToast(null), 2200)
  }
  const duplicate = (values: Omit<CadencePrefill, 'nonce'>) => {
    setPrefill({ ...values, nonce: Date.now() })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  // The Billing Cycle Start Day lives in Settings; read when the tab opens.
  const [anchorDay] = useState(getStoredAnchorDay)

  const today = todayIso()
  // Only one-time tasks are archived when completed; a recurring task rolls to its next date and stays.
  const isArchived = (c: SavedCadence) => c.frequencyMonths === 0 && Boolean(c.pendingUndo)
  const activeCadences = ((allCadences ?? []) as SavedCadence[]).filter((c) => !isArchived(c))
  const completedCadences = ((allCadences ?? []) as SavedCadence[]).filter(isArchived)
  const isDocumentAcknowledged = (doc: VaultDocument) => Boolean(doc.radarAcknowledgedUntil && doc.radarAcknowledgedUntil >= today)

  // A household record replaces the legacy document it was migrated from, so one expiry is never listed twice.
  const timeline = buildHouseholdTimeline(householdRecords ?? [], householdMembers ?? [], householdAssets ?? [])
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
    ...activeCadences.map((cadence) => ({ kind: 'cadence' as const, id: `cadence-${cadence.id}`, classificationDate: cadence.nextDueDate, cadence })),
    ...activeDocuments.map((doc) => ({ kind: 'document' as const, id: `document-${doc.id}`, classificationDate: getDocumentClassificationDate(doc), doc })),
    ...visibleTimeline.map((entry) => ({ kind: 'household' as const, id: entry.id, classificationDate: entry.classificationDate, entry })),
  ]

  const windows = buildWindows(anchorDay)
  const dueDateOf = (item: RadarRowItem) => (item.kind === 'cadence' ? item.cadence.nextDueDate : item.kind === 'document' ? (item.doc.expiryDate as string) : item.entry.expiryDate)
  const counts = Object.fromEntries(HORIZONS.map((h) => [h.id, activeItems.filter((i) => horizonOf(dueDateOf(i), windows) === h.id).length])) as Record<HorizonId, number>
  const deckItems = activeItems.filter((i) => horizonOf(dueDateOf(i), windows) === horizon).sort((a, b) => dueDateOf(a).localeCompare(dueDateOf(b)))
  // Net due for the horizon: money going out minus money coming in (receivables / income reduce what you owe).
  const flows = deckItems.map((item) =>
    item.kind === 'cadence'
      ? item.cadence.amount
        ? { amount: item.cadence.amount, flow: item.cadence.flowType ?? 'outgo' }
        : null
      : item.kind === 'document'
        ? getDocumentCashflow(item.doc)
        : null,
  )
  const outflow = flows.reduce((sum, c) => (c && c.flow !== 'incoming' ? sum + c.amount : sum), 0)
  const inflow = flows.reduce((sum, c) => (c && c.flow === 'incoming' ? sum + c.amount : sum), 0)
  const netDue = outflow - inflow
  const hubTotal =
    inflow > 0
      ? `Net ${netDue < 0 ? '+' : ''}${rupees(Math.abs(netDue), masked)}` // a negative net means more is coming in than going out
      : outflow > 0
        ? rupees(outflow, masked)
        : ''

  const isEmpty = allCadences !== undefined && allCadences.length === 0 && activeItems.length === 0

  const renderRow = (item: RadarRowItem) =>
    item.kind === 'cadence' ? (
      <CadenceRow
        key={item.id}
        cadence={item.cadence}
        isCompleted={false}
        isEditing={editingCadenceId === item.cadence.id}
        onStartEdit={() => setEditingCadenceId(item.cadence.id)}
        onStopEdit={() => setEditingCadenceId((prev) => (prev === item.cadence.id ? null : prev))}
        canDelete={canDeleteTask(item.cadence)}
        onDuplicate={duplicate}
        onCompleted={showToast}
      />
    ) : item.kind === 'household' ? (
      <HouseholdRadarRow key={item.id} entry={item.entry} onOpen={setOpenRecordId} />
    ) : (
      <DocumentRadarRow key={item.id} doc={item.doc} isAcknowledged={false} onOpen={onOpenDocument} />
    )

  const handleInitializeSuggested = async () => {
    const todayStr = todayIso()
    await db.cadences.bulkAdd(
      SUGGESTED_CADENCES.map((suggested) => ({
        ...suggested,
        lastCompletedDate: todayStr,
        nextDueDate: addMonthsIso(todayStr, suggested.frequencyMonths),
        anchorDay: Number(addMonthsIso(todayStr, suggested.frequencyMonths).slice(8, 10)),
        history: [],
      })),
    )
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-4 overflow-x-hidden text-left">
      <div>
        <h1 className="scroll-mt-32 whitespace-nowrap text-lg font-bold tracking-tight text-white">Schedule</h1>
        {ownCadences && (
          <div className="mt-2 mb-1">
            <QuickAddCadenceBar prefill={prefill} />
          </div>
        )}
      </div>

      <section className="flex flex-col gap-3 text-left">
        {allCadences === undefined && <p className="py-6 text-left text-sm text-slate-500">Loading…</p>}

        {isEmpty && ownCadences && (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-white/10 px-3 py-8 text-left">
            <p className="text-sm font-medium text-slate-300">Nothing scheduled yet</p>
            <ActionButton type="button" variant="secondary" size="sm" icon={<Sparkles className="h-4 w-4" />} onClick={handleInitializeSuggested}>
              Initialize Suggested Cadences
            </ActionButton>
          </div>
        )}

        <HorizonArc
          active={horizon}
          counts={counts}
          hubLabel={(HORIZONS.find((h) => h.id === horizon)?.label ?? '').toUpperCase()}
          hubCount={deckItems.length}
          hubWindow={windowLabel(horizon, windows)}
          hubTotal={hubTotal}
          onSelect={setHorizon}
        />

        {deckItems.length === 0 && !isEmpty && (
          <p className="sched-card text-center text-sm text-slate-500">Nothing due in this window.</p>
        )}

        <div className="flex flex-col gap-3">{deckItems.map(renderRow)}</div>
      </section>

      {(completedCadences.length > 0 || acknowledgedDocuments.length > 0) && (
        <section className="flex flex-col gap-2 text-left">
          <button
            type="button"
            onClick={() => setIsCompletedExpanded((v) => !v)}
            className="micro-label flex items-center gap-1.5 text-left text-slate-400 hover:text-slate-200"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${isCompletedExpanded ? '' : '-rotate-90'}`} />
            Completed
          </button>

          {isCompletedExpanded && (
            <div className="flex flex-col gap-3">
              {completedCadences.map((cadence) => (
                <CadenceRow
                  key={cadence.id}
                  cadence={cadence}
                  isCompleted
                  isEditing={editingCadenceId === cadence.id}
                  onStartEdit={() => setEditingCadenceId(cadence.id)}
                  onStopEdit={() => setEditingCadenceId((prev) => (prev === cadence.id ? null : prev))}
                  canDelete={canDeleteTask(cadence)}
                  onDuplicate={duplicate}
                  onCompleted={showToast}
                />
              ))}
              {acknowledgedDocuments.map((doc) => (
                <DocumentRadarRow key={doc.id} doc={doc} isAcknowledged onOpen={onOpenDocument} />
              ))}
            </div>
          )}
        </section>
      )}

      <FeatureHintBanner id="schedule_tab">Renewals from your records appear here automatically. Drag the dial to switch between cycles.</FeatureHintBanner>

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-lg border border-[color:var(--accent-gold)]/50 bg-zinc-900 px-4 py-2 text-xs font-semibold text-[color:var(--accent-gold)] shadow-lg">
          {toast}
        </div>
      )}

      {openRecordId !== null &&
        (() => {
          const record = (householdRecords ?? []).find((r) => r.id === openRecordId)
          return record ? (
            <RecordDrawer record={record} members={householdMembers ?? []} assets={householdAssets ?? []} onClose={() => setOpenRecordId(null)} />
          ) : null
        })()}
    </div>
  )
}
