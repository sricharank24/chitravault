import React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, EyeOff, Lock, Settings } from 'lucide-react';
import { db } from '../../db';
import { useBackupHealth } from '../../utils/backupHealth';
import { setPrivacyMasked, usePrivacyMask } from '../../utils/privacyMode';
import { LENS_OPTIONS, setPersonaLens, useLensAccess } from '../../utils/personaLens';
import { LOCAL_SPACE, ROLE_NAME, setActiveSpaceId, usePairedVaults } from '../../utils/vaultSpace';
import { useVaultExport } from '../settings/useVaultExport';

interface AppHeaderProps {
  onLockClick?: () => void;
  onSettingsClick?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({ onLockClick, onSettingsClick }) => {
  const { isStale, daysSince } = useBackupHealth();
  // Anything worth backing up: records in either the household model or the older document store.
  const { lens, space, isLocalSpace, canExport } = useLensAccess();
  const pairedVaults = usePairedVaults() ?? [];
  // Only this device's own household counts: the stale-backup banner is about the owner's backup.
  const hasRecords = (useLiveQuery(async () => (await db.documents.count()) + (await db.household_records.filter((r) => !r.sourceVaultId).count()), [], 0) ?? 0) > 0;
  const masked = usePrivacyMask();
  const { requestExport, dialog, isExporting } = useVaultExport();

  return (
    <header className="sticky top-0 z-30 flex flex-col gap-1.5 px-4 py-2 bg-vault-base border-b border-vault text-gray-100 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-lg font-bold tracking-widest text-accent-cyan-bright glow-cyan">KOSH</span>
          <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-vault-card border border-vault font-mono text-[10px] tracking-widest text-accent-mint whitespace-nowrap">
            <span className="relative flex w-1.5 h-1.5">
              <span className="absolute inline-flex w-full h-full rounded-full bg-accent-mint opacity-75 animate-ping" />
              <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-accent-mint" />
            </span>
            [ AIR-GAPPED ]
          </span>
        </div>

        <div className="flex items-center">
        <button
          type="button"
          onClick={() => setPrivacyMasked(!masked)}
          aria-label={masked ? 'Show amounts' : 'Hide amounts'}
          aria-pressed={masked}
          className="p-2.5 rounded-lg text-gray-400 hover:text-gray-100 active:bg-zinc-800 touch-manipulation transition"
        >
          {masked ? <EyeOff className="w-5 h-5 text-accent-cyan-bright" /> : <Eye className="w-5 h-5" />}
        </button>
        <button
          type="button"
          onClick={onSettingsClick}
          aria-label="Settings"
          className="p-2.5 rounded-lg text-gray-400 hover:text-gray-100 active:bg-zinc-800 touch-manipulation transition"
        >
          <Settings className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onLockClick}
          aria-label="Lock Vault"
          className="p-2.5 rounded-lg text-gray-400 hover:text-gray-100 active:bg-zinc-800 touch-manipulation transition"
        >
          <Lock className="w-5 h-5" />
        </button>
        </div>
      </div>

      {pairedVaults.length > 0 && (
        <select
          aria-label="Vault space"
          value={space.kind === 'external' ? space.vaultId : LOCAL_SPACE}
          onChange={(e) => setActiveSpaceId(e.target.value)}
          className="h-8 w-full rounded-md border border-zinc-700 bg-vault-card px-2 font-mono text-xs font-bold text-gray-200 focus:border-accent-cyan focus:outline-none"
        >
          <option value={LOCAL_SPACE}>My Household</option>
          {pairedVaults.map((v) => (
            <option key={v.vaultId} value={v.vaultId}>
              {v.label} ({ROLE_NAME[v.role]})
            </option>
          ))}
        </select>
      )}

      {/* The Owner / Co-Owner / Trusted preview exists only for your own household; a paired vault dictates its own role. */}
      {isLocalSpace && (
      <div role="group" aria-label="View lens" className="grid w-full grid-cols-3 overflow-hidden rounded-md border border-zinc-700 font-mono text-xs font-bold">
        {LENS_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={lens === value}
            onClick={() => setPersonaLens(value)}
            className={`whitespace-nowrap py-1 touch-manipulation ${lens === value ? 'bg-accent-cyan-bright/20 text-accent-cyan-bright' : 'text-gray-500'}`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {isStale && hasRecords && canExport && (
        <button
          type="button"
          onClick={requestExport}
          disabled={isExporting}
          className="w-full min-h-9 rounded border border-amber-500 bg-amber-950/40 px-2 py-1.5 text-center font-mono text-[11px] font-bold tracking-wide text-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.25)] active:bg-amber-950/70 disabled:opacity-60 touch-manipulation"
        >
          {isExporting ? '[ EXPORTING… ]' : `[ ⚠️ BACKUP STALE: ${daysSince}D // EXPORT NOW ]`}
        </button>
      )}

      {dialog}
    </header>
  );
};
