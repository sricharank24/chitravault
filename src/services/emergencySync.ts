import { db } from '../db'
import type { HouseholdAsset, HouseholdMember, HouseholdRecord, MemberRole } from '../types/household'
import { extractPhoneNumbers } from '../utils/phone'
import { coveredMemberIds } from '../utils/floater'

/**
 * Everything the lock-screen emergency sheet and the "copy emergency card" text need, read from the
 * household model. `extractEmergencyData` is pure; `loadEmergencyData` reads the live Dexie tables.
 */

const ROLE_NAMES: Record<MemberRole, string> = { self: 'Self', spouse: 'Spouse', child: 'Child', parent: 'Parent' }

export interface MemberVitals {
  memberId: string
  name: string
  relationship: string
  /** Undefined when not recorded (or marked unknown). */
  bloodGroup?: string
  /** Critical medical notes: the notes of the member's Health Note records. */
  notes: string[]
}

export interface HealthEmergencyCard {
  recordId: string
  insurer: string
  policyNumber: string
  tpaDesk: string
  /** The helpline text as saved ("1800 … or 1800 …"). */
  helplineText: string
  /** Each dialable number found in it. */
  helplines: string[]
  coveredNames: string[]
}

export interface RsaCard {
  recordId: string
  vehicleName: string
  vehicleReg: string
  insurer: string
  policyNumber: string
  helplineText: string
  helplines: string[]
}

export interface EmergencyData {
  vitals: MemberVitals[]
  health: HealthEmergencyCard | null
  rsa: RsaCard[]
}

const today = (now: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const isLive = (record: HouseholdRecord, now: Date) => !record.expiryDate || record.expiryDate >= today(now)

const isHealthPolicy = (r: HouseholdRecord) => r.category === 'health' && (r.subType === 'mediclaim' || r.subType === 'cashless_card')
const isVehicleInsurance = (r: HouseholdRecord) => r.category === 'vehicles' && (r.subType.includes('insurance') || /insur/i.test(r.title))

export function extractEmergencyData(
  members: HouseholdMember[],
  records: HouseholdRecord[],
  assets: HouseholdAsset[],
  now: Date = new Date(),
): EmergencyData {
  const ordered = [...members].sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)))

  const vitals = ordered.map((member): MemberVitals => {
    const notes = records
      .filter((r) => r.ownerId === member.id && r.subType === 'health_note')
      .map((r) => (r.notes ?? '').trim())
      .filter(Boolean)
    return {
      memberId: member.id,
      name: member.name,
      relationship: ROLE_NAMES[member.role],
      bloodGroup: member.bloodGroup && member.bloodGroup !== 'UNKNOWN' ? member.bloodGroup : undefined,
      notes,
    }
  })

  // Primary health card: a policy that covers the primary member (as owner or on a floater), not lapsed, floaters first.
  const primaryId = ordered[0]?.id
  const rank = (r: HouseholdRecord) =>
    (primaryId && (r.ownerId === primaryId || coveredMemberIds(r).includes(primaryId)) ? 4 : 0) +
    (isLive(r, now) ? 2 : 0) +
    (r.details?.plan_type === 'floater' ? 1 : 0)
  const bestHealth = records.filter(isHealthPolicy).sort((a, b) => rank(b) - rank(a))[0]
  const memberName = (id: string) => members.find((m) => m.id === id)?.name
  const health: HealthEmergencyCard | null = bestHealth
    ? {
        recordId: bestHealth.id,
        insurer: bestHealth.institutionOrIssuer || bestHealth.title,
        policyNumber: bestHealth.accountOrPolicyNumber ?? '',
        tpaDesk: text(bestHealth.details?.tpa),
        helplineText: text(bestHealth.details?.toll_free),
        helplines: extractPhoneNumbers(text(bestHealth.details?.toll_free)),
        coveredNames: coveredMemberIds(bestHealth).flatMap((id) => memberName(id) ?? []),
      }
    : null

  // One RSA card per vehicle: its newest still-valid insurance (or the most recent one if all have lapsed).
  const byVehicle = new Map<string, HouseholdRecord>()
  for (const record of records.filter(isVehicleInsurance)) {
    const current = byVehicle.get(record.ownerId)
    const better = !current || (isLive(record, now) && !isLive(current, now)) || (isLive(record, now) === isLive(current, now) && (record.expiryDate ?? '') > (current.expiryDate ?? ''))
    if (better) byVehicle.set(record.ownerId, record)
  }
  const rsa = [...byVehicle.values()].map((record): RsaCard => {
    const vehicle = assets.find((a) => a.id === record.ownerId)
    return {
      recordId: record.id,
      vehicleName: vehicle?.name ?? record.title,
      vehicleReg: vehicle?.identifier ?? '',
      insurer: record.institutionOrIssuer || record.title,
      policyNumber: record.accountOrPolicyNumber ?? '',
      helplineText: text(record.details?.toll_free),
      helplines: extractPhoneNumbers(text(record.details?.toll_free)),
    }
  })

  return { vitals, health, rsa }
}

/** Reads the live household tables. Works before unlock and offline: it's only IndexedDB. */
export async function loadEmergencyData(now: Date = new Date()): Promise<EmergencyData> {
  const [members, records, assets] = await Promise.all([db.household_members.toArray(), db.household_records.toArray(), db.household_assets.toArray()])
  return extractEmergencyData(members, records, assets, now)
}
