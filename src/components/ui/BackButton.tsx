import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface BackButtonProps {
  onClick: () => void;
  label?: string;
}

/** Shared "← Back" for sub-views — keeps a minimum 44×44px touch target. */
export const BackButton: React.FC<BackButtonProps> = ({ onClick, label = 'Back' }) => (
  <button
    type="button"
    onClick={onClick}
    className="self-start inline-flex min-h-11 min-w-11 items-center gap-2 p-2.5 rounded-lg text-sm font-medium text-gray-400 hover:text-gray-200 active:bg-zinc-800 touch-manipulation transition"
  >
    <ArrowLeft className="h-4 w-4" />
    {label}
  </button>
);
