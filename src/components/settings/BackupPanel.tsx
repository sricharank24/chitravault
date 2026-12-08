import React, { useRef, useState } from 'react';
import { AlertTriangle, Download, ShieldCheck, Upload } from 'lucide-react';
import { ActionButton } from '../ui/ActionButton';
import { countBackupRecords, parseVaultBackup, restoreVaultBackup, shareBackupFile, VaultBackupError } from '../../utils/vaultBackup';
import {
  CORRUPTED_MESSAGE,
  decryptKoshToVault,
  inspectBackupFiles,
  KoshCryptoError,
  NO_VALID_BACKUPS_MESSAGE,
  type InspectedBackup,
} from '../../utils/koshCryptoBackup';
import { triggerTacticalHaptic } from '../../utils/tacticalFeedback';
import { setPickerActive } from '../../utils/useAuthSession';
import { RestoreConfirmDialog } from './RestoreConfirmDialog';
import { PassphraseDialog } from './PassphraseDialog';
import { useVaultExport } from './useVaultExport';

interface StatusMessage {
  type: 'success' | 'error';
  message: string;
}

/**
 * One-click encrypted-on-device backup/restore. "Encrypted" here means the
 * vault never leaves the device unencrypted — the export is a plain JSON
 * snapshot of an already local-only, air-gapped vault; there's no server
 * round-trip to intercept.
 */
/** Newest plain-JSON (pre-.kosh) backup among the picked files, if any. */
async function findPlainBackup(files: File[]): Promise<string | null> {
  let best: { text: string; at: number } | null = null;
  for (const file of files) {
    try {
      const text = await file.text();
      const at = new Date(parseVaultBackup(text).exportedAt).getTime() || 0;
      if (!best || at > best.at) best = { text, at };
    } catch {
      // Not a backup — skip it.
    }
  }
  return best?.text ?? null;
}

interface FilePickerWindow {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{ getFile: () => Promise<File> }[]>;
}

interface BackupPanelProps {
  /** Called after a restore has been applied, so screens holding copies of restored preferences can re-read them. */
  onRestored?: () => void;
}

export const BackupPanel: React.FC<BackupPanelProps> = ({ onRestored }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [status, setStatus] = useState<StatusMessage | null>(null);
  /** The newest picked .kosh backup, awaiting the user's go-ahead. */
  const [candidate, setCandidate] = useState<InspectedBackup | null>(null);
  /** Text of the confirmed .kosh file, waiting for its PIN. */
  const [sealedBackup, setSealedBackup] = useState<string | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
  const { requestExport, dialog: exportDialog, isExporting } = useVaultExport((failed, file) => {
    setLastFile(failed ? null : (file ?? null));
    setStatus(
      failed
        ? { type: 'error', message: 'Could not create a backup. Please try again.' }
        : { type: 'success', message: 'Encrypted backup downloaded to this device.' },
    );
  });
  const isBusy = isExporting || isRestoring;

  /** Applies a validated backup. Existing data is only replaced inside one transaction, so a failure leaves the vault untouched. */
  const applyBackup = async (backupText: string): Promise<number> => {
    const backup = parseVaultBackup(backupText);
    await restoreVaultBackup(backup);
    onRestored?.();
    return countBackupRecords(backup);
  };

  const handleFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setStatus(null);
    try {
      const inspected = await inspectBackupFiles(files);
      setCandidate(inspected);
      return;
    } catch (err) {
      // No .kosh among them — an older plain-JSON backup is still restorable.
      const plain = await findPlainBackup(files);
      if (plain === null) {
        setStatus({ type: 'error', message: err instanceof KoshCryptoError ? err.message : NO_VALID_BACKUPS_MESSAGE });
        return;
      }
      if (!window.confirm('Restoring a backup replaces every document and contact currently in this vault. This cannot be undone. Continue?')) return;
      setIsRestoring(true);
      try {
        const count = await applyBackup(plain);
        triggerTacticalHaptic();
        setStatus({ type: 'success', message: `VAULT RECONSTITUTED // ${count} RECORDS LOADED` });
      } catch (restoreErr) {
        setStatus({ type: 'error', message: restoreErr instanceof VaultBackupError ? restoreErr.message : 'Could not restore this backup.' });
      } finally {
        setIsRestoring(false);
      }
    }
  };

  const handleRestoreClick = async () => {
    const picker = (window as unknown as FilePickerWindow).showOpenFilePicker;
    if (!picker) {
      fileInputRef.current?.click(); // browsers without the File System Access API
      return;
    }
    setPickerActive(true); // opening a picker backgrounds the page; don't let that re-lock the vault
    try {
      const handles = await picker.call(window, {
        multiple: true,
        types: [{ description: 'KOSH backups', accept: { 'application/octet-stream': ['.kosh'], 'application/json': ['.json'] } }],
      });
      await handleFiles(await Promise.all(handles.map((handle) => handle.getFile())));
    } catch {
      // Picker dismissed — nothing to do.
    } finally {
      setPickerActive(false);
    }
  };

  const handleFileInput = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ''; // allow re-selecting the same file later
    await handleFiles(files);
  };

  const handleUnseal = async (pin: string): Promise<string | null> => {
    if (sealedBackup === null) return null;
    let backupText: string;
    try {
      backupText = JSON.stringify(await decryptKoshToVault(sealedBackup, pin));
      parseVaultBackup(backupText); // must really be a vault, not just any decryptable JSON
    } catch (err) {
      if (err instanceof KoshCryptoError) return err.message;
      return CORRUPTED_MESSAGE; // decrypted fine but isn't a valid vault payload
    }

    setIsRestoring(true);
    try {
      const count = await applyBackup(backupText);
      setSealedBackup(null);
      triggerTacticalHaptic();
      setStatus({ type: 'success', message: `VAULT RECONSTITUTED // ${count} RECORDS LOADED` });
      return null;
    } catch {
      return 'RESTORE FAILED // EXISTING VAULT UNCHANGED';
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div className="clip-chamfer bg-vault-card border border-vault p-4 flex flex-col gap-3 text-left">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-accent-cyan-bright shrink-0" />
        <span className="font-mono text-[11px] uppercase tracking-widest text-gray-400">
          Encrypted Local Backup
        </span>
      </div>
      <p className="text-xs text-gray-500">
        Everything stays on this device. Export a passphrase-encrypted .kosh snapshot of your vault, or restore from one you saved earlier. Pick several backup files and the newest is found for you; older plain .json backups still work.
      </p>

      {status && (
        <p
          role="status"
          className={`text-xs px-3 py-2 border ${
            status.type === 'success'
              ? 'border-accent-mint/40 bg-accent-mint/10 text-accent-mint'
              : 'border-accent-crimson/40 bg-accent-crimson/10 text-accent-crimson'
          }`}
        >
          {status.message}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <ActionButton
          type="button"
          variant="secondary"
          className="clip-chamfer rounded-none justify-center border-accent-cyan/40 text-accent-cyan-bright"
          icon={<Download className="w-4 h-4" />}
          onClick={requestExport}
          disabled={isBusy}
        >
          {isExporting ? 'Exporting…' : '[ EXPORT VAULT BACKUP ]'}
        </ActionButton>

        {lastFile && canShare && (
          <ActionButton type="button" variant="secondary" className="clip-chamfer rounded-none justify-center" onClick={() => void shareBackupFile(lastFile)}>
            [ SHARE BACKUP FILE ]
          </ActionButton>
        )}

        {/*
          Restore picker fallback (Android Chrome has no showOpenFilePicker). Deliberately no `capture`
          attribute and no image/video/audio types — those are what make Android offer Camera/Camcorder.
          The MIME types are there so Android's Files app can match the extension: a .kosh file is usually
          labelled application/octet-stream, and with only application/json listed it would be greyed out.
        */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".kosh,.json,application/json,application/octet-stream"
          multiple={true}
          className="hidden"
          onChange={handleFileInput}
        />
        <ActionButton
          type="button"
          variant="secondary"
          className="clip-chamfer rounded-none justify-center border-accent-amber/40 text-accent-amber"
          icon={<Upload className="w-4 h-4" />}
          onClick={handleRestoreClick}
          disabled={isBusy}
        >
          {isRestoring ? 'Restoring…' : '[ RESTORE BACKUP ]'}
        </ActionButton>
      </div>

      <p className="flex items-center gap-1.5 text-[10px] text-gray-600">
        <AlertTriangle className="w-3 h-3 text-accent-amber shrink-0" />
        Restoring replaces everything currently in this vault.
      </p>

      {exportDialog}
      {candidate && (
        <RestoreConfirmDialog
          backup={candidate}
          onProceed={() => {
            setSealedBackup(candidate.text);
            setCandidate(null);
          }}
          onCancel={() => setCandidate(null)}
        />
      )}
      {sealedBackup !== null && (
        <PassphraseDialog
          title="[ Unseal Backup ]"
          description="Enter the backup passphrase used when this backup was created (older backups: the vault PIN of that time)."
          submitLabel="[ Decrypt & Restore ]"
          onSubmit={handleUnseal}
          onCancel={() => setSealedBackup(null)}
        />
      )}
    </div>
  );
};
