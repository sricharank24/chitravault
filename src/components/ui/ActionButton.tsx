import React from 'react';
import { twMerge } from 'tailwind-merge';

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'call' | 'message';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  variant = 'primary',
  size = 'md',
  icon,
  children,
  className,
  disabled,
  ...props
}) => {
  const sizeStyles = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-5 py-3 text-base',
  };

  const variantStyles = {
    primary: 'bg-accent-cyan hover:bg-accent-cyan-bright text-vault-base glow-cyan focus-visible:ring-accent-cyan',
    secondary: 'bg-vault-card hover:bg-vault-base text-gray-200 border border-vault',
    danger: 'bg-accent-crimson hover:brightness-110 text-white focus-visible:ring-accent-crimson',
    ghost: 'bg-transparent hover:bg-vault-card text-gray-400 hover:text-gray-200',
    call: 'bg-accent-mint hover:brightness-110 text-vault-base shadow-xs',
    message: 'bg-accent-cyan-bright hover:brightness-110 text-vault-base shadow-xs',
  };

  return (
    <button
      disabled={disabled}
      className={twMerge(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        sizeStyles[size],
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </button>
  );
};
