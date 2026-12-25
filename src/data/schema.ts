import { z } from 'zod'
import { EQUIPMENT, LOAD_CONVENTIONS, MUSCLES, SET_TYPES } from '../domain/types.ts'

// The client's copy of the database rules. Every write is checked here before it is saved or queued.
const id = z.uuid()
const ts = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'is not a date')
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const opt = <T extends z.ZodType>(t: T) => t.nullable().default(null)
const n = (min: number, max: number) => z.number().min(min).max(max)
const int = (min: number, max: number) => z.number().int().min(min).max(max)
const text = opt(z.string().max(5000))
const name = z.string().trim().min(1).max(200)
const row = <S extends z.ZodRawShape>(shape: S) =>
  z.object({ id, created_at: ts, updated_at: ts, deleted_at: opt(ts), rev: z.number().default(0), ...shape })

const muscles = z.array(z.enum(MUSCLES)).default([])
const convention = z.enum(LOAD_CONVENTIONS)
const verification = z.enum(['verified', 'database', 'manual', 'estimated'])
/** Only official USDA values may be called verified. */
const honest = [(f: { source: string; verification: string }) => f.verification !== 'verified' || f.source === 'usda', 'Only USDA values can be marked verified'] as const
const source = z.enum(['usda', 'open_food_facts', 'manual', 'estimated', 'recipe'])
export const COLOR_SCHEMES = ['aqua', 'ember', 'cobalt', 'mono', 'lime'] as const
export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const
const meal = z.enum(MEALS)
const unit = z.enum(['g', 'ml', 'serving'])
const nutrition = { kcal: opt(n(0, 999999)), protein_g: opt(n(0, 99999)), carbs_g: opt(n(0, 99999)), fat_g: opt(n(0, 99999)), sat_fat_g: opt(n(0, 99999)), fiber_g: opt(n(0, 99999)) }
const foodNutrition = { kcal: opt(n(0, 9999)), protein_g: opt(n(0, 1000)), carbs_g: opt(n(0, 1000)), fat_g: opt(n(0, 1000)), sat_fat_g: opt(n(0, 1000)), fiber_g: opt(n(0, 1000)) }
const performance = z.object({ date, sets: z.array(z.object({ weight_kg: z.number().nullable(), reps: z.number().nullable(), rpe: z.number().nullable(), rir: z.number().nullable() })) })

/** Parents first: the server applies rows in this order. */
export const schemas = {
  profiles: row({
    display_name: text, birth_year: opt(int(1900, 2100)), sex: opt(z.enum(['male', 'female'])), height_cm: opt(n(50, 280)),
    activity_level: opt(z.enum(['sedentary', 'light', 'moderate', 'active'])), objective: opt(z.enum(['fat_loss', 'muscle_gain', 'maintenance', 'recomposition'])),
    nutrition_preferences: text, experience: opt(z.enum(['beginner', 'intermediate', 'advanced'])), training_days: opt(int(0, 7)), preferred_routine: text,
    available_equipment: z.array(z.string()).default([]), current_exercises: text, limitations: text, onboarded_at: opt(ts),
  }),
  preferences: row({
    weight_unit: z.enum(['lb', 'kg']).default('lb'), length_unit: z.enum(['in', 'cm']).default('in'), theme: z.enum(['dark', 'light']).default('dark'), color_scheme: z.enum(COLOR_SCHEMES).default('aqua'),
    include_warmups: z.boolean().default(false), rest_sound: z.boolean().default(true), rest_notifications: z.boolean().default(false), count_steps: z.boolean().default(true),
  }),
  nutrition_goals: row({ effective_from: date, source: z.enum(['estimated', 'manual']), kcal: n(0, 20000), protein_g: n(0, 2000), carbs_g: n(0, 3000), fat_g: n(0, 2000), fiber_g: opt(n(0, 500)), water_ml: int(0, 20000) }),
  goals: row({ kind: z.enum(['body_weight', 'body_fat', 'measurement', 'workouts_per_week']), label: text, start_value: opt(z.number()), target_value: n(0, 99999), target_date: opt(date), achieved_at: opt(ts) }),
  exercises: row({
    library_id: opt(id), name: name.max(120), muscle: z.enum(MUSCLES), secondary_muscles: muscles, equipment: z.enum(EQUIPMENT), movement: z.string().default('isolation'),
    load_convention: convention, tracking: z.enum(['reps', 'time']).default('reps'), aliases: z.array(z.string()).default([]), variation_of: opt(id), notes: text,
    is_favorite: z.boolean().default(false), archived_at: opt(ts), rep_min: opt(int(1, 100)), rep_max: opt(int(1, 100)), target_sets: opt(int(1, 20)),
    increment_kg: opt(z.number().positive().max(50)), rest_seconds: opt(int(0, 3600)),
  }).refine((e) => !e.rep_min || !e.rep_max || e.rep_min <= e.rep_max, 'The lower rep target must not be above the upper one'),
  programs: row({ name, description: text, is_active: z.boolean().default(false) }),
  workout_templates: row({ program_id: opt(id), name, position: z.number().int().default(0), weekday: opt(int(0, 6)), notes: text }),
  template_exercises: row({
    template_id: id, exercise_id: id, position: z.number().int(), target_sets: int(1, 20).default(3), rep_min: opt(int(1, 100)), rep_max: opt(int(1, 100)),
    target_weight_kg: opt(n(0, 1500)), rest_seconds: opt(int(0, 3600)), notes: text,
  }).refine((e) => !e.rep_min || !e.rep_max || e.rep_min <= e.rep_max, 'The lower rep target must not be above the upper one'),
  workouts: row({ name, template_id: opt(id), status: z.enum(['active', 'completed', 'discarded']), started_at: ts, ended_at: opt(ts), local_date: date, notes: text }),
  workout_exercises: row({
    workout_id: id, exercise_id: id, exercise_name: name, muscle: z.enum(MUSCLES), secondary_muscles: muscles, position: z.number().int(), rest_seconds: opt(int(0, 3600)), notes: text,
    target_sets: opt(int(1, 20)), rep_min: opt(int(1, 100)), rep_max: opt(int(1, 100)), bodyweight_kg: opt(n(20, 500)), difficulty: opt(int(1, 5)), discomfort: opt(int(0, 3)), discomfort_note: text,
  }),
  workout_sets: row({
    workout_exercise_id: id, position: z.number().int(), set_type: z.enum(SET_TYPES).default('working'), custom_label: text, load_convention: convention,
    weight_kg: opt(n(0, 1500)), reps: opt(int(0, 1000)), duration_seconds: opt(int(0, 86400)), rpe: opt(n(1, 10)), rir: opt(n(0, 20)), notes: text, completed_at: opt(ts),
  }).refine((s) => !s.completed_at || s.reps !== null || s.duration_seconds !== null, 'Enter reps or a time before completing the set'),
  foods: row({
    name: name.max(300), brand: text, barcode: opt(z.string().regex(/^\d{8,14}$/)), source, verification, basis: z.enum(['per_100g', 'per_100ml', 'per_serving']), ...foodNutrition,
    serving_name: text, serving_g: opt(z.number().positive().max(99999)), serving_ml: opt(z.number().positive().max(99999)), ingredients: opt(z.string()), source_url: text, fetched_at: opt(ts),
    database_values: opt(z.record(z.string(), z.number().nullable())), is_favorite: z.boolean().default(false),
  }).refine(...honest),
  recipes: row({ name, servings: z.number().positive().max(999), notes: text, is_favorite: z.boolean().default(false) }),
  recipe_ingredients: row({ recipe_id: id, food_id: id, position: z.number().int(), quantity: z.number().positive().max(100000), unit }),
  diary_entries: row({
    local_date: date, meal, food_id: opt(id), recipe_id: opt(id), name: name.max(300), brand: text, source, verification,
    quantity: z.number().positive().max(100000), unit, ...nutrition, logged_at: ts,
  }).refine(...honest),
  water_entries: row({ local_date: date, ml: int(1, 10000), logged_at: ts }),
  body_entries: row({ kind: z.enum(['weight', 'body_fat', 'waist', 'chest', 'arm', 'thigh', 'custom']), label: text, value: z.number().positive().lt(1000), local_date: date, measured_at: ts, note: text })
    .refine((b) => b.kind !== 'body_fat' || b.value < 80, 'Body fat must be a percentage below 80').refine((b) => b.kind !== 'custom' || b.label, 'Name the measurement'),
  progress_photos: row({ local_date: date, storage_path: z.string(), pose: text, note: text, uploaded_at: opt(ts) }),
  checkins: row({ local_date: date, sleep_quality: opt(int(1, 5)), soreness: opt(int(1, 5)), fatigue: opt(int(1, 5)), recovery: opt(int(1, 5)), notes: text }),
  recommendations: row({
    exercise_id: id, exercise_name: name, based_on_workout_id: opt(id), engine_version: z.number().int(), action: z.enum(['increase', 'add_reps', 'maintain', 'reconsider']),
    confidence: z.enum(['high', 'moderate', 'low', 'insufficient']), load_convention: convention, current_weight_kg: opt(n(0, 1500)), target_weight_kg: opt(n(0, 1500)),
    target_reps: z.array(int(0, 1000)).min(1), target_sets: int(1, 20), previous_performance: performance, explanation: z.string(), observations: z.array(z.string()).default([]),
    status: z.enum(['pending', 'accepted', 'rejected']).default('pending'), decided_at: opt(ts), outcome: opt(z.enum(['met', 'partly_met', 'not_met', 'not_comparable'])),
    outcome_performance: opt(performance), outcome_workout_id: opt(id), feedback: text,
  }),
  coach_messages: row({ conversation_id: id, role: z.enum(['user', 'assistant']), content: z.string().min(1).max(20000), answered_by: opt(z.enum(['ai', 'calculations'])), sent_at: ts }),
}

export type TableName = keyof typeof schemas
export const TABLES = Object.keys(schemas) as TableName[]
export type Row<T extends TableName> = z.output<(typeof schemas)[T]>
export type Draft<T extends TableName> = Partial<Omit<Row<T>, 'id'>> & { id?: string }
export type Meal = (typeof MEALS)[number]
