import { describe, expect, it } from 'vitest'
import { averageWorkingWeight, bestSet, currentRecords, estimateOneRepMax, externalLoad, findRecordEvents, isWorkingSet, muscleTotals, sessionVolume, volumeBy } from './strength.ts'
import { exposure, set } from './fixtures.ts'

describe('volume', () => {
  it('is weight x reps over completed working sets', () => {
    expect(sessionVolume([set(100, 10), set(100, 8), set(90, 8, { set_type: 'drop' })])).toBe(1000 + 800 + 720)
  })
  it('leaves warm-ups out unless asked for', () => {
    const sets = [set(40, 10, { set_type: 'warmup' }), set(100, 5)]
    expect(sessionVolume(sets)).toBe(500)
    expect(sessionVolume(sets, { includeWarmups: true })).toBe(900)
  })
  it('ignores sets that were not completed', () => {
    expect(sessionVolume([set(100, 10, { completed_at: null })])).toBe(0)
  })
  it('counts both dumbbells for a per-hand weight and one for a combined weight', () => {
    expect(sessionVolume([set(20, 10, { load_convention: 'dumbbell_per_hand' })])).toBe(400)
    expect(sessionVolume([set(40, 10, { load_convention: 'dumbbell_combined' })])).toBe(400)
  })
  it('counts only external load for bodyweight work, so assistance is never volume', () => {
    expect(externalLoad(set(null, 10, { load_convention: 'bodyweight' }))).toBe(0)
    expect(externalLoad(set(10, 5, { load_convention: 'bodyweight_added' }))).toBe(10)
    expect(externalLoad(set(30, 8, { load_convention: 'bodyweight_assisted' }))).toBe(0)
  })
  it('groups by week starting Monday and by month', () => {
    const h = [exposure('2026-01-04', [set(100, 1)]), exposure('2026-01-05', [set(100, 2)]), exposure('2026-01-11', [set(100, 3)]), exposure('2026-02-01', [set(100, 4)])]
    expect(volumeBy(h, 'week')).toEqual([{ key: '2025-12-29', volume: 100 }, { key: '2026-01-05', volume: 500 }, { key: '2026-01-26', volume: 400 }])
    expect(volumeBy(h, 'month')).toEqual([{ key: '2026-01', volume: 600 }, { key: '2026-02', volume: 400 }])
  })
  it('averages working weight across sets', () => {
    expect(averageWorkingWeight([set(100, 5), set(80, 5), set(20, 10, { set_type: 'warmup' })])).toBe(90)
    expect(averageWorkingWeight([])).toBeNull()
  })
})

describe('muscle totals', () => {
  it('credits a set in full to the main muscle and half to supporting ones', () => {
    const t = muscleTotals([exposure('2026-01-05', [set(100, 10), set(100, 10), set(50, 5, { set_type: 'warmup' })], { muscle: 'chest', secondary: ['triceps'] })])
    expect(t.chest).toEqual({ sets: 2, volume: 2000 })
    expect(t.triceps).toEqual({ sets: 1, volume: 0 })
    expect(t.back).toEqual({ sets: 0, volume: 0 })
  })
})

describe('estimated one-rep max', () => {
  it('uses Epley and returns the weight itself for a single', () => {
    expect(estimateOneRepMax(set(100, 5))).toBeCloseTo(116.667, 3)
    expect(estimateOneRepMax(set(140, 1))).toBe(140)
  })
  it('gives no estimate above 12 reps, at zero reps, or without a load', () => {
    expect(estimateOneRepMax(set(60, 12))).toBeCloseTo(84, 5)
    expect(estimateOneRepMax(set(60, 13))).toBeNull()
    expect(estimateOneRepMax(set(60, 0))).toBeNull()
    expect(estimateOneRepMax(set(0, 5))).toBeNull()
    expect(estimateOneRepMax(set(null, 5))).toBeNull()
  })
  it('gives no estimate for assisted or plain bodyweight sets', () => {
    expect(estimateOneRepMax(set(20, 5, { load_convention: 'bodyweight_assisted' }))).toBeNull()
    expect(estimateOneRepMax(set(null, 5, { load_convention: 'bodyweight' }))).toBeNull()
  })
  it('for added weight, estimates the added load and needs a known body weight', () => {
    const s = set(20, 5, { load_convention: 'bodyweight_added' })
    expect(estimateOneRepMax(s)).toBeNull()
    expect(estimateOneRepMax(s, 80)).toBeCloseTo(100 * (1 + 5 / 30) - 80, 5)
  })
})

describe('working sets', () => {
  it('are completed sets of any type but warm-up', () => {
    expect(isWorkingSet(set(1, 1))).toBe(true)
    expect(isWorkingSet(set(1, 1, { set_type: 'failure' }))).toBe(true)
    expect(isWorkingSet(set(1, 1, { set_type: 'warmup' }))).toBe(false)
    expect(isWorkingSet(set(1, 1, { completed_at: null }))).toBe(false)
  })
})

describe('personal records', () => {
  const kinds = (h: Parameters<typeof findRecordEvents>[0]) => findRecordEvents(h).map((e) => [e.date, e.kind])

  it('has none without history, and treats the first session as the baseline', () => {
    expect(findRecordEvents([])).toEqual([])
    expect(findRecordEvents([exposure('2026-01-05', [set(100, 5)])])).toEqual([])
    expect(currentRecords([])).toEqual([])
  })
  it('keeps heaviest weight and most reps at a weight apart', () => {
    const h = [exposure('2026-01-05', [set(100, 5), set(90, 8)]), exposure('2026-01-12', [set(90, 10)])]
    const e = kinds(h)
    expect(e).toContainEqual(['2026-01-12', 'reps_at_weight'])
    expect(e).not.toContainEqual(['2026-01-12', 'heaviest_weight'])
  })
  it('does not call a heavier set a rep record', () => {
    expect(kinds([exposure('2026-01-05', [set(100, 5)]), exposure('2026-01-12', [set(105, 3)])])).toEqual([['2026-01-12', 'heaviest_weight']])
  })
  it('detects a better estimated max and a better single-set volume', () => {
    const e = kinds([exposure('2026-01-05', [set(100, 5)]), exposure('2026-01-12', [set(100, 6)])])
    expect(e.sort()).toEqual([['2026-01-12', 'best_e1rm'], ['2026-01-12', 'best_set_volume'], ['2026-01-12', 'reps_at_weight']])
  })
  it('never awards a record to a warm-up, an equalled result or a 0-rep set', () => {
    const base = exposure('2026-01-05', [set(100, 5)])
    expect(kinds([base, exposure('2026-01-12', [set(200, 1, { set_type: 'warmup' }), set(100, 5), set(180, 0)])])).toEqual([])
  })
  it('never compares different load conventions', () => {
    const h = [exposure('2026-01-05', [set(30, 10, { load_convention: 'dumbbell_per_hand' })]), exposure('2026-01-12', [set(60, 10, { load_convention: 'dumbbell_combined' })])]
    expect(kinds(h)).toEqual([])
    expect(currentRecords(h).filter((r) => r.kind === 'heaviest_weight')).toHaveLength(2)
  })
  it('counts more assistance as easier, not as a heavier record', () => {
    const a = (kg: number, reps: number) => set(kg, reps, { load_convention: 'bodyweight_assisted' })
    expect(kinds([exposure('2026-01-05', [a(20, 8)]), exposure('2026-01-12', [a(30, 8)])])).toEqual([])
    expect(kinds([exposure('2026-01-05', [a(20, 8)]), exposure('2026-01-12', [a(20, 9)])])).toEqual([['2026-01-12', 'reps_at_weight']])
  })
  it('recalculates when history is edited, because nothing is stored', () => {
    const h = [exposure('2026-01-05', [set(100, 5)]), exposure('2026-01-12', [set(1000, 5)])]
    expect(currentRecords(h).find((r) => r.kind === 'heaviest_weight')!.weightKg).toBe(1000)
    h[1].sets[0].weight_kg = 100
    expect(currentRecords(h).find((r) => r.kind === 'heaviest_weight')!.weightKg).toBe(100)
  })
  it('sorts by time, so sessions entered late still count in order', () => {
    expect(kinds([exposure('2026-01-12', [set(100, 5)]), exposure('2026-01-05', [set(90, 5)])]).map((k) => k[0])).toEqual(['2026-01-12', '2026-01-12', '2026-01-12'])
  })
})

it('best set is the one with the highest estimated max, then weight, then reps', () => {
  expect(bestSet([set(100, 5), set(110, 3), set(60, 20)])).toMatchObject({ weight_kg: 110, reps: 3 })
  expect(bestSet([set(60, 20), set(50, 25)])).toMatchObject({ weight_kg: 60 })
  expect(bestSet([])).toBeNull()
})
