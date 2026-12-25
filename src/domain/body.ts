import { addDays } from './dates.ts'

export interface DatedValue { date: string; value: number }

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** One value per day, the mean when there are several. */
export function daily(entries: DatedValue[]): DatedValue[] {
  const by = new Map<string, number[]>()
  for (const e of entries) by.set(e.date, [...(by.get(e.date) ?? []), e.value])
  return [...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, value: mean(v) }))
}

const within = (days: DatedValue[], from: string, to: string) => days.filter((d) => d.date >= from && d.date <= to).map((d) => d.value)

/** Seven-day average, given only when at least three of those days have an entry. */
export function rollingAverage(entries: DatedValue[]): (DatedValue & { average: number | null })[] {
  const days = daily(entries)
  return days.map((d) => { const w = within(days, addDays(d.date, -6), d.date); return { ...d, average: w.length >= 3 ? mean(w) : null } })
}

export function comparePeriods(entries: DatedValue[], today: string, length: number) {
  const days = daily(entries)
  const avg = (from: number, to: number) => { const w = within(days, addDays(today, from), addDays(today, to)); return w.length ? mean(w) : null }
  const current = avg(1 - length, 0), previous = avg(1 - 2 * length, -length)
  return { current, previous, change: current === null || previous === null ? null : current - previous }
}

/** 0 to 1. Moving away from the target counts as 0. */
export function goalProgress(start: number, current: number, target: number): number {
  if (start === target) return 1
  return Math.min(1, Math.max(0, (current - start) / (target - start)))
}

export function consistency(dates: string[], today: string, length: number) {
  const from = addDays(today, 1 - length)
  return { days: new Set(dates.filter((d) => d >= from && d <= today)).size, of: length }
}
