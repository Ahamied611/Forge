const DAY = 86_400_000
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`)
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

/** Calendar dates are YYYY-MM-DD strings in the user's own time zone, so days never shift when travelling. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (date: string, n: number) => iso(ms(date) + n * DAY)
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY)
/** Monday of the week the date falls in. */
export const weekStart = (date: string) => addDays(date, -((new Date(ms(date)).getUTCDay() + 6) % 7))
export const formatDate = (date: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  new Date(ms(date)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
