import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

interface DataFieldProps {
  label: string;
  value?: string | number;
  isMono?: boolean;
  allowCopy?: boolean;
  className?: string;
}

export const DataField: React.FC<DataFieldProps> = ({
  label,
  value,
  isMono = false,
  allowCopy = false,
  className,
}) => {
  const [copied, setCopied] = useState(false);

  if (!value) return null;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(String(value));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={twMerge('flex flex-col gap-0.5', className)}>
      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <div className="flex items-center justify-between gap-2 mt-0.5">
        <span
          className={twMerge(
            'text-sm font-medium text-slate-900 dark:text-slate-100 break-words',
            isMono && 'font-mono tracking-tight'
          )}
        >
          {value}
        </span>
        {allowCopy && (
          <button
            onClick={handleCopy}
            type="button"
            aria-label="Copy field value"
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
};
