import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { ActionButton } from '../ui/ActionButton';
import { useBackLayer } from '../../utils/backNavigation';

interface PinChallengeDialogProps {
  title: string;
  description: string;
  submitLabel: string;
  /** Resolves to an error message to show (dialog stays open for a retry) or null on success (caller closes it). */
  onSubmit: (pin: string) => Promise<string | null>;
  onCancel: () => void;
}

/** Modal PIN prompt used to seal a backup on export and to open a .kosh backup on restore. */
export const PinChallengeDialog: React.FC<PinChallengeDialogProps> = ({ title, description, submitLabel, onSubmit, onCancel }) => {
  useBackLayer(true, onCancel);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!pin || isBusy) return;
    setIsBusy(true);
    setError(null);
    const failure = await onSubmit(pin);
    // On success the caller unmounts this dialog, so only reset state on failure.
    if (failure) {
      setError(failure);
      setPin('');
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form onSubmit={handleSubmit} className="w-full max-w-sm flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4">
        <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-amber-400">{title}</h3>
        <p className="text-xs text-zinc-400">{description}</p>

        {error && (
          <p
            role="alert"
            className="rounded border border-rose-500 bg-rose-950/40 px-2 py-1.5 text-center font-mono text-[11px] font-bold tracking-wide text-rose-400"
          >
            [ {error} ]
          </p>
        )}

        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-label="Vault PIN"
          className="w-full rounded border border-zinc-800 bg-black/60 px-3 py-2 text-center font-mono text-lg tracking-[0.5em] text-zinc-100 focus:border-[color:var(--accent-gold)] focus:outline-none"
        />

        <div className="flex gap-2">
          <ActionButton type="submit" disabled={!pin || isBusy} className="flex-1 rounded">
            {isBusy ? 'Working…' : submitLabel}
          </ActionButton>
          <ActionButton type="button" variant="secondary" onClick={onCancel} disabled={isBusy} className="flex-1 rounded">
            Cancel
          </ActionButton>
        </div>
      </form>
    </div>
  );
};
