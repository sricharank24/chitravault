import { useMemo, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type VaultDocument } from '../db'
import type { HouseholdRecord } from '../types/household'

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

export function usePersonaLens(): PersonaLens {
  return useSyncExternalStore(subscribe, getPersonaLens, () => 'owner' as const)
}

type Flagged = Pick<HouseholdRecord, 'isPrivate' | 'shareWithTrusted' | 'visibility'>

/** Explicit flags win; records saved by the first E1 build fall back to their `visibility` tier. */
export const isPrivateRecord = (r: Flagged): boolean => r.isPrivate ?? r.visibility === 'private'
export const isSharedWithTrusted = (r: Flagged): boolean => !isPrivateRecord(r) && (r.shareWithTrusted ?? r.visibility === 'trusted')

export function isVisibleInLens(record: Flagged, lens: PersonaLens): boolean {
  if (lens === 'owner') return true
  return lens === 'coowner' ? !isPrivateRecord(record) : isSharedWithTrusted(record)
}

export const filterForLens = (records: HouseholdRecord[], lens: PersonaLens): HouseholdRecord[] =>
  lens === 'owner' ? records : records.filter((r) => isVisibleInLens(r, lens))

/** What the active lens may do. Trusted is strictly read-only; only Owner may export or restore the whole vault. */
export function useLensAccess() {
  const lens = usePersonaLens()
  return { lens, canWrite: lens !== 'trusted', canExport: lens === 'owner' }
}

/**
 * Legacy `db.documents` rows (never migrated, and with no privacy flags) as the lens allows: none at all in
 * Trusted View, since nothing marks them as shared with a trusted person. Owner and Co-Owner see them. `undefined` while loading.
 */
export function useLegacyDocuments(filter?: (doc: VaultDocument) => boolean): VaultDocument[] | undefined {
  const lens = usePersonaLens()
  // The query re-runs when the lens changes; `filter` is expected to be a stable module-level function.
  return useLiveQuery(async () => {
    if (lens === 'trusted') return []
    const all = await db.documents.toArray()
    return filter ? all.filter(filter) : all
  }, [lens, filter])
}

/** Household records as the active lens allows. `undefined` while Dexie is still loading. */
export function useHouseholdRecords(): HouseholdRecord[] | undefined {
  const all = useLiveQuery(() => db.household_records.toArray(), [])
  const lens = usePersonaLens()
  return useMemo(() => (all ? filterForLens(all, lens) : undefined), [all, lens])
}
