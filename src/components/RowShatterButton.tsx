import type { MouseEvent } from 'react'
import { Check } from 'lucide-react'

interface RowShatterButtonProps {
  isChecked: boolean
  disabled?: boolean
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}

/** A fixed 32px toggle — no text, no layout growth. The burst/implosion visuals live on the row that owns it. */
export function RowShatterButton({ isChecked, disabled, onClick }: RowShatterButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={isChecked}
      aria-label={isChecked ? 'Undo completion' : 'Mark complete'}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
        isChecked
          ? 'border-accent-mint bg-accent-mint text-vault-base'
          : 'border-vault bg-transparent text-transparent hover:border-accent-mint/60'
      }`}
    >
      <Check className="h-4 w-4" />
    </button>
  )
}
