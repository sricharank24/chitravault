import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

export type StatusType = 'valid' | 'expiring' | 'expired' | 'emergency' | 'neutral';

interface StatusBadgeProps {
  status: StatusType;
  label?: string;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label, className }) => {
  const configs: Record<StatusType, { bg: string; text: string; border: string; icon: React.ReactNode; defaultLabel: string }> = {
    valid: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/15',
      text: 'text-emerald-700 dark:text-emerald-400',
      border: 'border-emerald-500/20',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      defaultLabel: 'Valid',
    },
    expiring: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/15',
      text: 'text-amber-700 dark:text-amber-400',
      border: 'border-amber-500/20',
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
      defaultLabel: 'Expiring Soon',
    },
    expired: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/15',
      text: 'text-rose-700 dark:text-rose-400',
      border: 'border-rose-500/20',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      defaultLabel: 'Expired',
    },
    emergency: {
      bg: 'bg-rose-600/15 dark:bg-rose-600/20',
      text: 'text-rose-700 dark:text-rose-300 font-semibold',
      border: 'border-rose-600/30',
      icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />,
      defaultLabel: 'Emergency Key',
    },
    neutral: {
      bg: 'bg-slate-100 dark:bg-slate-800',
      text: 'text-slate-600 dark:text-slate-400',
      border: 'border-slate-200 dark:border-slate-700',
      icon: null,
      defaultLabel: 'Standard',
    },
  };

  const config = configs[status];

  return (
    <span
      className={twMerge(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border tracking-wide uppercase',
        config.bg,
        config.text,
        config.border,
        className
      )}
    >
      {config.icon}
      <span>{label || config.defaultLabel}</span>
    </span>
  );
};
