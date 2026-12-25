import type { Activity } from './nutrition.ts'

// Upper end of each step range in the published step index (Tudor-Locke and Bassett, 2004). An estimated
// target multiplies resting energy by an activity level, so a usual day of walking is already inside it.
const USUAL_STEPS: Record<Activity, number> = { sedentary: 5000, light: 7500, moderate: 10_000, active: 12_500 }

export interface StepEnergy { burned: number; extra: number; covered: number }

/**
 * Energy of walking above rest: stride of 0.414 x height, and 0.5 kcal per kg per km (ACSM walking equation, level ground).
 * `extra` is the part the calorie target does not include yet. An estimate, like every step-based number.
 */
export function stepEnergy(p: { steps: number; heightCm: number | null; weightKg: number | null; target: 'estimated' | 'manual'; activity: Activity | null }): StepEnergy | null {
  if (!p.heightCm || !p.weightKg) return null
  const perStep = (0.414 * p.heightCm) / 100_000 * p.weightKg * 0.5
  const covered = p.target === 'estimated' ? USUAL_STEPS[p.activity ?? 'sedentary'] : 0
  return { burned: Math.round(p.steps * perStep), extra: Math.round(Math.max(0, p.steps - covered) * perStep), covered }
}
