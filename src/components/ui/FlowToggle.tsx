import React from 'react';

import type { FlowType } from '../../utils/recordSchemas';

interface FlowToggleProps {
  value: FlowType;
  onChange: (next: FlowType) => void;
  disabled?: boolean;
}

const OPTIONS: { value: FlowType; label: string; active: string }[] = [
  { value: 'outgo', label: '[ ▼ OUTGO ]', active: 'border-amber-500 bg-amber-950/40 text-amber-400' },
  { value: 'incoming', label: '[ ▲ INCOMING ]', active: 'border-emerald-500 bg-emerald-950/40 text-emerald-400' },
];

/** Two-way pill: is this amount money leaving (default) or coming in? */
export const FlowToggle: React.FC<FlowToggleProps> = ({ value, onChange, disabled }) => (
  <div className={`grid grid-cols-2 gap-1.5 ${disabled ? 'opacity-40' : ''}`} role="radiogroup" aria-label="Cashflow direction">
    {OPTIONS.map((option) => (
      <button
        key={option.value}
        type="button"
        role="radio"
        aria-checked={value === option.value}
        disabled={disabled}
        onClick={() => onChange(option.value)}
        className={`min-h-9 rounded-full border px-2 py-1 font-mono text-[11px] font-bold tracking-wide touch-manipulation transition-colors ${
          value === option.value ? option.active : 'border-zinc-800 bg-zinc-900/90 text-zinc-500'
        }`}
      >
        {option.label}
      </button>
    ))}
  </div>
);
