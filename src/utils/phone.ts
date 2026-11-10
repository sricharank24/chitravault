/** Phone numbers found in free text such as "1800 425 2255 or 1800 102 4477", as typed, in order. */
export function extractPhoneNumbers(text: string): string[] {
  return (text.match(/\+?\d[\d\s-]{5,}\d/g) ?? []).map((n) => n.trim()).filter((n) => n.replace(/\D/g, '').length >= 7)
}

/** A dialable `tel:` target: digits and a leading +, nothing else. */
export function toTelHref(number: string): string {
  return `tel:${number.replace(/[^\d+]/g, '')}`
}
