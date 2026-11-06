import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { QRCodeSVG } from 'qrcode.react'
import { Camera, Check, Copy, Phone, Printer, QrCode, RefreshCw, ShieldCheck } from 'lucide-react'
import { db } from '../db'
import { ActionButton } from '../components/ui/ActionButton'
import { BackupPanel } from '../components/settings/BackupPanel'
import { QrScannerPanel } from '../components/QrScannerPanel'
import { generateMnemonic } from '../utils/mnemonic'
import { generateVaultQR, restoreVaultFromQR, VaultBackupError } from '../utils/vaultBackup'

const inputClass =
  'rounded-none clip-chamfer-sm bg-[#0D0F14] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-accent-cyan focus:outline-none focus:ring-1 focus:ring-accent-cyan'
const labelClass = 'text-xs font-medium text-gray-400'

function callHref(phone: string) {
  return () => {
    window.location.href = `tel:${phone}`
  }
}

interface CopyFieldProps {
  fieldKey: string
  value: string
  copiedField: string | null
  onCopy: (key: string, value: string) => void
}

function CopyField({ fieldKey, value, copiedField, onCopy }: CopyFieldProps) {
  const isCopied = copiedField === fieldKey
  return (
    <button
      type="button"
      onClick={() => onCopy(fieldKey, value)}
      className="flex w-full items-center justify-between gap-2 border border-vault bg-[#0D0F14] px-3 py-2 text-left"
    >
      <span className="min-w-0 flex-1 truncate font-mono text-sm font-bold text-gray-100">{value}</span>
      {isCopied ? (
        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-accent-mint">
          <Check className="h-3.5 w-3.5" /> COPIED
        </span>
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0 text-gray-500" />
      )}
    </button>
  )
}

export function ContinuityView() {
  const documents = useLiveQuery(() => db.documents.toArray(), []) ?? []
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []
  const medicalId = documents.find((doc) => doc.recordType === 'health_profile')
  const healthPolicies = documents.filter((doc) => doc.insuranceKind === 'health')
  const termLifePolicies = documents.filter(
    // Life-cover dossiers saved before they were tagged with insuranceKind still count.
    (doc) => doc.insuranceKind === 'life' || (doc.recordType === 'continuity_dossier' && doc.category === 'Insurance'),
  )
  const identityDocs = documents.filter((doc) => doc.category === 'Identity')

  const [copiedField, setCopiedField] = useState<string | null>(null)
  const handleCopy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value)
    setCopiedField(key)
    setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000)
  }

  // --- Section 2: cold-storage generator ---
  const [passphraseMode, setPassphraseMode] = useState<'generated' | 'custom'>('generated')
  const [generatedMnemonic, setGeneratedMnemonic] = useState<string | null>(null)
  const [customPassphrase, setCustomPassphrase] = useState('')
  const [qrPayload, setQrPayload] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)

  const activePassphrase = (passphraseMode === 'generated' ? generatedMnemonic : customPassphrase) ?? ''

  const handleGeneratePassphrase = () => {
    setPassphraseMode('generated')
    setGeneratedMnemonic(generateMnemonic())
    setQrPayload(null)
  }

  const handleCustomPassphraseChange = (value: string) => {
    setCustomPassphrase(value)
    setPassphraseMode('custom')
    setQrPayload(null)
  }

  const handleGenerateSheet = async () => {
    const passphrase = activePassphrase.trim()
    if (passphrase.length < 8) {
      setGenerateError('Passkey must be at least 8 characters.')
      return
    }
    setIsGenerating(true)
    setGenerateError(null)
    try {
      setQrPayload(await generateVaultQR(passphrase))
    } catch {
      setGenerateError('Could not generate the recovery sheet. Please try again.')
    } finally {
      setIsGenerating(false)
    }
  }

  // --- Section 3: recovery ---
  const [isScanning, setIsScanning] = useState(false)
  const [scannedPayload, setScannedPayload] = useState<string | null>(null)
  const [restorePassphrase, setRestorePassphrase] = useState('')
  const [isRestoring, setIsRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreSuccess, setRestoreSuccess] = useState(false)

  const handleScanResult = (data: string) => {
    setScannedPayload(data)
    setIsScanning(false)
    setRestoreError(null)
    setRestoreSuccess(false)
  }

  const handleRestore = async (event: FormEvent) => {
    event.preventDefault()
    if (!scannedPayload) return
    setIsRestoring(true)
    setRestoreError(null)
    try {
      await restoreVaultFromQR(scannedPayload, restorePassphrase)
      setRestoreSuccess(true)
      setScannedPayload(null)
      setRestorePassphrase('')
      setTimeout(() => window.location.reload(), 1200)
    } catch (err) {
      setRestoreError(err instanceof VaultBackupError ? err.message : 'Could not restore from this QR code.')
    } finally {
      setIsRestoring(false)
    }
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-6 overflow-x-hidden text-left">
      <div className="text-left print:hidden">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-100">
          <ShieldCheck className="h-5 w-5 text-accent-crimson" />
          The Continuity Protocol
        </h1>
        <p className="mt-0.5 text-left text-xs text-gray-400">
          Emergency runbook, physical cold-storage backup, and offline recovery.
        </p>
      </div>

      {/* Section 1: Crisis Triage */}
      <section className="flex flex-col gap-3 text-left print:hidden">
        <h2 className="text-left text-sm font-semibold uppercase tracking-wide text-gray-400">Crisis Triage Card</h2>

        <div className="clip-chamfer flex flex-col gap-3 border border-accent-crimson/40 bg-vault-card p-4 text-left">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-accent-crimson">Medical</span>
            <div className="mt-2 flex items-center gap-3">
              <span className="flex h-10 min-w-10 items-center justify-center rounded-lg bg-accent-crimson px-2 text-sm font-black text-white">
                {medicalId?.bloodGroup || '—'}
              </span>
              <p className="text-left text-xs text-gray-300">{medicalId?.allergies?.trim() || 'No known allergies on file'}</p>
            </div>
            <div className="mt-2 flex flex-col gap-2">
              {medicalId?.doctorPhone && (
                <ActionButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={<Phone className="h-3.5 w-3.5" />}
                  onClick={callHref(medicalId.doctorPhone)}
                  className="justify-center"
                >
                  Call {medicalId.doctorName || 'Family Doctor'}
                </ActionButton>
              )}
              {medicalId?.nearestErPhone && (
                <ActionButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={<Phone className="h-3.5 w-3.5" />}
                  onClick={callHref(medicalId.nearestErPhone)}
                  className="justify-center"
                >
                  Call {medicalId.nearestErName || 'Nearest ER'}
                </ActionButton>
              )}
              {!medicalId?.doctorPhone && !medicalId?.nearestErPhone && (
                <p className="text-left text-xs text-gray-500">No doctor or ER contact on file yet.</p>
              )}
            </div>
          </div>

          <div className="border-t border-vault pt-3">
            <span className="font-mono text-[10px] uppercase tracking-widest text-accent-cyan">Trusted Contacts</span>
            {contacts.length === 0 ? (
              <p className="mt-2 text-left text-xs text-gray-500">No contacts saved yet.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {contacts.map((contact) => (
                  <ActionButton
                    key={contact.id}
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<Phone className="h-3.5 w-3.5" />}
                    onClick={callHref(contact.phone)}
                    className="justify-center"
                  >
                    {contact.name}
                    {contact.relationship ? ` · ${contact.relationship}` : ''}
                  </ActionButton>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-vault pt-3">
            <span className="font-mono text-[10px] uppercase tracking-widest text-accent-cyan">Health Insurance</span>
            {healthPolicies.length === 0 ? (
              <p className="mt-2 text-left text-xs text-gray-500">No cashless health policy on file yet.</p>
            ) : (
              healthPolicies.map((policy) => (
                <div key={policy.id} className="mt-2 flex flex-col gap-2">
                  <p className="text-left text-xs font-semibold text-gray-200">{policy.title}</p>
                  <CopyField
                    fieldKey={`health-${policy.id}`}
                    value={policy.documentNumber || '—'}
                    copiedField={copiedField}
                    onCopy={handleCopy}
                  />
                  {policy.emergencyPhone && (
                    <ActionButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={<Phone className="h-3.5 w-3.5" />}
                      onClick={callHref(policy.emergencyPhone)}
                      className="justify-center"
                    >
                      Call TPA Helpline
                    </ActionButton>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="border-t border-vault pt-3">
            <span className="font-mono text-[10px] uppercase tracking-widest text-accent-cyan">Term Life Insurance</span>
            {termLifePolicies.length === 0 ? (
              <p className="mt-2 text-left text-xs text-gray-500">No term life policy on file yet.</p>
            ) : (
              termLifePolicies.map((policy) => (
                <div key={policy.id} className="mt-2 flex flex-col gap-2">
                  <p className="text-left text-xs font-semibold text-gray-200">
                    {policy.title}
                    {policy.nomineeName ? ` · Nominee: ${policy.nomineeName}` : ''}
                  </p>
                  <CopyField
                    fieldKey={`life-${policy.id}`}
                    value={policy.documentNumber || '—'}
                    copiedField={copiedField}
                    onCopy={handleCopy}
                  />
                  {policy.claimsHelpline && (
                    <ActionButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={<Phone className="h-3.5 w-3.5" />}
                      onClick={callHref(policy.claimsHelpline)}
                      className="justify-center"
                    >
                      Call Claims Helpline
                    </ActionButton>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="border-t border-vault pt-3">
            <span className="font-mono text-[10px] uppercase tracking-widest text-accent-cyan">Key Identifiers</span>
            {identityDocs.length === 0 ? (
              <p className="mt-2 text-left text-xs text-gray-500">No identity documents on file yet.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {identityDocs.map((doc) => (
                  <CopyField
                    key={doc.id}
                    fieldKey={`id-${doc.id}`}
                    value={`${doc.title}: ${doc.documentNumber || '—'}`}
                    copiedField={copiedField}
                    onCopy={handleCopy}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Paper cold-storage generator */}
      <section className="flex flex-col gap-3 text-left print:hidden">
        <h2 className="text-left text-sm font-semibold uppercase tracking-wide text-gray-400">
          Paper Cold-Storage Backup
        </h2>

        <div className="clip-chamfer flex flex-col gap-3 border border-vault bg-vault-card p-4 text-left">
          <p className="text-left text-xs text-gray-400">
            Generates an encrypted, offline recovery sheet — no server, no cloud. Keep the printed sheet in your
            home locker and share the passkey separately with your designated custodian.
          </p>

          <div className="flex flex-col gap-2">
            <ActionButton
              type="button"
              variant="secondary"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleGeneratePassphrase}
              className="justify-center"
            >
              Generate Custodian Passphrase
            </ActionButton>

            {passphraseMode === 'generated' && generatedMnemonic && (
              <div className="flex items-center justify-between gap-2 border border-accent-mint/40 bg-accent-mint/10 px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-sm font-bold text-accent-mint">
                  {generatedMnemonic}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('mnemonic', generatedMnemonic)}
                  aria-label="Copy passphrase"
                  className="shrink-0 text-accent-mint"
                >
                  {copiedField === 'mnemonic' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            )}

            <label htmlFor="custom-passkey" className={labelClass}>
              Or enter a custom master passkey
            </label>
            <input
              id="custom-passkey"
              type="text"
              value={customPassphrase}
              onChange={(e) => handleCustomPassphraseChange(e.target.value)}
              placeholder="At least 8 characters"
              className={inputClass}
            />
          </div>

          {generateError && <p className="text-left text-xs text-accent-crimson">{generateError}</p>}

          <ActionButton
            type="button"
            icon={<QrCode className="h-4 w-4" />}
            disabled={isGenerating || activePassphrase.trim().length < 8}
            onClick={handleGenerateSheet}
            className="justify-center clip-chamfer rounded-none"
          >
            {isGenerating ? 'Generating…' : '[ Generate Cold-Storage Sheet ]'}
          </ActionButton>

          {qrPayload && (
            <div className="flex flex-col items-start gap-3 border-t border-vault pt-3">
              <div className="self-center bg-white p-3">
                <QRCodeSVG value={qrPayload} size={180} level="M" />
              </div>
              <p className="text-left text-xs text-gray-400">
                Keep this physical sheet in your home locker. Entrust the 6-word passkey to your designated
                custodian — <strong className="text-accent-amber">never store the passkey with the printed sheet.</strong>
              </p>
              <ActionButton
                type="button"
                variant="secondary"
                icon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
                className="w-full justify-center clip-chamfer rounded-none"
              >
                [ Print 1-Page Emergency Sheet ]
              </ActionButton>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Recovery */}
      <section className="flex flex-col gap-3 text-left print:hidden">
        <h2 className="text-left text-sm font-semibold uppercase tracking-wide text-gray-400">
          Restore from Paper QR
        </h2>

        <div className="clip-chamfer flex flex-col gap-3 border border-vault bg-vault-card p-4 text-left">
          {!scannedPayload && !restoreSuccess && (
            <ActionButton
              type="button"
              variant="secondary"
              icon={<Camera className="h-4 w-4" />}
              onClick={() => setIsScanning(true)}
              className="justify-center clip-chamfer rounded-none"
            >
              [ Scan Paper QR to Restore ]
            </ActionButton>
          )}

          {scannedPayload && !restoreSuccess && (
            <form onSubmit={handleRestore} className="flex flex-col gap-2">
              <p className="text-left text-xs text-gray-400">
                QR captured. Enter the custodian passkey to decrypt and restore.
              </p>
              <input
                autoFocus
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                placeholder="Custodian Passkey"
                className={inputClass}
              />
              {restoreError && <p className="text-left text-xs text-accent-crimson">{restoreError}</p>}
              <div className="flex gap-2">
                <ActionButton
                  type="submit"
                  size="sm"
                  disabled={isRestoring || !restorePassphrase.trim()}
                  className="flex-1 clip-chamfer rounded-none"
                >
                  {isRestoring ? 'Restoring…' : 'Restore Vault'}
                </ActionButton>
                <ActionButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setScannedPayload(null)}
                  disabled={isRestoring}
                  className="flex-1"
                >
                  Cancel
                </ActionButton>
              </div>
            </form>
          )}

          {restoreSuccess && (
            <p className="flex items-center gap-2 text-left text-sm font-semibold text-accent-mint">
              <ShieldCheck className="h-4 w-4" /> Vault restored. Reloading…
            </p>
          )}
        </div>
      </section>

      {/* Section 4: legacy digital JSON backup, kept alongside the new paper flow */}
      <section className="flex flex-col gap-3 text-left print:hidden">
        <h2 className="text-left text-sm font-semibold uppercase tracking-wide text-gray-400">Digital JSON Backup</h2>
        <BackupPanel />
      </section>

      {/*
        Print-only A4 sheet. Portalled to <body> (outside #root) so the print
        stylesheet can hide the whole app and print just this block — no stray
        layout, so no blank pages. Always mounted, so Ctrl+P works without
        first generating the recovery QR.
      */}
      {createPortal(
        <div id="print-sheet" className="hidden bg-white p-6 !text-black">
          <div className="mb-3 border-b-2 border-black pb-2">
            <h2 className="text-lg font-bold">KOSH — Emergency Triage Sheet</h2>
            <p className="text-xs">Generated {new Date().toLocaleDateString()}</p>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-4">
            <div>
              <h3 className="mb-1 text-sm font-bold uppercase">Medical</h3>
              <p className="text-sm">Blood Group: {medicalId?.bloodGroup || '—'}</p>
              <p className="text-sm">Allergies: {medicalId?.allergies || 'None on file'}</p>
              <p className="text-sm">
                Doctor: {medicalId?.doctorName || '—'} {medicalId?.doctorPhone || ''}
              </p>
              <p className="text-sm">
                Nearest ER: {medicalId?.nearestErName || '—'} {medicalId?.nearestErPhone || ''}
              </p>
            </div>
            <div>
              <h3 className="mb-1 text-sm font-bold uppercase">Health Insurance</h3>
              {healthPolicies.length === 0 ? (
                <p className="text-sm">—</p>
              ) : (
                healthPolicies.map((policy) => (
                  <div key={policy.id} className="mb-1">
                    <p className="text-sm">{policy.title}</p>
                    <p className="text-sm">Policy No.: {policy.documentNumber || '—'}</p>
                    <p className="text-sm">TPA Helpline: {policy.emergencyPhone || '—'}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mb-4">
            <h3 className="mb-1 text-sm font-bold uppercase">Term Life Insurance</h3>
            {termLifePolicies.length === 0 ? (
              <p className="text-sm">—</p>
            ) : (
              termLifePolicies.map((policy) => (
                <p key={policy.id} className="text-sm">
                  {policy.title} · Policy No.: {policy.documentNumber || '—'} · Nominee: {policy.nomineeName || '—'} ·
                  Claims: {policy.claimsHelpline || '—'}
                </p>
              ))
            )}
          </div>

          <div className="mb-4">
            <h3 className="mb-1 text-sm font-bold uppercase">Trusted Contacts</h3>
            {contacts.length === 0 ? (
              <p className="text-sm">—</p>
            ) : (
              contacts.map((contact) => (
                <p key={contact.id} className="text-sm">
                  {contact.name}
                  {contact.relationship ? ` (${contact.relationship})` : ''}: {contact.phone || '—'}
                </p>
              ))
            )}
          </div>

          <div className="mb-4">
            <h3 className="mb-1 text-sm font-bold uppercase">Key Identifiers</h3>
            {identityDocs.length === 0 ? (
              <p className="text-sm">—</p>
            ) : (
              identityDocs.map((doc) => (
                <p key={doc.id} className="text-sm">
                  {doc.title}: {doc.documentNumber || '—'}
                </p>
              ))
            )}
          </div>

          <div className="flex items-center gap-4 border-t-2 border-black pt-4">
            {qrPayload ? (
              <>
                <QRCodeSVG value={qrPayload} size={140} level="M" />
                <div className="text-xs">
                  <p className="mb-1 font-bold">Recovery Instructions</p>
                  <p>
                    Scan this QR with the KOSH app's "Restore from Paper QR" flow, then enter the custodian passkey
                    below to decrypt and restore this vault.
                  </p>
                  <p className="mt-3 font-bold">Custodian Passkey: ________________________</p>
                  <p className="mt-1 text-[10px]">(Do not write the passkey on this sheet — keep it separate.)</p>
                </div>
              </>
            ) : (
              <p className="text-xs">
                Recovery QR not generated. In KOSH, open Emergency → Paper Cold-Storage Backup and generate the
                cold-storage sheet to print the recovery QR here.
              </p>
            )}
          </div>
        </div>,
        document.body,
      )}

      {isScanning && <QrScannerPanel onResult={handleScanResult} onClose={() => setIsScanning(false)} />}
    </div>
  )
}
