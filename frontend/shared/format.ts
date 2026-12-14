import { locale } from './i18n'

/** YYYY-MM-DD in the browser's timezone (what the APIs expect for "date"). */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Parse YYYY-MM-DD (or an ISO timestamp) as a local calendar date. */
export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function fmtNum(n: number, digits = 0): string {
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n)
}

export function fmtDate(d: Date | string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  // Plain dates are calendar days; full timestamps are instants in local time.
  const date = typeof d === 'string' ? (d.length > 10 && !d.endsWith('T00:00:00Z') ? new Date(d) : parseDate(d)) : d
  return new Intl.DateTimeFormat(locale(), opts).format(date).replace(/\.$/, '')
}

export function fmtTime(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d
  return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(date)
}

export function fmtDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}` : `${m} min`
}
