import { useSyncExternalStore } from 'react'
import { db } from '../db'
import type { ImportedPairing } from './cryptoEnvelope'
import { pullPairedVault } from './syncTransport'
import { setActiveSpaceId } from './vaultSpace'

/** Track F1: finishing any pairing (onboarding or Settings) pulls the vault immediately and lands on Household. */
let syncing = false
const listeners = new Set<() => void>()
const setSyncing = (v: boolean) => {
  syncing = v
  listeners.forEach((l) => l())
}
export const useSharedVaultSyncing = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => syncing, () => false)

export const NAVIGATE_HOUSEHOLD_EVENT = 'kosh:navigate-household'
export const PAIRING_COMPLETE_EVENT = 'kosh:pairing-complete'

/** Stores the paired vault, pulls it, switches the active space to it and asks the app to show Household. */
export async function completePairing(imported: ImportedPairing, rawLabel: string): Promise<{ pulled: boolean }> {
  const taken = new Set((await db.paired_vaults.toArray()).filter((v) => v.vaultId !== imported.vaultId).map((v) => v.label))
  let label = rawLabel.trim()
  for (let n = 2; taken.has(label); n++) label = `${rawLabel.trim()} (${n})`
  await db.paired_vaults.put({ vaultId: imported.vaultId, label, role: imported.role, cryptoKey: imported.cryptoKey, pairingId: imported.pairingId, linkedMemberId: imported.linkedMemberId, linkedMemberName: imported.linkedMemberName, pairedAt: Date.now() })
  setSyncing(true)
  let pulled = false
  try {
    pulled = (await pullPairedVault(imported.vaultId)).status === 'updated'
  } catch {
    // Offline or the owner has not synced yet: the vault is still linked and background sync will fill it in.
  } finally {
    setSyncing(false)
  }
  setActiveSpaceId(imported.vaultId)
  window.dispatchEvent(new Event(NAVIGATE_HOUSEHOLD_EVENT))
  window.dispatchEvent(new Event(PAIRING_COMPLETE_EVENT))
  return { pulled }
}
