import type { PersonalRecord, RecordKind } from '../domain/strength.ts'
import type { WeightUnit } from '../domain/types.ts'
import { displayWeight, formatNumber, formatWeight } from '../domain/units.ts'

const TITLES: Record<RecordKind, string> = { heaviest_weight: 'Heaviest weight', reps_at_weight: 'Most reps at this weight', best_e1rm: 'Estimated one-rep max', best_set_volume: 'Best set volume' }
export const recordTitle = (r: PersonalRecord) => TITLES[r.kind]
export function recordText(r: PersonalRecord, unit: WeightUnit): string {
  const load = r.weightKg ? formatWeight(r.weightKg, unit) : 'Body weight'
  if (r.kind === 'best_e1rm') return `${formatNumber(displayWeight(r.value, unit), 0)} ${unit}`
  if (r.kind === 'best_set_volume') return `${formatNumber(displayWeight(r.value, unit), 0)} ${unit}`
  return `${load} x ${r.reps}`
}
