/**
 * Pulls Aadhaar and PAN numbers out of OCR text, and only returns ones that pass
 * real checks — a Verhoeff checksum for Aadhaar, the structural rules for PAN —
 * so a pincode, phone number or stray word is never mistaken for an ID.
 */

// Verhoeff algorithm tables (the checksum UIDAI uses for the 12th Aadhaar digit).
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

/** True when the digit string (check digit included) satisfies the Verhoeff checksum. */
export function verhoeffValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false
  let c = 0
  const reversed = digits.split('').reverse()
  for (let i = 0; i < reversed.length; i++) c = D[c][P[i % 8][Number(reversed[i])]]
  return c === 0
}

/** A real Aadhaar: 12 digits, not starting 0 or 1, passing the Verhoeff checksum. */
export function isValidAadhaar(digits: string): boolean {
  return /^[2-9]\d{11}$/.test(digits) && verhoeffValid(digits)
}

export const formatAadhaarNumber = (digits: string) => (digits.match(/.{1,4}/g) ?? []).join(' ')

// 12 digits in groups of 4 (space / hyphen separated, or run together). The lookarounds refuse digits
// adjacent on either side, so the 16-digit Virtual ID, longer account numbers and phone numbers can't
// donate a 12-digit slice. Separators are space/tab/hyphen only: a pincode on the next line is not "adjacent".
const AADHAAR_RE = /(?<!\d)(?<!\d[ \t-])(\d{4})[ \t-]?(\d{4})[ \t-]?(\d{4})(?![ \t-]?\d)/g

/** The first checksum-valid Aadhaar number in the text, formatted `XXXX XXXX XXXX`, or null. */
export function extractAadhaar(text: string): string | null {
  for (const match of text.matchAll(AADHAAR_RE)) {
    const digits = `${match[1]}${match[2]}${match[3]}`
    if (isValidAadhaar(digits)) return formatAadhaarNumber(digits)
  }
  return null
}

// PAN: AAAAA9999A. The 4th letter is normally the holder type: P person, C company, H HUF, F firm, A association,
// T trust, B body of individuals, L local authority, J artificial juridical person, G government.
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const PAN_HOLDER_TYPES = 'PCHFATBLJG'

// OCR confuses look-alike characters, so a 10-character token is repaired position by position:
// positions 1–5 must be letters, 6–9 digits, 10 a letter.
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z' }
const TO_DIGIT: Record<string, string> = { O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' }

function repairPan(token: string): string {
  return token
    .split('')
    .map((ch, i) => (i < 5 || i === 9 ? (TO_LETTER[ch] ?? ch) : (TO_DIGIT[ch] ?? ch)))
    .join('')
}

/**
 * The best structurally valid PAN in the text, uppercased, or null. A candidate whose 4th letter is a real
 * holder type is preferred; one with an unusual 4th letter (like the "ABCDE1234F" sample everyone uses) is still
 * returned if nothing better is found, since the shape alone is already a strong signal.
 */
export function extractPan(text: string): string | null {
  let fallback: string | null = null
  for (const match of text.toUpperCase().matchAll(/(?<![A-Z0-9])[A-Z0-9]{10}(?![A-Z0-9])/g)) {
    const candidate = repairPan(match[0])
    if (!PAN_RE.test(candidate)) continue
    if (PAN_HOLDER_TYPES.includes(candidate[3])) return candidate
    fallback ??= candidate
  }
  return fallback
}

// --- Indian vehicle Registration Certificate (RC) ---------------------------------

export interface VehicleRcFields {
  /** `KA01AB1234`, no separators. */
  registrationNumber: string | null
  /** 17-character chassis number / VIN (never contains I, O or Q). */
  chassisNumber: string | null
  /** Title-cased: Petrol, Diesel, CNG, Electric, Hybrid. */
  fuelType: string | null
  /** ISO yyyy-mm-dd: the "Regn. upto" / validity date. */
  validUpto: string | null
}

const RC_REG_RE = /\b([A-Z]{2})[\s-]?(\d{2})[\s-]?([A-Z]{1,3})[\s-]?(\d{4})\b/
const RC_VIN_RE = /\b[A-HJ-NPR-Z0-9]{17}\b/g
const RC_FUEL_RE = /\b(PETROL|DIESEL|CNG|ELECTRIC|EV|HYBRID)\b/i
const RC_DATE_RE = /\b(\d{2})[-/](\d{2})[-/](\d{4})\b/g
const RC_VALIDITY_RE = /valid|up\s*to|expiry/i

function rcIsoDate(day: string, month: string, year: string): string | null {
  const d = Number(day)
  const m = Number(month)
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${year}-${month}-${day}`
}

/** Best-effort RC field extraction from OCR text. Every field is null when not found. */
export function extractVehicleRc(text: string): VehicleRcFields {
  const upper = text.toUpperCase()

  const reg = upper.match(RC_REG_RE)
  const registrationNumber = reg ? `${reg[1]}${reg[2]}${reg[3]}${reg[4]}` : null

  // A real VIN mixes letters and digits; this skips long all-digit or all-letter runs.
  const chassisNumber = [...upper.matchAll(RC_VIN_RE)].map((m) => m[0]).find((v) => /\d/.test(v) && /[A-Z]/.test(v)) ?? null

  const fuel = text.match(RC_FUEL_RE)?.[1].toUpperCase()
  const fuelType = !fuel ? null : fuel === 'CNG' ? 'CNG' : fuel === 'EV' ? 'Electric' : fuel[0] + fuel.slice(1).toLowerCase()

  // Prefer a date on a "valid / upto" line; otherwise the latest date on the card (registration date comes first).
  let labelled: string | null = null
  const all: string[] = []
  for (const line of text.split(/\n+/)) {
    const keywordAt = line.search(RC_VALIDITY_RE)
    for (const m of line.matchAll(RC_DATE_RE)) {
      const iso = rcIsoDate(m[1], m[2], m[3])
      if (!iso) continue
      all.push(iso)
      // The date that follows the keyword, so "Regn 12/03/2019 Upto 11/03/2034" yields the latter.
      if (!labelled && keywordAt >= 0 && (m.index ?? 0) > keywordAt) labelled = iso
    }
  }
  const validUpto = labelled ?? (all.length > 0 ? [...all].sort().at(-1)! : null)

  return { registrationNumber, chassisNumber, fuelType, validUpto }
}
