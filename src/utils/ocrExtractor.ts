import { createLocalOcrWorker } from './ocrWorker'
import type { DocumentCategory } from '../db'

/**
 * On-device OCR: runs Tesseract.js (WASM) fully in the browser — the image
 * never leaves the device — then applies a handful of regexes to guess at
 * the fields a vault document form cares about.
 */

export interface OcrSuggestions {
  title?: string
  category?: DocumentCategory
  documentNumber?: string
  /** ISO yyyy-mm-dd, ready to drop into an <input type="date">. */
  issuedDate?: string
  expiryDate?: string
}

export interface OcrScanResult {
  rawText: string
  suggestions: OcrSuggestions
}

export type OcrProgressCallback = (progress: number, status: string) => void

/** Extracts text from an image locally via Tesseract.js, then parses it for suggested fields. */
export async function scanDocumentImage(
  image: File | Blob,
  onProgress?: OcrProgressCallback
): Promise<OcrScanResult> {
  // Local worker / core / model files only: the default Tesseract.js setup downloads all three from a CDN.
  const worker = await createLocalOcrWorker(onProgress)

  try {
    const { data } = await worker.recognize(image)
    const rawText = data.text ?? ''
    return { rawText, suggestions: extractSuggestions(rawText) }
  } finally {
    await worker.terminate()
  }
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}

const NUMERIC_DATE_RE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b|\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b/g
const MONTH_NAME_DATE_RE = /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-](\d{4})\b/g

const EXPIRY_KEYWORDS_RE = /valid\s*(till|until|thru|upto|up to)|expiry|expires|\bexp\b/i
const ISSUED_KEYWORDS_RE = /date of issue|issued on|issue date|\bissued\b/i
const BIRTH_KEYWORDS_RE = /date of birth|\bdob\b/i

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Returns an ISO date string if year/month/day form a plausible calendar date. */
function toIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${year}-${pad(month)}-${pad(day)}`
}

interface DateCandidate {
  iso: string
  kind: 'expiry' | 'issued' | 'unclassified'
}

function findDateCandidates(text: string): DateCandidate[] {
  const candidates: DateCandidate[] = []

  for (const rawLine of text.split(/\n+/)) {
    const line = rawLine.trim()
    if (!line || BIRTH_KEYWORDS_RE.test(line)) continue

    const kind: DateCandidate['kind'] = EXPIRY_KEYWORDS_RE.test(line)
      ? 'expiry'
      : ISSUED_KEYWORDS_RE.test(line)
        ? 'issued'
        : 'unclassified'

    NUMERIC_DATE_RE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = NUMERIC_DATE_RE.exec(line))) {
      const iso = match[1] !== undefined
        ? toIsoDate(Number(match[3]), Number(match[2]), Number(match[1])) // DD/MM/YYYY
        : toIsoDate(Number(match[4]), Number(match[5]), Number(match[6])) // YYYY-MM-DD
      if (iso) candidates.push({ iso, kind })
    }

    MONTH_NAME_DATE_RE.lastIndex = 0
    while ((match = MONTH_NAME_DATE_RE.exec(line))) {
      const month = MONTH_NAMES[match[2].slice(0, 3).toLowerCase()]
      if (!month) continue
      const iso = toIsoDate(Number(match[3]), month, Number(match[1]))
      if (iso) candidates.push({ iso, kind })
    }
  }

  return candidates
}

function extractDates(text: string): Pick<OcrSuggestions, 'issuedDate' | 'expiryDate'> {
  const candidates = findDateCandidates(text)

  let issuedDate = candidates.find((c) => c.kind === 'issued')?.iso
  let expiryDate = candidates.find((c) => c.kind === 'expiry')?.iso

  if (!issuedDate && !expiryDate) {
    const unclassified = [...candidates.filter((c) => c.kind === 'unclassified')].sort((a, b) =>
      a.iso.localeCompare(b.iso)
    )
    if (unclassified.length >= 2) {
      issuedDate = unclassified[0].iso
      expiryDate = unclassified[unclassified.length - 1].iso
    } else if (unclassified.length === 1) {
      // A lone, unlabeled date on an ID/policy is most often the expiry —
      // and that's the field this app cares most about surfacing.
      expiryDate = unclassified[0].iso
    }
  }

  return { issuedDate, expiryDate }
}

// Label group first, code group second — e.g. "Passport No: A1234567".
const LABELED_NUMBER_RE =
  /(passport\s*(?:no\.?|number)?|driving\s*licen[cs]e\s*(?:no\.?|number)?|\bdl\s*no\.?|licen[cs]e\s*no\.?|policy\s*(?:no\.?|number)?|registration\s*(?:no\.?|number)?|\brc\s*no\.?|account\s*(?:no\.?|number)?)\s*[:-]?\s*([A-Z0-9][A-Z0-9/-]{4,19})/i

function extractDocumentNumber(text: string): string | undefined {
  const labeled = text.match(LABELED_NUMBER_RE)
  if (labeled?.[2]) return labeled[2].toUpperCase()

  // Fallback: bare passport-style token (one letter + seven digits).
  const passportLike = text.match(/\b[A-PR-WYa-pr-wy][0-9]{7}\b/)
  if (passportLike) return passportLike[0].toUpperCase()

  return undefined
}

interface CategoryRule {
  test: RegExp
  category: DocumentCategory
  title: string
}

// Checked in order — more specific patterns first so e.g. "Term Life" wins over the generic "insurance" catch-all.
const CATEGORY_RULES: CategoryRule[] = [
  { test: /term\s*life|life\s*insurance/i, category: 'Insurance', title: 'Term Life Insurance Policy' },
  { test: /health\s*insurance|mediclaim/i, category: 'Insurance', title: 'Health Insurance Policy' },
  { test: /motor\s*insurance|vehicle\s*insurance|car\s*insurance|two[\s-]?wheeler\s*insurance/i, category: 'Insurance', title: 'Motor Insurance Policy' },
  { test: /\binsurance\b|\bpolicy\b/i, category: 'Insurance', title: 'Insurance Policy' },
  { test: /passport/i, category: 'Identity', title: 'Passport' },
  { test: /driving\s*licen[cs]e|driver'?s?\s*licen[cs]e/i, category: 'Identity', title: 'Driving License' },
  { test: /aadhaar|aadhar/i, category: 'Identity', title: 'Aadhaar Card' },
  { test: /permanent\s*account\s*number|\bpan\s*card\b/i, category: 'Identity', title: 'PAN Card' },
  { test: /registration\s*certificate|\brc\b/i, category: 'Vehicle', title: 'Vehicle Registration Certificate' },
  { test: /bank\s*statement|demat|account\s*number/i, category: 'Financial', title: 'Bank / Demat Account' },
  { test: /hospital|prescription|diagnos|medical\s*record/i, category: 'Medical', title: 'Medical Record' },
  { test: /degree|marksheet|transcript|university/i, category: 'Education', title: 'Education Certificate' },
  { test: /sale\s*deed|property\s*document|title\s*deed/i, category: 'Property', title: 'Property Document' },
]

function suggestCategoryAndTitle(text: string): Pick<OcrSuggestions, 'category' | 'title'> {
  for (const rule of CATEGORY_RULES) {
    if (rule.test.test(text)) return { category: rule.category, title: rule.title }
  }
  return {}
}

export function extractSuggestions(rawText: string): OcrSuggestions {
  const text = rawText.replace(/\r/g, '')
  return {
    ...suggestCategoryAndTitle(text),
    documentNumber: extractDocumentNumber(text),
    ...extractDates(text),
  }
}
