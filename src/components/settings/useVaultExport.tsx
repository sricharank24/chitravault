import { useState } from 'react'
import { exportVaultBackup } from '../../utils/vaultBackup'
import { PassphraseDialog } from './PassphraseDialog'

/** Shared export flow: asks for a backup passphrase (twice), seals the vault with it, downloads the .kosh file. */
export function useVaultExport(onDone?: (error: boolean, file?: File) => void) {
  const [isPrompting, setIsPrompting] = useState(false)
  const [isExporting, setIsExporting] = useState(false)

  const dialog = isPrompting ? (
    <PassphraseDialog
      title="[ Seal Backup ]"
      description="Choose a backup passphrase. It encrypts this file, and you will need it to restore."
      submitLabel="[ Encrypt & Export ]"
      confirm
      onCancel={() => setIsPrompting(false)}
      onSubmit={async (passphrase) => {
        setIsExporting(true)
        try {
          const file = await exportVaultBackup(passphrase)
          setIsPrompting(false)
          onDone?.(false, file)
          return null
        } catch {
          onDone?.(true)
          return 'EXPORT FAILED // TRY AGAIN'
        } finally {
          setIsExporting(false)
        }
      }}
    />
  ) : null

  return { requestExport: () => setIsPrompting(true), dialog, isExporting }
}
