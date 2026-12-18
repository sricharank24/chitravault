import { useCallback, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy, QrCode, ScanLine, X } from 'lucide-react'
import { db } from '../../db'
import { generatePairingBundle, getOrCreateVaultId, importPairingBundle, EnvelopeError, GENERIC_VAULT_NAME, type ImportedPairing, type SyncRole } from '../../utils/cryptoEnvelope'
import { LOCAL_SPACE, ROLE_NAME, getActiveSpaceId, getDefaultVaultName, setActiveSpaceId } from '../../utils/vaultSpace'
import { useBackLayer } from '../../utils/backNavigation'
import { deleteMailbox, newWriteToken } from '../../utils/syncTransport'
import { completePairing, useSharedVaultSyncing } from '../../utils/pairingFlow'
import { runSilentSync } from '../../utils/autoSync'
import { QrScannerPanel } from '../QrScannerPanel'

const ROLE_CHOICES: { role: SyncRole; title: string; hint: string }[] = [
  { role: 'co_owner', title: 'Co-Owner (Spouse — Read/Write)', hint: 'Sees and edits every non-private record.' },
  { role: 'trusted_viewer', title: 'Trusted Viewer (Emergency — Read-Only)', hint: 'Sees only records tagged Trusted. Cannot change anything.' },
]

/** Raw key material is on screen for at most this long. */
const QR_VISIBLE_MS = 120_000

const field = 'h-11 w-full rounded border border-zinc-800 bg-zinc-950 px-3 text-base text-white placeholder-zinc-600 focus:border-[color:var(--accent-gold)] focus:outline-none'
const primary = 'h-11 btn-gold rounded px-4 text-sm font-bold disabled:opacity-50 touch-manipulation'
const secondary = 'flex h-11 items-center justify-center gap-2 rounded border border-zinc-700 bg-zinc-900 px-3 text-sm font-semibold text-zinc-200 touch-manipulation'

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useBackLayer(true, onClose)
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:px-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex max-h-[92vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-lg border border-zinc-800 bg-zinc-950 p-4 sm:rounded-lg">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-sm font-bold tracking-wider text-zinc-100">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-zinc-400 hover:text-white touch-manipulation">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Owner side: choose a person + role, then show a one-time QR (and copyable code) carrying the key. */
function GenerateModal({ onClose }: { onClose: () => void }) {
  const [label, setLabel] = useState('')
  // What the other device will call this vault; starts as "<your name>'s Vault" and can be changed before generating.
  const [vaultName, setVaultName] = useState('')
  const [role, setRole] = useState<SyncRole>('co_owner')
  // Co-Owner invites are bound to a household member so their device opens on their own profile ('' = just a label).
  const [forMember, setForMember] = useState('')
  const ownMembers = useLiveQuery(async () => (await db.household_members.filter((m) => !m.sourceVaultId && !m.isSample).toArray()).map(({ id, name }) => ({ id, name })), [])
  const [payload, setPayload] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    void getDefaultVaultName().then((name) => live && setVaultName((current) => current || name))
    return () => {
      live = false
    }
  }, [])

  // Raw key material must not linger: it is dropped when the modal closes (the state dies with the component) and after a short window on screen.
  useEffect(() => {
    if (!payload) return
    const timer = setTimeout(() => setPayload(null), QR_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [payload])

  const close = () => {
    setPayload(null)
    onClose()
  }

  const generate = async () => {
    if (!label.trim()) return setError('Enter a name for this person.')
    setBusy(true)
    setError(null)
    try {
      const vaultId = getOrCreateVaultId()
      // The pairing id travels in the code and names this person's relay mailbox; the write token stays on this device.
      const pairingId = crypto.randomUUID()
      const member = role === 'co_owner' ? ownMembers?.find((m) => m.id === forMember) : undefined
      const linked = role === 'co_owner' ? { id: member?.id, name: member?.name ?? label.trim() } : undefined
      const bundle = await generatePairingBundle(role, vaultId, vaultName, pairingId, linked)
      // The owner keeps the (non-extractable) key too: it encrypts the envelopes pushed to this person.
      await db.issued_pairings.add({ pairingId, vaultId, label: label.trim(), role, cryptoKey: bundle.cryptoKey, writeToken: newWriteToken(), linkedMemberId: linked?.id, linkedMemberName: linked?.name, pairedAt: Date.now() })
      setPayload(bundle.pairingPayload)
      void runSilentSync() // so the new device finds data waiting when it scans
    } catch {
      setError('Could not create a pairing code. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!payload) return
    try {
      await navigator.clipboard.writeText(payload)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copy blocked — scan the QR instead.')
    }
  }

  return (
    <Modal title="GENERATE PAIRING QR" onClose={close}>
      {payload ? (
        <>
          <div className="mx-auto rounded p-3" style={{ background: '#fff' }}>
            <QRCodeSVG value={payload} size={200} level="M" />
          </div>
          <p className="text-center text-xs text-zinc-400">
            Scan this on {label.trim()}&apos;s device. Anyone who scans it gets {ROLE_NAME[role]} access, so show it only to them. It disappears when you close this or after 2 minutes.
          </p>
          <button type="button" onClick={copy} className={secondary}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy Pairing Code'}
          </button>
          {error && <p role="alert" className="font-mono text-[11px] text-rose-400">{error}</p>}
          <button type="button" onClick={close} className={primary}>
            Done
          </button>
        </>
      ) : (
        <>
          <input aria-label="Name" placeholder="Name (e.g. Wife, Bharat)" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} className={field} />
          <input aria-label="Vault name shown on their device" placeholder="Vault name shown on their device" value={vaultName} onChange={(e) => setVaultName(e.target.value)} maxLength={60} className={field} />
          <div role="radiogroup" aria-label="Role" className="flex flex-col gap-2">
            {ROLE_CHOICES.map((choice) => (
              <button
                key={choice.role}
                type="button"
                role="radio"
                aria-checked={role === choice.role}
                onClick={() => setRole(choice.role)}
                className={`rounded border p-3 text-left touch-manipulation ${role === choice.role ? 'border-[color:var(--accent-gold)] bg-[color:var(--accent-gold)]/10' : 'border-zinc-800 bg-zinc-900/90'}`}
              >
                <span className={`block text-sm font-semibold ${role === choice.role ? 'text-[color:var(--accent-gold)]' : 'text-zinc-200'}`}>{choice.title}</span>
                <span className="block text-xs text-zinc-400">{choice.hint}</span>
              </button>
            ))}
          </div>
          {role === 'co_owner' && (
            <label className="flex flex-col gap-1 text-xs text-zinc-400">
              This invite is for
              <select
                value={forMember}
                onChange={(e) => {
                  setForMember(e.target.value)
                  const picked = ownMembers?.find((m) => m.id === e.target.value)
                  if (picked && !label.trim()) setLabel(picked.name)
                }}
                className={field}
              >
                <option value="">Someone else (use the name above)</option>
                {ownMembers?.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <span className="text-[11px] text-zinc-500">Their device will open on this profile.</span>
            </label>
          )}
          {error && <p role="alert" className="font-mono text-[11px] text-rose-400">{error}</p>}
          <button type="button" onClick={generate} disabled={busy} className={primary}>
            {busy ? 'Generating…' : 'Generate QR'}
          </button>
        </>
      )}
    </Modal>
  )
}

/** Receiving side: scan or paste a pairing code, name the vault, store its key. */
export function LinkModal({ onClose }: { onClose: () => void }) {
  const [scanning, setScanning] = useState(false)
  const [pasted, setPasted] = useState('')
  const [imported, setImported] = useState<ImportedPairing | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const syncingShared = useSharedVaultSyncing()

  const handleCode = useCallback(async (code: string) => {
    setScanning(false)
    setError(null)
    try {
      const result = await importPairingBundle(code.trim())
      if (result.vaultId === getOrCreateVaultId()) return setError('That is this device’s own vault code.')
      setImported(result)
      // Pre-fill the owner's suggested name (a bare "My Household" would clash with your own, so that one is left blank).
      setName(result.vaultName && result.vaultName !== GENERIC_VAULT_NAME ? result.vaultName : '')
    } catch (e) {
      setError(e instanceof EnvelopeError ? e.message : 'Could not read that code.')
    }
  }, [])

  // Stable identity: the scanner restarts the camera whenever its callback changes.
  const handleScan = useCallback((data: string) => void handleCode(data), [handleCode])

  const save = async () => {
    if (!imported) return
    if (!name.trim()) return setError('Give this vault a name.')
    try {
      setBusy(true)
      await completePairing(imported, name)
      onClose()
    } catch {
      setBusy(false)
      setError('Could not save the vault. Please try again.')
    }
  }

  if (scanning) return <QrScannerPanel title="Scan Pairing QR" onResult={handleScan} onClose={() => setScanning(false)} />

  return (
    <Modal title="LINK ANOTHER VAULT" onClose={onClose}>
      {imported ? (
        <>
          <p className="text-xs text-zinc-400">
            You will join as <span className="font-bold text-[color:var(--accent-gold)]">{ROLE_NAME[imported.role]}</span>
            {imported.role === 'trusted_viewer' ? ' (read-only).' : ' (read/write on shared records).'}
          </p>
          <input aria-label="Vault name" placeholder="Vault name (e.g. Sricharan's Vault)" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={field} />
          {error && <p role="alert" className="font-mono text-[11px] text-rose-400">{error}</p>}
          <button type="button" onClick={save} disabled={busy} className={primary}>
            {busy || syncingShared ? 'Syncing shared vault...' : 'Save Vault'}
          </button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => setScanning(true)} className={secondary}>
            <ScanLine className="h-4 w-4" /> Scan QR
          </button>
          <textarea
            aria-label="Pairing code"
            placeholder="…or paste the pairing code (KOSH1.…)"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={3}
            className="w-full rounded border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-white placeholder-zinc-600 focus:border-[color:var(--accent-gold)] focus:outline-none"
          />
          {error && <p role="alert" className="font-mono text-[11px] text-rose-400">{error}</p>}
          <button type="button" onClick={() => void handleCode(pasted)} disabled={!pasted.trim()} className={primary}>
            Use Code
          </button>
        </>
      )}
    </Modal>
  )
}

const dateText = (ms: number) => new Date(ms).toLocaleDateString()

/** Settings → Share & Pair Device. Rendered only for the owner of their own household. */
export function SharePairPanel() {
  const [modal, setModal] = useState<'generate' | 'link' | null>(null)
  // Keys are deliberately left out of what the UI holds.
  const issued = useLiveQuery(async () => (await db.issued_pairings.toArray()).map(({ pairingId, label, role, pairedAt }) => ({ pairingId, label, role, pairedAt })), [])
  const linked = useLiveQuery(async () => (await db.paired_vaults.toArray()).map(({ vaultId, label, role, pairedAt }) => ({ vaultId, label, role, pairedAt })), [])

  const [notice, setNotice] = useState<string | null>(null)
  const revoke = async (pairingId: string, label: string) => {
    if (!window.confirm(`Stop sharing with ${label}? They keep anything already on their device.`)) return
    const pairing = await db.issued_pairings.get(pairingId)
    // Purge their encrypted mailbox from the relay first: once the row is gone so is the token that authorises it.
    const purged = pairing ? await deleteMailbox(pairing) : true
    await db.issued_pairings.delete(pairingId)
    setNotice(purged ? null : 'Revoked here, but the relay could not be reached to delete their mailbox. It expires on its own within 90 days.')
  }

  const [renaming, setRenaming] = useState<{ vaultId: string; text: string } | null>(null)
  const saveRename = async () => {
    if (!renaming) return
    const text = renaming.text.trim()
    if (text) await db.paired_vaults.update(renaming.vaultId, { label: text })
    setRenaming(null)
  }

  const unlink = async (vaultId: string, label: string) => {
    if (!window.confirm(`Remove "${label}" and the data it shared with this device?`)) return
    await db.transaction('rw', db.paired_vaults, db.household_members, db.household_assets, db.household_records, async () => {
      await db.paired_vaults.delete(vaultId)
      await db.household_members.filter((m) => m.sourceVaultId === vaultId).delete()
      await db.household_assets.filter((a) => a.sourceVaultId === vaultId).delete()
      await db.household_records.filter((r) => r.sourceVaultId === vaultId).delete()
    })
    if (getActiveSpaceId() === vaultId) setActiveSpaceId(LOCAL_SPACE)
  }

  const row = 'flex min-h-12 items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-900/90 px-3 py-2'
  const remove = 'shrink-0 rounded border border-rose-500/40 px-2.5 py-1.5 font-mono text-[11px] font-bold text-rose-300 touch-manipulation'

  return (
    <section className="space-y-2">
      <h2 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-gray-500">Share &amp; Pair Device</h2>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setModal('generate')} className={secondary}>
          <QrCode className="h-4 w-4" /> Pairing QR
        </button>
        <button type="button" onClick={() => setModal('link')} className={secondary}>
          <ScanLine className="h-4 w-4" /> Link Vault
        </button>
      </div>

      {notice && (
        <p role="status" className="font-mono text-[11px] text-amber-400">
          {notice}
        </p>
      )}

      {(issued?.length ?? 0) > 0 && (
        <div className="space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Paired devices</p>
          {issued?.map((p) => (
            <div key={p.pairingId} className={row}>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-zinc-100">{p.label}</span>
                <span className="block font-mono text-[10px] text-zinc-500">
                  {ROLE_NAME[p.role]} · {dateText(p.pairedAt)}
                </span>
              </span>
              <button type="button" onClick={() => void revoke(p.pairingId, p.label)} className={remove}>
                Revoke
              </button>
            </div>
          ))}
        </div>
      )}

      {(linked?.length ?? 0) > 0 && (
        <div className="space-y-1.5">
          <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">Linked vaults</p>
          {linked?.map((v) => (
            <div key={v.vaultId} className={row}>
              {renaming?.vaultId === v.vaultId ? (
                <input
                  aria-label="Vault name"
                  autoFocus
                  value={renaming.text}
                  maxLength={60}
                  onChange={(e) => setRenaming({ vaultId: v.vaultId, text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveRename()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  className="h-9 min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 text-sm text-white focus:border-[color:var(--accent-gold)] focus:outline-none"
                />
              ) : (
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold text-zinc-100">{v.label}</span>
                  <span className="block font-mono text-[10px] text-zinc-500">
                    {ROLE_NAME[v.role]} · {dateText(v.pairedAt)}
                  </span>
                </span>
              )}
              <span className="flex shrink-0 items-center gap-1.5">
                {renaming?.vaultId === v.vaultId ? (
                  <button type="button" onClick={() => void saveRename()} className="rounded border border-emerald-500/40 px-2.5 py-1.5 font-mono text-[11px] font-bold text-emerald-300 touch-manipulation">
                    Save
                  </button>
                ) : (
                  <button type="button" onClick={() => setRenaming({ vaultId: v.vaultId, text: v.label })} className="rounded border border-zinc-700 px-2.5 py-1.5 font-mono text-[11px] font-bold text-zinc-300 touch-manipulation">
                    Rename
                  </button>
                )}
                <button type="button" onClick={() => void unlink(v.vaultId, v.label)} className={remove}>
                  Remove
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {modal === 'generate' && <GenerateModal onClose={() => setModal(null)} />}
      {modal === 'link' && <LinkModal onClose={() => setModal(null)} />}
    </section>
  )
}
