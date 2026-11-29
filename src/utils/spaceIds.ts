import type { HouseholdRecord } from '../types/household'
import type { VaultSpace } from './vaultSpace'

/**
 * Row ids are Dexie primary keys, so they are global across spaces, and some are constants (every device seeds a
 * member called `member_self_primary`). Rows that belong to a paired vault therefore live under `<vaultId>~<id>`:
 * an imported member can never overwrite the local household's own rows. The relay carries the original ids;
 * they are scoped when a vault is pulled and unscoped when a Co-Owner pushes changes back.
 */
const SEP = '~'
const prefixOf = (vaultId: string) => `${vaultId}${SEP}`

export const scopeId = (vaultId: string, id: string): string => (id.startsWith(prefixOf(vaultId)) ? id : prefixOf(vaultId) + id)
export const unscopeId = (vaultId: string, id: string): string => (id.startsWith(prefixOf(vaultId)) ? id.slice(prefixOf(vaultId).length) : id)

/** Applies `map` to every id a record refers to: its own, its owner, and the members a policy covers. */
function mapRecordIds(record: HouseholdRecord, map: (id: string) => string): HouseholdRecord {
  const details = record.details ? { ...record.details } : undefined
  if (details) {
    if (Array.isArray(details.covered_members)) details.covered_members = details.covered_members.map(map)
    const tpa = details.member_tpa_ids
    if (tpa && typeof tpa === 'object' && !Array.isArray(tpa)) {
      details.member_tpa_ids = Object.fromEntries(Object.entries(tpa).map(([id, value]) => [map(id), value]))
    }
  }
  return { ...record, id: map(record.id), ownerId: map(record.ownerId), ...(details ? { details } : {}) }
}

export const scopeRecord = (vaultId: string, record: HouseholdRecord) => mapRecordIds(record, (id) => scopeId(vaultId, id))
export const unscopeRecord = (vaultId: string, record: HouseholdRecord) => mapRecordIds(record, (id) => unscopeId(vaultId, id))

/** A fresh id for something created in `space`: plain in your own household, `<vaultId>~…` inside a paired vault so a later pull lines up with it. */
export function scopedNewId(space: VaultSpace, prefix: string): string {
  const id = `${prefix}_${crypto.randomUUID()}`
  return space.kind === 'external' ? scopeId(space.vaultId, id) : id
}
