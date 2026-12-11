import { useMemo, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { GENERIC_VAULT_NAME, type SyncRole } from './cryptoEnvelope'

/**
 * Which vault the app is showing: this device's own household (`local`) or a vault paired from someone else.
 * An external space enforces its paired role and sees only data tagged with its `sourceVaultId`, so the two
 * households never mix. Keys live in IndexedDB (`paired_vaults`); only the selected id is kept in localStorage.
 */
export const LOCAL_SPACE = 'local'
const KEY = 'kosh_active_space'
const listeners = new Set<() => void>()

export function getActiveSpaceId(): string {
  try {
    return localStorage.getItem(KEY) || LOCAL_SPACE
  } catch {
    return LOCAL_SPACE
  }
}

export function setActiveSpaceId(id: string): void {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Storage unavailable — the choice lasts until reload.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/**
 * The name offered to a person being paired: "<primary member's first name>'s Vault", or "My Household" while there
 * is no real name yet (the seeded "Me (Self)" placeholder does not count).
 */
export async function getDefaultVaultName(): Promise<string> {
  const own = (await db.household_members.toArray()).filter((m) => !m.sourceVaultId)
  const primary = own.find((m) => m.isPrimary) ?? own.find((m) => m.role === 'self')
  const first = primary?.name.trim().split(/\s+/)[0]
  return first && !/^me$/i.test(first) ? `${first}'s Vault` : GENERIC_VAULT_NAME
}

/** A paired vault as the UI sees it: never includes the key. */
export interface PairedVaultInfo {
  vaultId: string
  label: string
  role: SyncRole
  pairedAt: number
  lastSyncedAt?: number
  linkedMemberId?: string
  linkedMemberName?: string
  linkedMemberPrompted?: boolean
}

export type VaultSpace = { kind: 'local' } | { kind: 'external'; vaultId: string; label: string; role: SyncRole; linkedMemberId?: string; linkedMemberPrompted?: boolean }

export const ROLE_NAME: Record<SyncRole, string> = { co_owner: 'Co-Owner', trusted_viewer: 'Trusted' }

/** Paired vaults on this device (without keys). `undefined` while loading. */
export function usePairedVaults(): PairedVaultInfo[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.paired_vaults.toArray()
    return rows.map(({ vaultId, label, role, pairedAt, lastSyncedAt, linkedMemberId, linkedMemberName, linkedMemberPrompted }) => ({ vaultId, label, role, pairedAt, lastSyncedAt, linkedMemberId, linkedMemberName, linkedMemberPrompted })).sort((a, b) => a.pairedAt - b.pairedAt)
  }, [])
}

/**
 * The space in view. While the paired-vault list is still loading, a stored external choice resolves to the most
 * restrictive space (Trusted, scoped to that vault) rather than `local`, so a reload never flashes private records.
 * A stored id that no longer exists (the vault was removed) falls back to `local`.
 */
export function useVaultSpace(): VaultSpace {
  const id = useSyncExternalStore(subscribe, getActiveSpaceId, () => LOCAL_SPACE)
  const vaults = usePairedVaults()
  const found = id === LOCAL_SPACE ? undefined : vaults?.find((v) => v.vaultId === id)
  const loadingExternal = id !== LOCAL_SPACE && vaults === undefined
  const vaultId = found?.vaultId ?? (loadingExternal ? id : undefined)
  const label = found?.label ?? ''
  const role: SyncRole = found?.role ?? 'trusted_viewer'
  const linkedMemberId = found?.linkedMemberId
  const linkedMemberPrompted = found?.linkedMemberPrompted
  // Stable identity: consumers use the space as a memo / effect dependency.
  return useMemo<VaultSpace>(() => (vaultId === undefined ? { kind: 'local' } : { kind: 'external', vaultId, label, role, linkedMemberId, linkedMemberPrompted }), [vaultId, label, role, linkedMemberId, linkedMemberPrompted])
}

/** `sourceVaultId` to stamp on anything written in this space (undefined for the local household). */
export const sourceVaultIdOf = (space: VaultSpace): string | undefined => (space.kind === 'external' ? space.vaultId : undefined)
