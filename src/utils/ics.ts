/** Track F5: a standard single-event .ics with an all-day date and a 7-day advance alarm. */
const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const compact = (iso: string) => iso.replaceAll('-', '')

export function buildIcs(title: string, dateIso: string, description = ''): string {
  const start = new Date(`${dateIso}T00:00:00Z`)
  const end = new Date(start.getTime() + 86_400_000).toISOString().slice(0, 10)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kosh//Renewal Reminder//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@kosh`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(dateIso)}`,
    `DTEND;VALUE=DATE:${compact(end)}`,
    `SUMMARY:${esc(title)}`,
    ...(description ? [`DESCRIPTION:${esc(description)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)} in 7 days`, 'TRIGGER:-P7D', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

export function downloadIcs(title: string, dateIso: string, description?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return
  const url = URL.createObjectURL(new Blob([buildIcs(title, dateIso, description)], { type: 'text/calendar' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${title.replace(/[^\w-]+/g, '-').slice(0, 40) || 'reminder'}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
