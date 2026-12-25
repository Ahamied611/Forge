import { expect, it } from 'vitest'
import { stepEnergy } from './steps.ts'

const me = { heightCm: 180, weightKg: 80 }

it('works out walking energy from distance and body weight', () => {
  // 10,000 steps x 0.414 x 1.80 m = 7.452 km; x 80 kg x 0.5 kcal = 298 kcal
  expect(stepEnergy({ ...me, steps: 10_000, target: 'manual', activity: null })).toEqual({ burned: 298, extra: 298, covered: 0 })
})
it('does not count steps twice when the target already includes a usual day of walking', () => {
  expect(stepEnergy({ ...me, steps: 10_000, target: 'estimated', activity: 'sedentary' })).toEqual({ burned: 298, extra: 149, covered: 5000 })
  expect(stepEnergy({ ...me, steps: 10_000, target: 'estimated', activity: null })).toEqual({ burned: 298, extra: 149, covered: 5000 })
  expect(stepEnergy({ ...me, steps: 10_000, target: 'estimated', activity: 'moderate' })).toEqual({ burned: 298, extra: 0, covered: 10_000 })
})
it('never lowers the target on a quiet day', () => {
  expect(stepEnergy({ ...me, steps: 1200, target: 'estimated', activity: 'light' })!.extra).toBe(0)
})
it('gives no number without a height and a weight', () => {
  expect(stepEnergy({ steps: 9000, heightCm: null, weightKg: 80, target: 'manual', activity: null })).toBeNull()
  expect(stepEnergy({ steps: 9000, heightCm: 180, weightKg: null, target: 'manual', activity: null })).toBeNull()
})
