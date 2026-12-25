const ASLEEP = new Set(['asleep', 'light', 'deep', 'rem'])

/** Minutes asleep. A watch and a phone can both record the same night, so overlapping stretches count once. */
export function sleepMinutes(samples: { startDate: string; endDate: string; sleepState?: string }[]): number | null {
  const spans = samples.filter((s) => ASLEEP.has(s.sleepState ?? '')).map((s) => [Date.parse(s.startDate), Date.parse(s.endDate)] as const).sort((a, b) => a[0] - b[0])
  if (!spans.length) return null
  let total = 0, until = 0
  for (const [from, to] of spans) { total += Math.max(0, to - Math.max(from, until)); until = Math.max(until, to) }
  return Math.round(total / 60_000)
}
