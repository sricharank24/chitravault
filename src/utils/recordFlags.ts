import type { HouseholdRecord } from '../types/household'

/** Pure (no React / Dexie) so the sync crypto can share the exact rules the UI lenses use. */
type Flagged = Pick<HouseholdRecord, 'isPrivate' | 'shareWithTrusted' | 'visibility'>

/** Explicit flags win; records saved by the first E1 build fall back to their `visibility` tier. */
export const isPrivateRecord = (r: Flagged): boolean => r.isPrivate ?? r.visibility === 'private'
export const isSharedWithTrusted = (r: Flagged): boolean => !isPrivateRecord(r) && (r.shareWithTrusted ?? r.visibility === 'trusted')
