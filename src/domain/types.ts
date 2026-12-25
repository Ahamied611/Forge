export const LOAD_CONVENTIONS = [
  'barbell_total', // total weight, bar included
  'dumbbell_per_hand',
  'dumbbell_combined', // one implement, or both dumbbells added together
  'machine_displayed', // number on the stack; only comparable with itself
  'bodyweight',
  'bodyweight_added',
  'bodyweight_assisted',
] as const
export type LoadConvention = (typeof LOAD_CONVENTIONS)[number]

export const SET_TYPES = ['working', 'warmup', 'drop', 'backoff', 'failure', 'custom'] as const
export type SetType = (typeof SET_TYPES)[number]

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'full_body'] as const
export type Muscle = (typeof MUSCLES)[number]

export const EQUIPMENT = ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'band', 'other'] as const
export type Equipment = (typeof EQUIPMENT)[number]

export type WeightUnit = 'lb' | 'kg'
export type LengthUnit = 'in' | 'cm'

/** The parts of a logged set that calculations need. */
export interface SetLike {
  set_type: SetType
  load_convention: LoadConvention
  weight_kg: number | null
  reps: number | null
  rpe?: number | null
  rir?: number | null
  completed_at: string | null
}

/** One exercise as performed in one completed workout. */
export interface Exposure {
  workoutId: string
  workoutExerciseId: string
  exerciseId: string
  exerciseName: string
  muscle: Muscle
  secondary: Muscle[]
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  startedAt: string
  bodyweightKg: number | null
  restSeconds: number | null
  /** 0 none, 1 mild, 2 moderate, 3 severe; null when not logged. */
  discomfort: number | null
  sets: SetLike[]
}
