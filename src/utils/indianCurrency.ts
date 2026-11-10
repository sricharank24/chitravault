const CRORE = 10_000_000
const LAKH = 100_000

/** 1234567 → "12,34,567" (Indian digit grouping). */
export function groupIndian(amount: number): string {
  return Math.round(amount).toLocaleString('en-IN')
}

/** The amount in words as people say it: 10000000 → "₹1.00 Crore", 5000000 → "₹50.00 Lakhs", 45000 → "₹45,000". Null for nothing / invalid. */
export function formatIndianWords(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (amount >= CRORE) return `₹${(amount / CRORE).toFixed(2)} Crore`
  if (amount >= LAKH) return `₹${(amount / LAKH).toFixed(2)} Lakhs`
  return `₹${groupIndian(amount)}`
}

/** Short form for tight spaces: 10000000 → "₹1.00 Cr", 5000000 → "₹50.00 Lakh". */
export function formatIndianCompact(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (amount >= CRORE) return `₹${(amount / CRORE).toFixed(2)} Cr`
  if (amount >= LAKH) return `₹${(amount / LAKH).toFixed(2)} Lakh`
  return `₹${groupIndian(amount)}`
}
