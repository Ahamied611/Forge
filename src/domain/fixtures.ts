// Test-only builders. All values are synthetic.
import type { Exposure, SetLike } from './types.ts'

export const set = (weight_kg: number | null, reps: number | null, over: Partial<SetLike> = {}): SetLike => ({
  set_type: 'working', load_convention: 'barbell_total', weight_kg, reps, rpe: null, rir: null, completed_at: '2026-01-01T10:00:00Z', ...over,
})

export const exposure = (date: string, sets: SetLike[], over: Partial<Exposure> = {}): Exposure => ({
  workoutId: `w-${date}`, workoutExerciseId: `we-${date}`, exerciseId: 'bench', exerciseName: 'Bench Press', muscle: 'chest', secondary: ['triceps'],
  date, startedAt: `${date}T10:00:00Z`, bodyweightKg: null, restSeconds: null, discomfort: null, sets, ...over,
})
