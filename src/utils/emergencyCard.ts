import type { VaultDocument } from '../db'
import type { EmergencyData } from '../services/emergencySync'

/**
 * Shown for anything the vault doesn't have. Deliberately NOT a plausible
 * default (an assumed blood group, an invented helpline, "no known
 * allergies"): responders act on this text, and a wrong value is worse than
 * an honest gap.
 */
export const NOT_RECORDED = 'NOT RECORDED'

const clean = (value: string | undefined | null) => (value ?? '').replace(/\s+/g, ' ').trim()
const firstFilled = (...values: (string | undefined | null)[]) => values.map(clean).find(Boolean)

/** Collapses multi-line notes onto one line so the card stays compact on a lock screen. */
const oneLine = (value: string | undefined | null) =>
  (value ?? '')
    .split(/\r?\n/)
    .map(clean)
    .filter(Boolean)
    .join(' / ')

export interface EmergencyCardData {
  bloodGroup: string
  allergies: string
  conditions: string
  insurerProvider: string
  policyNumber: string
  insurerHelpline: string
  vehicleReg: string
  rsaHelpline: string
}

/** The primary person: the household member marked "Self", else the first member saved. */
function findPrimaryMember(docs: VaultDocument[]): VaultDocument | undefined {
  const members = docs.filter((doc) => doc.recordType === 'household_member').sort((a, b) => a.id - b.id)
  return members.find((member) => member.details?.relationship === 'Self') ?? members[0]
}

export function extractEmergencyCardData(docs: VaultDocument[]): EmergencyCardData {
  const member = findPrimaryMember(docs)
  const profile = docs.find((doc) => doc.recordType === 'health_profile')
  const memberNotes = oneLine(member?.details?.medicalAlertNotes)

  // A member's free-text alert notes mix allergies, conditions and medication, so
  // they can't be split; they go under CONDITIONS and ALLERGIES points at them.
  const allergies = firstFilled(profile?.allergies) ?? (memberNotes ? 'SEE MEDICAL NOTES BELOW' : NOT_RECORDED)
  const conditions = [oneLine(profile?.chronicConditions), memberNotes].filter(Boolean).join(' | ') || NOT_RECORDED

  const healthPolicies = docs.filter((doc) => doc.insuranceKind === 'health')
  const healthPolicy = healthPolicies.find((policy) => !isExpired(policy)) ?? healthPolicies[0]

  const motorPolicies = docs.filter((doc) => doc.insuranceKind === 'motor')
  const motorPolicy = motorPolicies.find((policy) => !isExpired(policy)) ?? motorPolicies[0]
  const vehicles = docs.filter((doc) => doc.recordType === 'vehicle_rc')
  const linkedVehicleId = Number(motorPolicy?.details?.linkedVehicleId) || undefined
  const vehicle = vehicles.find((v) => v.id === linkedVehicleId) ?? vehicles[0]

  return {
    bloodGroup: firstFilled(member?.details?.bloodGroup, profile?.bloodGroup) ?? NOT_RECORDED,
    allergies,
    conditions,
    insurerProvider: firstFilled(healthPolicy?.details?.tpaName, healthPolicy?.title) ?? NOT_RECORDED,
    policyNumber: firstFilled(healthPolicy?.documentNumber) ?? NOT_RECORDED,
    insurerHelpline: firstFilled(healthPolicy?.emergencyPhone, healthPolicy?.supportContact) ?? NOT_RECORDED,
    vehicleReg: firstFilled(vehicle?.documentNumber) ?? NOT_RECORDED,
    rsaHelpline: firstFilled(motorPolicy?.supportContact) ?? NOT_RECORDED,
  }
}

function isExpired(doc: VaultDocument): boolean {
  return Boolean(doc.expiryDate) && (doc.expiryDate as string) < new Date().toISOString().slice(0, 10)
}

/** The plain-text card for the clipboard — compact enough to read on a phone lock screen. */
export function buildEmergencyPayload(data: EmergencyCardData): string {
  return [
    '[CRISIS TRIAGE & MEDICAL]',
    `BLOOD: ${data.bloodGroup}`,
    `ALLERGIES: ${data.allergies}`,
    `CONDITIONS: ${data.conditions}`,
    '',
    '[CASHLESS HEALTH INSURANCE]',
    `PROVIDER: ${data.insurerProvider}`,
    `POLICY: ${data.policyNumber}`,
    `24/7 HELPLINE: ${data.insurerHelpline}`,
    '',
    '[VEHICLE RSA & ROADSIDE]',
    `REG NO: ${data.vehicleReg}`,
    `24/7 RSA HOTLINE: ${data.rsaHelpline}`,
    '',
    'SOURCE: KOSH SOVEREIGN VAULT',
  ].join('\n')
}

/** The clipboard card's fields as read from the household model (see services/emergencySync). */
export function cardDataFromHousehold(data: EmergencyData): EmergencyCardData {
  const primary = data.vitals[0]
  const notes = primary?.notes.join(' / ') ?? ''
  const rsa = data.rsa[0]
  return {
    bloodGroup: primary?.bloodGroup ?? NOT_RECORDED,
    allergies: notes ? 'SEE MEDICAL NOTES BELOW' : NOT_RECORDED,
    conditions: oneLine(notes) || NOT_RECORDED,
    insurerProvider: firstFilled(data.health?.tpaDesk, data.health?.insurer) ?? NOT_RECORDED,
    policyNumber: firstFilled(data.health?.policyNumber) ?? NOT_RECORDED,
    insurerHelpline: firstFilled(data.health?.helplineText) ?? NOT_RECORDED,
    vehicleReg: firstFilled(rsa?.vehicleReg) ?? NOT_RECORDED,
    rsaHelpline: firstFilled(rsa?.helplineText) ?? NOT_RECORDED,
  }
}

/** Field by field: the primary card's value, or the fallback's where the primary has nothing recorded. */
export function mergeCardData(primary: EmergencyCardData, fallback: EmergencyCardData): EmergencyCardData {
  const pick = (a: string, b: string) => (a !== NOT_RECORDED ? a : b)
  return {
    bloodGroup: pick(primary.bloodGroup, fallback.bloodGroup),
    allergies: pick(primary.allergies, fallback.allergies),
    conditions: pick(primary.conditions, fallback.conditions),
    insurerProvider: pick(primary.insurerProvider, fallback.insurerProvider),
    policyNumber: pick(primary.policyNumber, fallback.policyNumber),
    insurerHelpline: pick(primary.insurerHelpline, fallback.insurerHelpline),
    vehicleReg: pick(primary.vehicleReg, fallback.vehicleReg),
    rsaHelpline: pick(primary.rsaHelpline, fallback.rsaHelpline),
  }
}
