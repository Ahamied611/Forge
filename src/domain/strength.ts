import { weekStart } from './dates.ts'
import { MUSCLES, type Exposure, type LoadConvention, type Muscle, type SetLike } from './types.ts'

/** Epley is reasonable up to about a dozen reps; beyond that it overstates strength badly. */
export const MAX_REPS_FOR_ESTIMATE = 12

export const isWorkingSet = (s: SetLike) => s.set_type !== 'warmup' && s.completed_at !== null

/** Kilograms moved per rep, not counting body weight. */
export function externalLoad(s: Pick<SetLike, 'load_convention' | 'weight_kg'>): number {
  const w = s.weight_kg ?? 0
  switch (s.load_convention) {
    case 'dumbbell_per_hand': return w * 2
    case 'bodyweight': case 'bodyweight_assisted': return 0
    default: return w
  }
}

const setVolume = (s: SetLike) => externalLoad(s) * (s.reps ?? 0)

export function sessionVolume(sets: SetLike[], { includeWarmups = false } = {}): number {
  return sets.filter((s) => s.completed_at && (includeWarmups || s.set_type !== 'warmup')).reduce((v, s) => v + setVolume(s), 0)
}

export function averageWorkingWeight(sets: SetLike[]): number | null {
  const w = sets.filter((s) => isWorkingSet(s) && s.weight_kg !== null)
  return w.length ? w.reduce((a, s) => a + s.weight_kg!, 0) / w.length : null
}

/** Estimated one-rep max in the same convention as the set, or null when no honest estimate exists. */
export function estimateOneRepMax(s: Pick<SetLike, 'load_convention' | 'weight_kg' | 'reps'>, bodyweightKg: number | null = null): number | null {
  const { weight_kg: w, reps } = s
  if (!w || !reps || reps > MAX_REPS_FOR_ESTIMATE) return null
  const epley = (load: number) => (reps === 1 ? load : load * (1 + reps / 30))
  if (s.load_convention === 'bodyweight' || s.load_convention === 'bodyweight_assisted') return null
  if (s.load_convention === 'bodyweight_added') return bodyweightKg ? epley(bodyweightKg + w) - bodyweightKg : null
  return epley(w)
}

export function bestSet<T extends SetLike>(sets: T[], bodyweightKg: number | null = null): T | null {
  const key = (s: T) => [estimateOneRepMax(s, bodyweightKg) ?? 0, s.weight_kg ?? 0, s.reps ?? 0]
  return sets.filter((s) => isWorkingSet(s) && s.reps).reduce<T | null>((best, s) => {
    if (!best) return s
    const a = key(s), b = key(best), i = a.findIndex((v, n) => v !== b[n])
    return i >= 0 && a[i] > b[i] ? s : best
  }, null)
}

export function volumeBy(history: Exposure[], period: 'week' | 'month', opts?: { includeWarmups?: boolean }) {
  const out = new Map<string, number>()
  for (const e of history) {
    const key = period === 'week' ? weekStart(e.date) : e.date.slice(0, 7)
    out.set(key, (out.get(key) ?? 0) + sessionVolume(e.sets, opts))
  }
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, volume]) => ({ key, volume }))
}

/** Working sets count fully for the main muscle and half for supporting ones. Volume goes to the main muscle only. */
export function muscleTotals(history: Exposure[]): Record<Muscle, { sets: number; volume: number }> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, { sets: 0, volume: 0 }])) as Record<Muscle, { sets: number; volume: number }>
  for (const e of history) {
    const n = e.sets.filter(isWorkingSet).length
    out[e.muscle].sets += n
    out[e.muscle].volume += sessionVolume(e.sets)
    for (const m of e.secondary) out[m].sets += n / 2
  }
  return out
}

export type RecordKind = 'heaviest_weight' | 'reps_at_weight' | 'best_e1rm' | 'best_set_volume'
export interface PersonalRecord {
  kind: RecordKind
  exerciseId: string
  exerciseName: string
  convention: LoadConvention
  weightKg: number
  reps: number
  /** Kilograms for weight and estimated max, reps for rep records, kg x reps for set volume. */
  value: number
  date: string
  workoutId: string
}

function candidates(e: Exposure): PersonalRecord[] {
  return e.sets.filter((s) => isWorkingSet(s) && s.reps).flatMap((s) => {
    const base = { exerciseId: e.exerciseId, exerciseName: e.exerciseName, convention: s.load_convention, weightKg: s.weight_kg ?? 0, reps: s.reps!, date: e.date, workoutId: e.workoutId }
    const out: PersonalRecord[] = [{ ...base, kind: 'reps_at_weight', value: s.reps! }]
    // Less assistance is harder, so "heaviest" has no meaning there.
    if (s.weight_kg && s.load_convention !== 'bodyweight_assisted') out.push({ ...base, kind: 'heaviest_weight', value: s.weight_kg })
    const max = estimateOneRepMax(s, e.bodyweightKg)
    if (max) out.push({ ...base, kind: 'best_e1rm', value: max })
    if (setVolume(s)) out.push({ ...base, kind: 'best_set_volume', value: setVolume(s) })
    return out
  })
}

/** Records only compete within the same exercise, category and load convention (and weight, for rep records). */
const recordKey = (r: PersonalRecord) => [r.exerciseId, r.kind, r.convention, r.kind === 'reps_at_weight' ? r.weightKg : ''].join('|')

function replay(history: Exposure[]) {
  const best = new Map<string, PersonalRecord>()
  const events: PersonalRecord[] = []
  for (const e of [...history].sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1))) {
    const session = new Map<string, PersonalRecord>()
    for (const c of candidates(e)) if (c.value > (session.get(recordKey(c))?.value ?? 0)) session.set(recordKey(c), c)
    for (const [k, c] of session) {
      const old = best.get(k)
      if (old && c.value <= old.value + 1e-6) continue
      if (old) events.push(c) // a first result is a baseline, not a record
      best.set(k, c)
    }
  }
  return { best, events }
}

export const findRecordEvents = (history: Exposure[]) => replay(history).events
export const currentRecords = (history: Exposure[]) => [...replay(history).best.values()]
