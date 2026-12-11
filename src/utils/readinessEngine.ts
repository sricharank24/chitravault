import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord } from '../types/household'

/**
 * The Indian Readiness Audit: pure rules that turn a member's (or asset's)
 * records into a score and a list of gaps. No UI, no storage — callers pass in
 * the records that belong to the subject being audited.
 */

export type GapSeverity = 'critical' | 'warning' | 'recommended'

export interface AuditGap {
  id: string
  category: HouseholdCategory
  subType: string
  title: string
  severity: GapSeverity
  message: string
  actionLabel: string
}

export type LifeStage = 'minor' | 'transitioning_adult' | 'adult'

export interface ReadinessReport {
  /** 0–100, rounded. */
  score: number
  totalShields: number
  activeShields: number
  criticalGapsCount: number
  /** Always 'adult' for assets, where life stage doesn't apply. */
  lifeStage: LifeStage
  gaps: AuditGap[]
}

// --- dates -------------------------------------------------------------------


function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  // Reject impossible dates such as 2026-02-31, which Date would roll into March.
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

const toIso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

function addMonthsClamped(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

/** Exact age in years (with the fractional part), measured from the last birthday to the next. Null for a missing or invalid dob. */
export function getAgeInYears(dob: string | undefined, now: Date = new Date()): number | null {
  const birth = dob ? parseIsoDate(dob) : null
  if (!birth) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  let wholeYears = today.getFullYear() - birth.getFullYear()
  const birthdayThisYear = new Date(today.getFullYear(), birth.getMonth(), birth.getDate())
  if (today < birthdayThisYear) wholeYears -= 1

  const lastBirthday = new Date(birth.getFullYear() + wholeYears, birth.getMonth(), birth.getDate())
  const nextBirthday = new Date(birth.getFullYear() + wholeYears + 1, birth.getMonth(), birth.getDate())
  const fraction = (today.getTime() - lastBirthday.getTime()) / (nextBirthday.getTime() - lastBirthday.getTime())
  return wholeYears + fraction
}

/** Minor under 17.5, transitioning from 17.5 up to 18, adult from 18. Without a dob, a child is a minor and everyone else an adult. */
export function getLifeStage(member: Pick<HouseholdMember, 'dob' | 'role'>, now: Date = new Date()): LifeStage {
  const age = getAgeInYears(member.dob, now)
  if (age === null) return member.role === 'child' ? 'minor' : 'adult'
  if (age < 17.5) return 'minor'
  if (age < 18) return 'transitioning_adult'
  return 'adult'
}

const isExpired = (record: HouseholdRecord, today: string) => Boolean(record.expiryDate) && (record.expiryDate as string) < today

// --- shared helpers ----------------------------------------------------------

const hasSubType = (records: HouseholdRecord[], subType: string) => records.some((r) => r.subType === subType)
const hasCategory = (records: HouseholdRecord[], category: HouseholdCategory) => records.some((r) => r.category === category)
const hasBloodGroup = (member: HouseholdMember) => Boolean(member.bloodGroup) && member.bloodGroup !== 'UNKNOWN'

function buildReport(subjectId: string, shields: { active: boolean }[], gaps: AuditGap[], lifeStage: LifeStage): ReadinessReport {
  const totalShields = shields.length
  const activeShields = shields.filter((shield) => shield.active).length
  return {
    score: Math.round((activeShields / totalShields) * 100),
    totalShields,
    activeShields,
    criticalGapsCount: gaps.filter((gap) => gap.severity === 'critical').length,
    lifeStage,
    gaps: gaps.map((gap) => ({ ...gap, id: `${subjectId}:${gap.id}` })),
  }
}

// --- members -----------------------------------------------------------------

/**
 * Audits one member. `records` must be that member's own records.
 * `now` is injectable so age and expiry rules can be tested on fixed dates.
 */
export function auditMemberReadiness(member: HouseholdMember, records: HouseholdRecord[], now: Date = new Date()): ReadinessReport {
  const lifeStage = getLifeStage(member, now)
  const today = toIso(now)
  const gaps: AuditGap[] = []
  const shields: { active: boolean }[] = []

  const shield = (active: boolean, gap?: AuditGap) => {
    shields.push({ active })
    if (!active && gap) gaps.push(gap)
  }

  if (lifeStage === 'minor' || lifeStage === 'transitioning_adult') {
    shield(hasBloodGroup(member), {
      id: 'blood_group',
      category: 'health',
      subType: 'blood_group',
      title: 'Blood Group',
      severity: 'critical',
      message: 'Blood group not documented',
      actionLabel: 'Add Blood Group',
    })
    shield(hasCategory(records, 'health'), {
      id: 'health_cover',
      category: 'health',
      subType: 'mediclaim',
      title: 'Health Cover',
      severity: 'critical',
      message: 'Child not covered by Mediclaim/Floater',
      actionLabel: 'Add Health Cover',
    })
    shield(hasSubType(records, 'aadhaar'), {
      id: 'aadhaar',
      category: 'identity',
      subType: 'aadhaar',
      title: 'Aadhaar',
      severity: 'critical',
      message: 'Aadhaar card missing',
      actionLabel: 'Add Aadhaar',
    })

    const passports = records.filter((r) => r.subType === 'passport')
    shields.push({ active: passports.length > 0 })
    if (passports.length === 0) {
      gaps.push({
        id: 'passport',
        category: 'identity',
        subType: 'passport',
        title: 'Passport',
        severity: 'recommended',
        message: 'Passport not on file',
        actionLabel: 'Add Passport',
      })
    } else {
      const renewalHorizon = toIso(addMonthsClamped(now, 9))
      const due = passports.find((p) => p.expiryDate && p.expiryDate <= renewalHorizon)
      if (due) {
        gaps.push({
          id: 'passport_renewal',
          category: 'identity',
          subType: 'passport',
          title: 'Passport',
          severity: 'warning',
          message: isExpired(due, today)
            ? 'Child passport expired - renew now (5-year validity window)'
            : 'Child passport renewal due - 5-year validity window',
          actionLabel: 'Renew Passport',
        })
      }
    }

    if (lifeStage === 'transitioning_adult') {
      if (!hasSubType(records, 'voter_id')) {
        gaps.push({
          id: 'prepare_voter_id',
          category: 'identity',
          subType: 'voter_id',
          title: 'Voter ID (EPIC)',
          severity: 'recommended',
          message: 'Approaching 18: Prepare for Voter ID (EPIC) registration',
          actionLabel: 'Plan Voter ID',
        })
      }
      gaps.push({
        id: 'prepare_adult_pan',
        category: 'identity',
        subType: 'pan',
        title: 'PAN',
        severity: 'recommended',
        message: 'Approaching 18: Prepare to upgrade Minor PAN to Adult PAN',
        actionLabel: 'Plan PAN Upgrade',
      })
    }

    return buildReport(member.id, shields, gaps, lifeStage)
  }

  // Adult: self, spouse, parent, or a child who has turned 18.
  shield(hasSubType(records, 'aadhaar'), {
    id: 'aadhaar',
    category: 'identity',
    subType: 'aadhaar',
    title: 'Aadhaar',
    severity: 'critical',
    message: 'Aadhaar card missing',
    actionLabel: 'Add Aadhaar',
  })
  shield(hasSubType(records, 'pan'), {
    id: 'pan',
    category: 'identity',
    subType: 'pan',
    title: 'PAN',
    severity: 'critical',
    message: 'PAN card missing',
    actionLabel: 'Add PAN',
  })
  shield(hasBloodGroup(member), {
    id: 'blood_group',
    category: 'health',
    subType: 'blood_group',
    title: 'Blood Group',
    severity: 'warning',
    message: 'Blood group not documented',
    actionLabel: 'Add Blood Group',
  })
  shield(hasCategory(records, 'health'), {
    id: 'health_cover',
    category: 'health',
    subType: 'mediclaim',
    title: 'Health Cover',
    severity: 'critical',
    message: 'Mediclaim / Emergency cover missing',
    actionLabel: 'Add Health Cover',
  })
  shield(hasCategory(records, 'banking'), {
    id: 'bank_account',
    category: 'banking',
    subType: 'savings_account',
    title: 'Bank Account',
    severity: 'critical',
    message: 'Primary savings or salary account missing',
    actionLabel: 'Add Bank Account',
  })

  // Sixth shield. Earners (self, spouse) need a term policy. For a parent or an adult
  // child it's the nominee check: covered unless a record is flagged as missing one.
  const missingNominees = records.filter(
    (r) => (r.category === 'banking' || r.category === 'investments' || r.category === 'life') && r.nomineeStatus === 'missing',
  )
  const needsTermLife = member.role === 'self' || member.role === 'spouse'
  if (needsTermLife) {
    shield(hasCategory(records, 'life'), {
      id: 'term_life',
      category: 'life',
      subType: 'term_life',
      title: 'Term Life',
      severity: 'warning',
      message: 'Term life cover missing',
      actionLabel: 'Add Term Life',
    })
  } else {
    shield(missingNominees.length === 0)
  }
  for (const record of missingNominees) {
    gaps.push({
      id: `nominee:${record.id}`,
      category: record.category,
      subType: record.subType,
      title: record.title,
      severity: 'warning',
      message: `Nominee not registered for ${record.title}`,
      actionLabel: 'Add Nominee',
    })
  }

  if (member.role === 'child') {
    if (!hasSubType(records, 'voter_id')) {
      gaps.push({
        id: 'voter_id',
        category: 'identity',
        subType: 'voter_id',
        title: 'Voter ID',
        severity: 'recommended',
        message: 'Eligible for Voter ID registration',
        actionLabel: 'Add Voter ID',
      })
    }
    if (!hasSubType(records, 'driving_licence')) {
      gaps.push({
        id: 'driving_licence',
        category: 'identity',
        subType: 'driving_licence',
        title: 'Driving Licence',
        severity: 'recommended',
        message: 'Eligible for Driving Licence',
        actionLabel: 'Add Driving Licence',
      })
    }
  }

  return buildReport(member.id, shields, gaps, lifeStage)
}

// --- assets ------------------------------------------------------------------

const isInsurance = (record: HouseholdRecord) => record.subType.includes('insurance') || /insur/i.test(record.title)

/** Audits one vehicle or property. `records` must be that asset's own records. */
export function auditAssetReadiness(asset: HouseholdAsset, records: HouseholdRecord[], now: Date = new Date()): ReadinessReport {
  const today = toIso(now)
  const gaps: AuditGap[] = []
  const shields: { active: boolean }[] = []

  if (asset.type === 'vehicle') {
    const rc = hasSubType(records, 'rc')
    shields.push({ active: rc })
    if (!rc) {
      gaps.push({
        id: 'rc',
        category: 'vehicles',
        subType: 'rc',
        title: 'Registration Certificate',
        severity: 'critical',
        message: 'RC missing',
        actionLabel: 'Add RC',
      })
    }

    const insurance = records.filter(isInsurance)
    const insured = insurance.some((r) => !isExpired(r, today))
    shields.push({ active: insured })
    if (insurance.length === 0) {
      gaps.push({
        id: 'insurance',
        category: 'vehicles',
        subType: 'insurance',
        title: 'Motor Insurance',
        severity: 'critical',
        message: 'Motor Insurance missing',
        actionLabel: 'Add Insurance',
      })
    } else if (!insured) {
      gaps.push({
        id: 'insurance_expired',
        category: 'vehicles',
        subType: 'insurance',
        title: 'Motor Insurance',
        severity: 'critical',
        message: 'Motor Insurance expired',
        actionLabel: 'Renew Insurance',
      })
    }

    const puc = records.filter((r) => r.subType === 'puc')
    const pucValid = puc.some((r) => !isExpired(r, today))
    shields.push({ active: pucValid })
    if (puc.length === 0) {
      gaps.push({
        id: 'puc',
        category: 'vehicles',
        subType: 'puc',
        title: 'PUC',
        severity: 'warning',
        message: 'PUC certificate missing',
        actionLabel: 'Add PUC',
      })
    } else if (!pucValid) {
      gaps.push({
        id: 'puc_expired',
        category: 'vehicles',
        subType: 'puc',
        title: 'PUC',
        severity: 'warning',
        message: 'PUC expired',
        actionLabel: 'Renew PUC',
      })
    }

    const fastag = hasSubType(records, 'fastag')
    shields.push({ active: fastag })
    if (!fastag) {
      gaps.push({
        id: 'fastag',
        category: 'vehicles',
        subType: 'fastag',
        title: 'FASTag',
        severity: 'recommended',
        message: 'FASTag not on file',
        actionLabel: 'Add FASTag',
      })
    }
  } else if (asset.tenure === 'rented') {
    // A rented home is covered by its lease: never a false "Sale Deed missing".
    const lease = hasSubType(records, 'rental_agreement')
    shields.push({ active: lease })
    if (!lease) {
      gaps.push({
        id: 'rental_agreement',
        category: 'property',
        subType: 'rental_agreement',
        title: 'Rental Agreement',
        severity: 'critical',
        message: 'Rental Agreement missing',
        actionLabel: 'Add Rental Agreement',
      })
    }
  } else {
    const deed = hasSubType(records, 'sale_deed')
    shields.push({ active: deed })
    if (!deed) {
      gaps.push({
        id: 'sale_deed',
        category: 'property',
        subType: 'sale_deed',
        title: 'Sale Deed',
        severity: 'critical',
        message: 'Sale Deed missing',
        actionLabel: 'Add Sale Deed',
      })
    }

    const tax = hasSubType(records, 'property_tax') || hasSubType(records, 'e_khata')
    shields.push({ active: tax })
    if (!tax) {
      gaps.push({
        id: 'property_tax',
        category: 'property',
        subType: 'property_tax',
        title: 'Property Tax / Khata',
        severity: 'warning',
        message: 'Property Tax / e-Khata missing',
        actionLabel: 'Add Property Tax',
      })
    }
  }

  return buildReport(asset.id, shields, gaps, 'adult')
}
