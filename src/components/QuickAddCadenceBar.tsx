import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { db } from '../db'
import { sourceVaultIdOf, useVaultSpace } from '../utils/vaultSpace'
import { todayIso } from '../utils/cadenceDates'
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
  'block w-full min-w-0 max-w-full rounded-lg bg-[#0A0D14] border border-white/10 px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[#E2B866] focus:outline-none'

const inputClass = cadenceInputClass

/** A Google-Keep-style inline composer — no modal, saves straight to Dexie `cadences`. */
export function QuickAddCadenceBar() {
  const [isExpanded, setIsExpanded] = useState(false)
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(todayIso())
  const [frequencyMonths, setFrequencyMonths] = useState(0)
  const [amount, setAmount] = useState('')
  const [flowType, setFlowType] = useState<FlowType>('outgo')
  const [isSaving, setIsSaving] = useState(false)
  const [keepPrivate, setKeepPrivate] = useState(false)
  const space = useVaultSpace()

  const reset = () => {
    setTitle('')
    setDueDate(todayIso())
    setFrequencyMonths(0)
    setAmount('')
    setFlowType('outgo')
    setKeepPrivate(false)
    setIsExpanded(false)
  }

  const handleAdd = async () => {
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
      })
      reset()
    } finally {
      setIsSaving(false)
    }
  }

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      handleAdd()
    }
  }

  if (!isExpanded) {
    return (
      <button
        type="button"
        onClick={() => setIsExpanded(true)}
        className="block w-full rounded-xl border border-white/10 bg-[#0F131C] px-3.5 py-2.5 text-left text-sm text-slate-500 transition active:border-[#E2B866]/40 touch-manipulation"
      >
        + Add a reminder or task...
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#E2B866]/30 bg-[#0F131C] p-3">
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
                ? 'border-[#E2B866] bg-[#E2B866]/15 text-[#F2D28B]'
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
        <input type="checkbox" checked={keepPrivate} onChange={(e) => setKeepPrivate(e.target.checked)} className="h-4 w-4 accent-[#D4AF37]" />
        Keep private (this device only)
      </label>

      <div className="flex gap-2">
        <ActionButton
          type="button"
          size="sm"
          disabled={isSaving || !title.trim()}
          onClick={handleAdd}
          className="flex-1 rounded-lg"
        >
          Add
        </ActionButton>
        <ActionButton type="button" variant="secondary" size="sm" onClick={reset} disabled={isSaving} className="flex-1">
          Cancel
        </ActionButton>
      </div>
    </div>
  )
}
