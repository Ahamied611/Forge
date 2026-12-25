import { describe, expect, it } from 'vitest'
import { defaultIncrement, detectPlateau, evaluateOutcome, recommend, type ExercisePlan } from './progression.ts'
import { exposure, set } from './fixtures.ts'
import { lbToKg } from './units.ts'
import type { Exposure, SetLike } from './types.ts'

const lb = lbToKg
const plan: ExercisePlan = { repMin: 8, repMax: 12, targetSets: 3, incrementKg: lb(5), movement: 'push' }
const day = (n: number) => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10)
/** One session per entry, four days apart: reps at a weight in lb. */
const sessions = (list: [number, number[], Partial<SetLike>?, Partial<Exposure>?][], gap = 4) =>
  list.map(([w, reps, over, ex], i) => exposure(day(i * gap), reps.map((r) => set(lb(w), r, over)), ex))
const run = (h: Exposure[], over: Partial<ExercisePlan> = {}, extra = {}) =>
  recommend({ plan: { ...plan, ...over }, history: h, today: h.length ? h.at(-1)!.date : day(0), ...extra })
const easy = { rir: 2 }

describe('double progression', () => {
  it('keeps the weight and asks for the missing rep: 135 x 10, 10, 9 with a top target of 10', () => {
    const r = run(sessions([[135, [10, 9, 8], easy], [135, [10, 10, 9], easy]]), { repMin: 6, repMax: 10 })!
    expect(r.action).toBe('add_reps')
    expect(r.targetWeightKg).toBe(lb(135))
    expect(r.targetReps).toEqual([10, 10, 10])
    expect(r.explanation).toMatch(/set 3/i)
  })
  it('adds a small amount of weight once every set reaches the top with reps in reserve', () => {
    const r = run(sessions([[135, [11, 11, 10], easy], [135, [12, 12, 12], easy]]))!
    expect(r.action).toBe('increase')
    expect(r.targetWeightKg).toBeCloseTo(lb(140), 3)
    expect(r.targetReps).toEqual([8, 8, 8])
  })
  it('asks for the top twice when effort was not logged', () => {
    expect(run(sessions([[135, [11, 11, 10]], [135, [12, 12, 12]]]))!.action).toBe('maintain')
    expect(run(sessions([[135, [12, 12, 12]], [135, [12, 12, 12]]]))!.action).toBe('increase')
  })
  it('asks for the top twice when the last set was all-out', () => {
    expect(run(sessions([[135, [11, 11, 10], easy], [135, [12, 12, 12], { rpe: 10 }]]))!.action).toBe('maintain')
  })
  it('asks for the top twice when the jump is large for the lift, as on a lateral raise', () => {
    const h = sessions([[15, [11, 11, 10], easy], [15, [12, 12, 12], easy]])
    expect(run(h)!.action).toBe('maintain')
    expect(run(h)!.explanation).toMatch(/33%/)
  })
  it('does not add weight if too few sets were done', () => {
    expect(run(sessions([[135, [12, 12, 11], easy], [135, [12, 12], easy]]))!.action).not.toBe('increase')
  })
  it('does not add weight two sessions running: lower reps after a jump are expected', () => {
    const r = run(sessions([[135, [12, 12, 12], easy], [140, [9, 8, 8], easy]]))!
    expect(r.action).toBe('add_reps')
    expect(r.targetWeightKg).toBeCloseTo(lb(140), 3)
    expect(r.targetReps).toEqual([10, 9, 9])
  })
  it('ignores warm-up, drop and back-off sets when judging the target', () => {
    const h = sessions([[135, [11, 11, 11], easy], [135, [12, 12, 12], easy]])
    h[1].sets.unshift(set(lb(45), 15, { set_type: 'warmup' }))
    h[1].sets.push(set(lb(100), 6, { set_type: 'drop' }))
    expect(run(h)!).toMatchObject({ action: 'increase', currentWeightKg: lb(135) })
  })
  it('steps back when reps stay under the range for two sessions', () => {
    expect(run(sessions([[135, [12, 12, 12], easy], [155, [6, 5, 5], { rpe: 9 }]]))!.action).toBe('maintain')
    const r = run(sessions([[135, [12, 12, 12], easy], [155, [6, 5, 5], { rpe: 9 }], [155, [6, 6, 5], { rpe: 9 }]]))!
    expect(r.action).toBe('reconsider')
    expect(r.targetWeightKg!).toBeLessThan(lb(155))
    expect((r.targetWeightKg! / lb(5)) % 1).toBeCloseTo(0, 3) // loadable
  })
  it('makes assisted work harder by taking assistance away, never below zero', () => {
    const o: Partial<SetLike> = { load_convention: 'bodyweight_assisted', rir: 2 }
    expect(run(sessions([[60, [12, 12, 12], o], [60, [12, 12, 12], o]]))!.targetWeightKg).toBeCloseTo(lb(55), 3)
    expect(run(sessions([[3, [12, 12, 12], o], [3, [12, 12, 12], o]]))!.targetWeightKg).toBe(0)
  })
  it('moves plain bodyweight work on to a little added weight', () => {
    const bw = [12, 12, 12].map((r) => set(null, r, { load_convention: 'bodyweight', rir: 2 }))
    expect(run([exposure(day(0), bw), exposure(day(4), bw)])!).toMatchObject({ action: 'increase', loadConvention: 'bodyweight_added', targetWeightKg: lb(5) })
  })
})

describe('confidence', () => {
  it('returns nothing without history', () => { expect(run([])).toBeNull() })
  it('says there is not enough data after one session, and never adds weight on it', () => {
    const r = run(sessions([[135, [12, 12, 12], easy]]))!
    expect(r.confidence).toBe('insufficient')
    expect(r.action).not.toBe('increase')
  })
  it('grows with comparable sessions', () => {
    const c = (n: number) => run(sessions(Array.from({ length: n }, (_, i) => [135, [8 + Math.min(i, 3), 8, 8], easy] as [number, number[], Partial<SetLike>])))!.confidence
    expect([c(2), c(3), c(5)]).toEqual(['low', 'moderate', 'high'])
  })
  it('drops a level when effort was not logged, and says so', () => {
    const r = run(sessions([8, 9, 9, 10, 10].map((x) => [135, [x, 8, 8]])))!
    expect(r.confidence).toBe('moderate')
    expect(r.notes.join(' ')).toMatch(/RPE|RIR/)
  })
  it('drops after a long break and does not add weight', () => {
    const h = sessions([[135, [12, 12, 12], easy], [135, [12, 12, 12], easy], [135, [12, 12, 12], easy]])
    const r = recommend({ plan, history: h, today: day(8 + 40) })!
    expect(r.action).toBe('maintain')
    expect(r.confidence).toBe('low')
  })
})

describe('recovery and discomfort', () => {
  const ready = sessions([[135, [12, 12, 12], easy], [135, [12, 12, 12], easy]])
  it('never adds load when discomfort was reported', () => {
    for (const discomfort of [1, 2, 3]) {
      const h = structuredClone(ready); h[1].discomfort = discomfort
      const r = run(h)!
      expect(r.action).toBe(discomfort === 1 ? 'maintain' : 'reconsider')
      expect(r.targetWeightKg!).toBeLessThanOrEqual(lb(135))
    }
  })
  it('does not name an injury, and points to a professional for real discomfort', () => {
    const h = structuredClone(ready); h[1].discomfort = 3
    const r = run(h)!
    expect(r.explanation).toMatch(/professional/)
    expect(r.explanation).not.toMatch(/tendin|tear|strain|sprain|impinge/i)
  })
  it('holds the weight when today is a poor recovery day', () => {
    expect(run(ready, {}, { recovery: { fatigue: 5, sleep: 2, soreness: 3, recovery: null } })!.action).toBe('maintain')
    expect(run(ready, {}, { recovery: { fatigue: 2, sleep: 4, soreness: 2, recovery: 4 } })!.action).toBe('increase')
  })
})

describe('plateau detection', () => {
  const flat = (n: number, gap = 5) => sessions(Array.from({ length: n }, () => [185, [8, 8, 7], { rpe: 9 }] as [number, number[], Partial<SetLike>]), gap)
  it('does not call one bad workout a plateau', () => {
    const h = sessions([[185, [8, 8, 8], easy], [185, [9, 8, 8], easy], [185, [9, 9, 9], easy], [185, [10, 9, 9], easy], [185, [6, 5, 5], easy]])
    expect(detectPlateau(h).status).toBe('none')
    expect(run(h)!.action).toBe('maintain')
    expect(run(h)!.explanation).toMatch(/one/i)
  })
  it('needs several comparable sessions over a few weeks', () => {
    expect(detectPlateau(flat(3)).status).toBe('insufficient')
    expect(detectPlateau(flat(6, 2)).status).toBe('insufficient') // two weeks is too short
    expect(detectPlateau(flat(6)).status).toBe('possible')
  })
  it('is not a plateau while reps still climb at the same weight', () => {
    expect(detectPlateau(sessions([8, 9, 10, 11, 12, 13].map((r) => [185, [r, 8, 8], easy]), 5)).status).toBe('none')
  })
  it('only compares the same load convention', () => {
    const h = flat(6); h.slice(0, 4).forEach((e) => e.sets.forEach((s) => (s.load_convention = 'machine_displayed')))
    expect(detectPlateau(h).status).toBe('insufficient')
  })
  it('offers possible reasons, worded as possibilities', () => {
    const p = detectPlateau(flat(6))
    expect(p.reasons.length).toBeGreaterThan(0)
    expect(p.reasons.join(' ')).toMatch(/may|might|could/)
    expect(run(flat(6))!.action).toBe('reconsider')
  })
})

describe('increments', () => {
  it('differ by lift and equipment', () => {
    expect(defaultIncrement('barbell', 'squat', 'lb')).toBeCloseTo(lb(10), 4)
    expect(defaultIncrement('barbell', 'push', 'lb')).toBeCloseTo(lb(5), 4)
    expect(defaultIncrement('dumbbell', 'isolation', 'lb')).toBeCloseTo(lb(2.5), 4)
    expect(defaultIncrement('barbell', 'hinge', 'kg')).toBe(5)
    expect(defaultIncrement('barbell', 'push', 'kg')).toBe(2.5)
  })
})

describe('what happened next', () => {
  const rec = { targetWeightKg: lb(135), targetReps: [10, 10, 10], loadConvention: 'barbell_total' as const }
  const did = (w: number, reps: number[], o = {}) => evaluateOutcome(rec, exposure(day(9), reps.map((r) => set(lb(w), r, o))))
  it('grades the next session against the target', () => {
    expect(did(135, [10, 10, 10])).toBe('met')
    expect(did(140, [10, 10, 10])).toBe('met')
    expect(did(135, [10, 9, 9])).toBe('partly_met')
    expect(did(135, [7, 6, 6])).toBe('not_met')
    expect(did(115, [10, 10, 10])).toBe('not_met')
    expect(did(135, [10, 10, 10], { load_convention: 'machine_displayed' })).toBe('not_comparable')
  })
})
