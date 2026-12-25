import { displayWeight } from './units.ts'
import type { WeightUnit } from './types.ts'

const SETS = { lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] }, kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] } }

/** Plates for one side of a standard bar, heaviest first. Null when the weight is less than the bar. */
export function platesPerSide(totalKg: number, unit: WeightUnit): { plates: number[]; exact: boolean } | null {
  const { bar, plates } = SETS[unit]
  let left = (displayWeight(totalKg, unit) - bar) / 2
  if (left < 0) return null
  const out: number[] = []
  for (const p of plates) while (left >= p - 1e-6) { out.push(p); left -= p }
  return { plates: out, exact: left < 0.01 }
}
