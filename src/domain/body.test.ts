import { describe, expect, it } from 'vitest'
import { comparePeriods, consistency, goalProgress, rollingAverage } from './body.ts'

const e = (date: string, value: number) => ({ date, value })

describe('body trends', () => {
  it('averages the last seven days only when there are at least three entries', () => {
    const r = rollingAverage([e('2026-01-01', 80), e('2026-01-02', 81), e('2026-01-05', 82), e('2026-01-20', 79)])
    expect(r.map((x) => x.average)).toEqual([null, null, 81, null])
  })
  it('counts several weigh-ins on one day as one', () => {
    expect(rollingAverage([e('2026-01-01', 80), e('2026-01-01', 82), e('2026-01-01', 84)]).map((x) => [x.value, x.average])).toEqual([[82, null]])
  })
  it('compares this week with last week, or says it cannot', () => {
    const d = [e('2026-01-05', 80), e('2026-01-07', 81), e('2026-01-12', 79), e('2026-01-14', 80)]
    expect(comparePeriods(d, '2026-01-15', 7)).toEqual({ current: 79.5, previous: 80.5, change: -1 })
    expect(comparePeriods(d.slice(2), '2026-01-15', 7)).toEqual({ current: 79.5, previous: null, change: null })
  })
  it('measures goal progress in either direction and clamps it', () => {
    expect(goalProgress(90, 85, 80)).toBe(0.5)
    expect(goalProgress(70, 72, 80)).toBe(0.2)
    expect(goalProgress(90, 95, 80)).toBe(0)
    expect(goalProgress(90, 78, 80)).toBe(1)
    expect(goalProgress(80, 80, 80)).toBe(1)
  })
  it('counts distinct active days over a period', () => {
    expect(consistency(['2026-01-10', '2026-01-10', '2026-01-14', '2025-12-01'], '2026-01-15', 7)).toEqual({ days: 2, of: 7 })
  })
})
