/** Times are epoch milliseconds, durations are seconds. `left` is set only while paused. */
export interface RestTimer { endsAt: number; total: number; left: number | null }

export const start = (seconds: number, now: number): RestTimer => ({ endsAt: now + seconds * 1000, total: seconds, left: null })
export const remaining = (t: RestTimer, now: number) => t.left ?? Math.max(0, Math.ceil((t.endsAt - now) / 1000))
export const pause = (t: RestTimer, now: number): RestTimer => ({ ...t, left: remaining(t, now) })
export const resume = (t: RestTimer, now: number): RestTimer => ({ ...start(remaining(t, now), now), total: t.total })
export function adjust(t: RestTimer, by: number, now: number): RestTimer {
  const left = Math.max(0, remaining(t, now) + by)
  return { endsAt: now + left * 1000, total: Math.max(1, t.total + by), left: t.left === null ? null : left }
}
