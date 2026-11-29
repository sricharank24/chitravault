import { useMemo, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type VaultDocument } from '../db'
import type { HouseholdRecord, RecordVisibility } from '../types/household'

/**
 * View lens: `owner` sees every record; `trusted` (a spouse / trusted person looking at the phone) sees only
 * `household` and `trusted` records. `private` records are dropped before any list, count or summary is built,
 * so nothing downstream can leak them.
 */
export type PersonaLens = 'owner' | 'trusted'

const KEY = 'kosh_persona_lens'
const listeners = new Set<() => void>()

export function getPersonaLens(): PersonaLens {
  try {
    return localStorage.getItem(KEY) === 'trusted' ? 'trusted' : 'owner'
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

export const visibilityOf = (record: Pick<HouseholdRecord, 'visibility'>): RecordVisibility => record.visibility ?? 'household'

export function isVisibleInLens(record: Pick<HouseholdRecord, 'visibility'>, lens: PersonaLens): boolean {
  return lens === 'owner' || visibilityOf(record) !== 'private'
}

export const filterForLens = (records: HouseholdRecord[], lens: PersonaLens): HouseholdRecord[] =>
  lens === 'owner' ? records : records.filter((r) => isVisibleInLens(r, lens))

/**
 * Legacy `db.documents` rows (never migrated, and with no visibility field) as the lens allows: none at all in
 * Trusted View, since there is no way to tell which of them the owner meant to keep private. `undefined` while loading.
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
