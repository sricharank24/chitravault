import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { db } from '../db'
import { sourceVaultIdOf, useVaultSpace } from '../utils/vaultSpace'
import { addMonthsIso, todayIso } from '../utils/cadenceDates'
import { ActionButton } from './ui/ActionButton'
import { FlowToggle } from './ui/FlowToggle'
import type { FlowType } from '../utils/recordSchemas'

export const FREQUENCY_OPTIONS: { label: string; months: number }[] = [
  { label: 'Once', months: 0 },
  { label: '1M', months: 1 },
  { label: '3M', months: 3 },
  { label: '6M', months: 6 },
  { label: '1Y', months: 12 },
]

export const cadenceInputClass =
  'block w-full min-w-0 max-w-full rounded-lg bg-[color:var(--bg-surface)] border border-white/10 px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none'

const inputClass = cadenceInputClass

/** Values to pre-fill the composer with (Duplicate / Save & Add Another from an existing task). */
export interface CadencePrefill {
  title: string
  dueDate: string
  frequencyMonths: number
  amount: string
  flow: FlowType
  keepPrivate: boolean
  /** Changes on every request so the same values can be applied twice. */
  nonce: number
}

/** A Google-Keep-style inline composer — no modal, saves straight to Dexie `cadences`. */
export function QuickAddCadenceBar({ prefill }: { prefill?: CadencePrefill }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(todayIso())
  const [frequencyMonths, setFrequencyMonths] = useState(0)
  const [amount, setAmount] = useState('')
  const [flowType, setFlowType] = useState<FlowType>('outgo')
  const [isSaving, setIsSaving] = useState(false)
  const [keepPrivate, setKeepPrivate] = useState(false)
  const space = useVaultSpace()
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!prefill) return
    setTitle(prefill.title)
    setDueDate(prefill.dueDate)
    setFrequencyMonths(prefill.frequencyMonths)
    setAmount(prefill.amount)
    setFlowType(prefill.flow)
    setKeepPrivate(prefill.keepPrivate)
    setIsExpanded(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.nonce])

  const reset = () => {
    setTitle('')
    setDueDate(todayIso())
    setFrequencyMonths(0)
    setAmount('')
    setFlowType('outgo')
    setKeepPrivate(false)
    setIsExpanded(false)
  }

  const handleAdd = async (another = false) => {
    if (!title.trim() || isSaving) return
    setIsSaving(true)
    try {
      await db.cadences.add({
        title: title.trim(),
        category: 'home',
        frequencyMonths,
        lastCompletedDate: todayIso(),
        nextDueDate: dueDate,
        anchorDay: Number(dueDate.slice(8, 10)) || undefined,
        amount: amount.trim() ? Number(amount) : undefined,
        flowType: amount.trim() ? flowType : undefined,
        history: [],
        // Created inside a paired vault it belongs to that vault's shared schedule; Private keeps it on this device.
        sourceVaultId: sourceVaultIdOf(space),
        isPrivate: keepPrivate || undefined,
        // The new task always gets its own id and syncId (assigned when it is created), never the one it was copied from.
      })
      if (another) {
        // Keep everything for a quick repeat; only the date moves on a month.
        setDueDate(addMonthsIso(dueDate, 1))
        setNotice('Saved. Ready for the next one.')
        setTimeout(() => setNotice(null), 2200)
      } else {
        reset()
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void handleAdd()
    }
  }

  if (!isExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="block w-full rounded-xl border border-white/10 bg-[color:var(--bg-surface)] px-3.5 py-2.5 text-left text-sm text-slate-500 transition active:border-[color:var(--accent-gold)]/40 touch-manipulation"
      >
        + Add a reminder or task...
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[color:var(--accent-gold)]/30 bg-[color:var(--bg-surface)] p-3">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={handleTitleKeyDown}
          placeholder="Reminder or task title"
          className={`min-w-0 flex-1 ${inputClass}`}
        />
        <button
          type="button"
          onClick={reset}
          aria-label="Cancel"
          className="shrink-0 text-gray-500 hover:text-gray-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputClass} />

      <div className="flex flex-wrap gap-1.5">
        {FREQUENCY_OPTIONS.map((option) => (
          <button
            key={option.label}
            type="button"
            onClick={() => setFrequencyMonths(option.months)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              frequencyMonths === option.months
                ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/15 text-[color:var(--accent-gold)]'
                : 'border-vault text-gray-400 hover:text-gray-200'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <input
        type="number"
        min={0}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        onKeyDown={handleTitleKeyDown}
        placeholder="Amount (₹, optional)"
        className={inputClass}
      />
      <FlowToggle value={flowType} onChange={setFlowType} disabled={!amount.trim()} />
      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={keepPrivate} onChange={(e) => setKeepPrivate(e.target.checked)} className="h-4 w-4 accent-[var(--accent-gold)]" />
        Keep private (this device only)
      </label>

      <div className="flex gap-2">
        <ActionButton
          type="button"
          size="sm"
          disabled={isSaving || !title.trim()}
          onClick={() => void handleAdd()}
          className="flex-1 rounded-lg"
        >
          Add
        </ActionButton>
        <ActionButton type="button" variant="secondary" size="sm" onClick={reset} disabled={isSaving} className="flex-1">
          Cancel
        </ActionButton>
      </div>
      <button
        type="button"
        disabled={isSaving || !title.trim()}
        onClick={() => void handleAdd(true)}
        className="h-10 rounded-lg border border-[color:var(--accent-gold)]/50 bg-[color:var(--accent-gold)]/10 text-sm font-bold text-[color:var(--accent-gold)] disabled:opacity-50 touch-manipulation"
      >
        Save &amp; Add Another
      </button>
      {notice && (
        <p role="status" className="text-center text-xs font-semibold text-[color:var(--accent-gold)]">
          {notice}
        </p>
      )}
    </div>
  )
}
