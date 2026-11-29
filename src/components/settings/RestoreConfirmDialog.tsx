import React from 'react';
import { ActionButton } from '../ui/ActionButton';
import type { InspectedBackup } from '../../utils/koshCryptoBackup';
import { useBackLayer } from '../../utils/backNavigation';

interface RestoreConfirmDialogProps {
  backup: InspectedBackup;
  onProceed: () => void;
  onCancel: () => void;
}

/** Shows what the newest picked backup is — name, date, record count — before the PIN is asked for. */
export const RestoreConfirmDialog: React.FC<RestoreConfirmDialogProps> = ({ backup, onProceed, onCancel }) => {
  useBackLayer(true, onCancel);
  const { bestFile, envelope, isLegacy } = backup;
  const exportedAt = new Date(envelope.exportedAt);

  const rows: [string, string][] = [
    ['File Name', bestFile.name],
    [
      'Backup Timestamp',
      `${exportedAt.toLocaleDateString(undefined, { dateStyle: 'medium' })}, ${exportedAt.toLocaleTimeString(undefined, { timeStyle: 'short' })}${
        isLegacy ? ' (file date)' : ''
      }`,
    ],
    ['Detected Records', isLegacy ? 'UNKNOWN (OLDER FORMAT)' : String(envelope.recordCount)],
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm restore"
    >
      <div className="w-full max-w-sm flex flex-col gap-3 rounded-lg border border-amber-500/60 bg-zinc-950 p-4 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
        <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-amber-400">[ Backup Located ]</h3>

        <dl className="flex flex-col gap-2">
          {rows.map(([label, value]) => (
            <div key={label} className="rounded border border-zinc-800 bg-black/60 px-2.5 py-1.5">
              <dt className="font-mono text-[9px] font-bold uppercase tracking-widest text-zinc-500">{label}</dt>
              <dd className="break-all font-mono text-sm text-zinc-100">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="font-mono text-[10px] text-rose-400">
          Restoring replaces every document and contact currently in this vault. It cannot be undone.
        </p>

        <div className="flex gap-2">
          <ActionButton type="button" onClick={onProceed} className="flex-1 rounded">
            [ PROCEED TO DECRYPT ]
          </ActionButton>
          <ActionButton type="button" variant="secondary" onClick={onCancel} className="flex-1 rounded">
            [ CANCEL ]
          </ActionButton>
        </div>
      </div>
    </div>
  );
};
