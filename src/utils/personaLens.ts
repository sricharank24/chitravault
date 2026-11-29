import { useMemo, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type VaultDocument } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord } from '../types/household'
import { isPrivateRecord, isSharedWithTrusted } from './recordFlags'
import { useVaultSpace, type VaultSpace } from './vaultSpace'

/**
 * View lens:
 * - `owner`: every record on this device.
 * - `coowner` (spouse): every non-private record, with full read / write.
 * - `trusted` (emergency viewer): read-only, and only records that are `!isPrivate && shareWithTrusted`.
 * Records are filtered before any list, count or summary is built, so nothing downstream can leak the rest.
 */
export type PersonaLens = 'owner' | 'coowner' | 'trusted'

export const LENS_OPTIONS: { value: PersonaLens; label: string }[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'coowner', label: 'Co-Owner' },
  { value: 'trusted', label: 'Trusted' },
]

const KEY = 'kosh_persona_lens'
const listeners = new Set<() => void>()

export function getPersonaLens(): PersonaLens {
  try {
    const stored = localStorage.getItem(KEY)
    return stored === 'trusted' || stored === 'coowner' ? stored : 'owner'
  } catch {
    return 'owner'
  }
}

export function setPersonaLens(lens: PersonaLens): void {
  try {
    localStorage.setItem(KEY, lens)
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

/** The Owner / Co-Owner / Trusted preview the user picked for their OWN household (ignored in an external space). */
export function useStoredLens(): PersonaLens {
  return useSyncExternalStore(subscribe, getPersonaLens, () => 'owner' as const)
}

/**
 * The lens actually in force. In your own household it is your pick; in a paired vault it is dictated by the
 * paired role (`co_owner` → Co-Owner, `trusted_viewer` → Trusted) and cannot be changed.
 */
export function usePersonaLens(): PersonaLens {
  const stored = useStoredLens()
  const space = useVaultSpace()
  if (space.kind === 'local') return stored
  return space.role === 'co_owner' ? 'coowner' : 'trusted'
}

export { isPrivateRecord, isSharedWithTrusted }

type Flagged = Pick<HouseholdRecord, 'isPrivate' | 'shareWithTrusted' | 'visibility'>

export function isVisibleInLens(record: Flagged, lens: PersonaLens): boolean {
  if (lens === 'owner') return true
  return lens === 'coowner' ? !isPrivateRecord(record) : isSharedWithTrusted(record)
}

export const filterForLens = (records: HouseholdRecord[], lens: PersonaLens): HouseholdRecord[] =>
  lens === 'owner' ? records : records.filter((r) => isVisibleInLens(r, lens))

/** Data belongs to exactly one space: untagged rows are this device's own household, tagged rows came from that paired vault. */
export const inSpace = (row: { sourceVaultId?: string }, space: VaultSpace): boolean =>
  space.kind === 'local' ? !row.sourceVaultId : row.sourceVaultId === space.vaultId

/**
 * Whether a record shows in a space under a lens. In a paired Co-Owner vault the viewer also sees their own
 * device-only Private records written there, so the lens filter applies only to the Trusted role and to previews of
 * your own household.
 */
export function isRecordVisible(record: HouseholdRecord, space: VaultSpace, lens: PersonaLens): boolean {
  if (!inSpace(record, space)) return false
  if (space.kind === 'external' && space.role === 'co_owner') return true
  return isVisibleInLens(record, lens)
}

/** What the active lens and space may do. Trusted is strictly read-only; only the Owner of their own household may export, restore or pair. */
export function useLensAccess() {
  const lens = usePersonaLens()
  const space = useVaultSpace()
  const isLocalSpace = space.kind === 'local'
  return { lens, space, isLocalSpace, canWrite: lens !== 'trusted', canExport: isLocalSpace && lens === 'owner' }
}

/**
 * Legacy `db.documents` rows are this device's own household and carry no privacy flags: they are hidden from the
 * Trusted lens and from every paired vault. Owner and Co-Owner previews of your own household see them. `undefined` while loading.
 */
export function useLegacyDocuments(filter?: (doc: VaultDocument) => boolean): VaultDocument[] | undefined {
  const { lens, isLocalSpace } = useLensAccess()
  const allowed = isLocalSpace && lens !== 'trusted'
  // The query re-runs when access changes; `filter` is expected to be a stable module-level function.
  return useLiveQuery(async () => {
    if (!allowed) return []
    const all = await db.documents.toArray()
    return filter ? all.filter(filter) : all
  }, [allowed, filter])
}

/** Household records as the active space and lens allow. `undefined` while Dexie is still loading. */
export function useHouseholdRecords(): HouseholdRecord[] | undefined {
  const all = useLiveQuery(() => db.household_records.toArray(), [])
  const space = useVaultSpace()
  const lens = usePersonaLens()
  return useMemo(() => (all ? all.filter((r) => isRecordVisible(r, space, lens)) : undefined), [all, space, lens])
}

/** Members of the space in view. */
export function useHouseholdMembers(): HouseholdMember[] | undefined {
  const all = useLiveQuery(() => db.household_members.toArray(), [])
  const space = useVaultSpace()
  return useMemo(() => all?.filter((m) => inSpace(m, space)), [all, space])
}

/** Assets of the space in view. */
export function useHouseholdAssets(): HouseholdAsset[] | undefined {
  const all = useLiveQuery(() => db.household_assets.toArray(), [])
  const space = useVaultSpace()
  return useMemo(() => all?.filter((a) => inSpace(a, space)), [all, space])
}
