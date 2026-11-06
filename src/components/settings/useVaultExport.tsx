import { useState } from 'react';
import { isPinConfigured, verifyPin } from '../../utils/auth';
import { exportVaultBackup } from '../../utils/vaultBackup';
import { PinChallengeDialog } from './PinChallengeDialog';

/**
 * Shared export flow. The vault PIN is never kept in memory after unlock (and
 * biometric unlock never sees it at all), so sealing a `.kosh` backup asks for
 * the PIN each time. With no PIN configured it falls back to a plain export.
 */
export function useVaultExport(onDone?: (error: boolean) => void) {
  const [isPrompting, setIsPrompting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const run = async (pin?: string) => {
    setIsExporting(true);
    try {
      await exportVaultBackup(pin);
      onDone?.(false);
    } catch {
      onDone?.(true);
      throw new Error('export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const requestExport = () => {
    if (isPinConfigured()) setIsPrompting(true);
    else void run().catch(() => undefined);
  };

  const dialog = isPrompting ? (
    <PinChallengeDialog
      title="[ Seal Backup ]"
      description="Enter your vault PIN. It encrypts this backup, and you'll need the same PIN to restore it."
      submitLabel="[ Encrypt & Export ]"
      onCancel={() => setIsPrompting(false)}
      onSubmit={async (pin) => {
        if (!(await verifyPin(pin))) return 'INCORRECT PIN';
        try {
          await run(pin);
        } catch {
          return 'EXPORT FAILED // TRY AGAIN';
        }
        setIsPrompting(false);
        return null;
      }}
    />
  ) : null;

  return { requestExport, dialog, isExporting };
}
