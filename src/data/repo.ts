import { v5 } from 'uuid'
import { addDays, localDate } from '../domain/dates.ts'
import { NUTRIENTS, recipePerServing, scaleFood, type FoodFacts, type FoodUnit } from '../domain/nutrition.ts'
import { defaultIncrement, ENGINE_VERSION, evaluateOutcome, recommend, type Recovery } from '../domain/progression.ts'
import type { Exposure } from '../domain/types.ts'
import { round } from '../domain/units.ts'
import type { ForgeDB } from './db.ts'
import { LIBRARY, LIBRARY_NS } from './library.ts'
import type { Draft, Meal, Row } from './schema.ts'
import { typed } from './typed.ts'
import { atomically, now, patch, remove, save, write, type DraftChange } from './write.ts'

export { now as stamp, patch, remove, save, write }

const live = <R extends { deleted_at: string | null }>(rows: R[]) => rows.filter((r) => !r.deleted_at)
const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position
const newest = (a: { started_at: string }, b: { started_at: string }) => (a.started_at < b.started_at ? 1 : -1)
/** Fixed ids let two devices create "the same" row offline and end up with one. */
const fixedId = (key: string) => v5(key, LIBRARY_NS)

// Profile -------------------------------------------------------------------------------------------
const PROFILE = fixedId('profile'), PREFS = fixedId('preferences')
export const profile = (db: ForgeDB) => db.profiles.get(PROFILE)
export const saveProfile = (db: ForgeDB, p: Draft<'profiles'>) => atomically(db, async () => save(db, 'profiles', { ...(await profile(db)), ...p, id: PROFILE }))
export type Preferences = Pick<Row<'preferences'>, 'weight_unit' | 'length_unit' | 'theme' | 'color_scheme' | 'include_warmups' | 'rest_sound' | 'rest_notifications' | 'count_steps'>
export const DEFAULT_PREFERENCES: Preferences = { weight_unit: 'lb', length_unit: 'in', theme: 'dark', color_scheme: 'aqua', include_warmups: false, rest_sound: true, rest_notifications: false, count_steps: true }
export const preferences = async (db: ForgeDB): Promise<Preferences> => ({ ...DEFAULT_PREFERENCES, ...(await db.preferences.get(PREFS)) })
export const savePreferences = (db: ForgeDB, p: Partial<Preferences>) => atomically(db, async () => save(db, 'preferences', { ...(await preferences(db)), ...p, id: PREFS }))

// Exercises -----------------------------------------------------------------------------------------
export type Exercise = Row<'exercises'>
const fromLibrary = (libId: string): Draft<'exercises'> | undefined => {
  const l = LIBRARY.find((e) => e.id === libId)
  if (!l) return undefined
  const { slug: _slug, ...rest } = l
  return { ...rest, library_id: l.id }
}

/** The user's own copy of an exercise, created from the library on first use. */
export async function ensureExercise(db: ForgeDB, id: string): Promise<Exercise> {
  const own = await db.exercises.get(id)
  if (own) return own
  const lib = fromLibrary(id)
  if (!lib) throw new Error('That exercise does not exist')
  return save(db, 'exercises', lib)
}

/** Library plus the user's own versions; archived ones are left out unless asked for. */
export async function listExercises(db: ForgeDB, { archived = false } = {}): Promise<Exercise[]> {
  const own = await db.exercises.toArray()
  const ids = new Set(own.map((e) => e.id))
  const blank = { created_at: '', updated_at: '', deleted_at: null, rev: 0, notes: null, is_favorite: false, archived_at: null, target_sets: null, increment_kg: null }
  const rest = LIBRARY.filter((l) => !ids.has(l.id)).map((l) => ({ ...blank, ...fromLibrary(l.id) }) as Exercise)
  return [...live(own).filter((e) => archived || !e.archived_at), ...rest].sort((a, b) => a.name.localeCompare(b.name))
}
export const createExercise = (db: ForgeDB, e: Draft<'exercises'>) => save(db, 'exercises', e)
export const updateExercise = (db: ForgeDB, id: string, p: Draft<'exercises'>) => atomically(db, async () => { await ensureExercise(db, id); return patch(db, 'exercises', id, p) })

// Workouts ------------------------------------------------------------------------------------------
export const activeWorkout = async (db: ForgeDB) => live(await db.workouts.where('status').equals('active').toArray()).sort(newest)[0] as Row<'workouts'> | undefined
export const exercisesOf = async (db: ForgeDB, workoutId: string) => live(await db.workout_exercises.where('workout_id').equals(workoutId).toArray()).sort(byPosition)
export const setsOf = async (db: ForgeDB, workoutExerciseId: string) => live(await db.workout_sets.where('workout_exercise_id').equals(workoutExerciseId).toArray()).sort(byPosition)
export const completedWorkouts = async (db: ForgeDB) => live(await db.workouts.where('status').equals('completed').toArray()).sort(newest)

export async function templateExercises(db: ForgeDB, templateId: string) {
  return live(await db.template_exercises.where('template_id').equals(templateId).toArray()).sort(byPosition)
}

/** Starts a workout, or returns the one already in progress. */
export function startWorkout(db: ForgeDB, o: { name?: string; templateId?: string; repeatId?: string; at?: string }) {
  return atomically(db, async () => {
    const current = await activeWorkout(db)
    if (current) return current
    const at = o.at ?? now()
    const template = o.templateId ? await db.workout_templates.get(o.templateId) : undefined
    const earlier = o.repeatId ? await db.workouts.get(o.repeatId) : undefined
    const w = await save(db, 'workouts', { name: o.name ?? template?.name ?? earlier?.name ?? 'Workout', template_id: template?.id ?? earlier?.template_id ?? null, status: 'active', started_at: at, local_date: localDate(new Date(at)) })
    if (template) for (const t of await templateExercises(db, template.id)) await addExercise(db, w.id, t.exercise_id, { targets: t })
    else if (earlier) for (const e of await exercisesOf(db, earlier.id)) await addExercise(db, w.id, e.exercise_id, { targets: e, like: await setsOf(db, e.id) })
    return w
  })
}

type Targets = Partial<Pick<Row<'template_exercises'>, 'target_sets' | 'rep_min' | 'rep_max' | 'rest_seconds' | 'target_weight_kg' | 'notes'>> | Partial<Row<'workout_exercises'>>
export function addExercise(db: ForgeDB, workoutId: string, exerciseId: string, { targets, like }: { targets?: Targets; like?: Row<'workout_sets'>[] } = {}) {
  return atomically(db, async () => {
    const e = await ensureExercise(db, exerciseId)
    const onIt = await exercisesOf(db, workoutId)
    const weight = e.equipment === 'bodyweight' ? (await latestBody(db, 'weight'))?.value ?? null : null
    const we = await save(db, 'workout_exercises', {
      workout_id: workoutId, exercise_id: e.id, exercise_name: e.name, muscle: e.muscle, secondary_muscles: e.secondary_muscles, position: (onIt.at(-1)?.position ?? -1) + 1,
      rest_seconds: targets?.rest_seconds ?? e.rest_seconds, target_sets: targets?.target_sets ?? e.target_sets, rep_min: targets?.rep_min ?? e.rep_min, rep_max: targets?.rep_max ?? e.rep_max,
      notes: targets && 'template_id' in targets ? targets.notes ?? null : null, bodyweight_kg: weight,
    })
    // Weights are suggested from last time (or an accepted recommendation). Reps stay empty: nothing is claimed as done.
    const pattern = like ?? (await previousPerformance(db, e.id, workoutId))?.sets ?? []
    const accepted = (await recommendationsFor(db, e.id)).find((r) => r.status === 'accepted' && !r.outcome)
    const fixedWeight = targets && 'target_weight_kg' in targets ? targets.target_weight_kg ?? null : null
    const working = pattern.filter((s) => s.set_type !== 'warmup')
    const count = targets?.target_sets ?? (working.length || e.target_sets || 3)
    const warmups = pattern.filter((s) => s.set_type === 'warmup')
    const plan = [...warmups, ...Array.from({ length: count }, (_, i) => working[i] ?? working.at(-1))]
    await write(db, plan.map((p, position): DraftChange => {
      const warm = p?.set_type === 'warmup'
      return { table: 'workout_sets', row: {
        workout_exercise_id: we.id, position, set_type: p?.set_type ?? 'working', custom_label: p?.custom_label ?? null,
        load_convention: !warm && accepted ? accepted.load_convention : p?.load_convention ?? e.load_convention,
        weight_kg: (warm ? null : fixedWeight ?? accepted?.target_weight_kg) ?? p?.weight_kg ?? null,
      } }
    }))
    return we
  })
}

export function addSet(db: ForgeDB, workoutExerciseId: string, s: Draft<'workout_sets'> = {}) {
  return atomically(db, async () => {
    const last = (await setsOf(db, workoutExerciseId)).at(-1)
    const we = (await db.workout_exercises.get(workoutExerciseId))!
    return save(db, 'workout_sets', { set_type: last?.set_type ?? 'working', load_convention: last?.load_convention ?? (await ensureExercise(db, we.exercise_id)).load_convention, weight_kg: last?.weight_kg ?? null, ...s, workout_exercise_id: workoutExerciseId, position: (last?.position ?? -1) + 1 })
  })
}
export function duplicateSet(db: ForgeDB, setId: string) {
  return atomically(db, async () => {
    const { id: _id, created_at: _c, rev: _r, completed_at: _d, ...s } = (await db.workout_sets.get(setId))!
    return addSet(db, s.workout_exercise_id, s)
  })
}
export const updateSet = (db: ForgeDB, id: string, p: Draft<'workout_sets'>) => typed(db, id, p)
export const deleteSet = (db: ForgeDB, id: string) => remove(db, 'workout_sets', id)

export function moveExercise(db: ForgeDB, id: string, by: -1 | 1) {
  return atomically(db, async () => {
    const list = await exercisesOf(db, (await db.workout_exercises.get(id))!.workout_id)
    const i = list.findIndex((e) => e.id === id), other = list[i + by]
    if (!other) return
    await write(db, [{ table: 'workout_exercises', row: { ...list[i], position: other.position } }, { table: 'workout_exercises', row: { ...other, position: list[i].position } }])
  })
}

export function finishWorkout(db: ForgeDB, id: string, at = now()) {
  return atomically(db, async () => {
    const w = (await db.workouts.get(id))!
    if (w.status === 'completed') return w
    const drop: DraftChange[] = []
    let done = 0
    for (const e of await exercisesOf(db, id)) {
      const sets = await setsOf(db, e.id)
      const open = sets.filter((s) => !s.completed_at)
      done += sets.length - open.length
      drop.push(...open.map((s): DraftChange => ({ table: 'workout_sets', row: { ...s, deleted_at: now() } })))
      if (open.length === sets.length) drop.push({ table: 'workout_exercises', row: { ...e, deleted_at: now() } })
    }
    if (!done) throw new Error('This workout has no completed sets yet')
    const [saved] = await write(db, [{ table: 'workouts', row: { ...w, status: 'completed', ended_at: at } }, ...drop])
    await recordOutcomes(db, id)
    return saved as Row<'workouts'>
  })
}
export const discardWorkout = (db: ForgeDB, id: string) => patch(db, 'workouts', id, { status: 'discarded', ended_at: now(), deleted_at: now() })

/** Completed sessions, oldest first: the input to every analytic. */
export async function exposures(db: ForgeDB, exerciseId?: string): Promise<Exposure[]> {
  const [workouts, entries, sets] = await Promise.all([
    completedWorkouts(db),
    exerciseId ? db.workout_exercises.where('exercise_id').equals(exerciseId).toArray() : db.workout_exercises.toArray(),
    exerciseId ? null : db.workout_sets.toArray(),
  ])
  const all = sets ?? await db.workout_sets.where('workout_exercise_id').anyOf(entries.map((e) => e.id)).toArray()
  const grouped = new Map<string, Row<'workout_sets'>[]>()
  for (const s of live(all)) if (s.completed_at) grouped.set(s.workout_exercise_id, [...(grouped.get(s.workout_exercise_id) ?? []), s])
  const byId = new Map(workouts.map((w) => [w.id, w]))
  return live(entries).flatMap((e) => {
    const w = byId.get(e.workout_id), s = grouped.get(e.id)
    if (!w || !s) return []
    return [{ position: e.position, workoutId: w.id, workoutExerciseId: e.id, exerciseId: e.exercise_id, exerciseName: e.exercise_name, muscle: e.muscle, secondary: e.secondary_muscles, date: w.local_date, startedAt: w.started_at,
      bodyweightKg: e.bodyweight_kg, restSeconds: e.rest_seconds, discomfort: e.discomfort, sets: s.sort(byPosition) }]
  }).sort((a, b) => (a.startedAt === b.startedAt ? a.position - b.position : a.startedAt < b.startedAt ? -1 : 1)).map(({ position: _p, ...e }) => e)
}

export async function previousPerformance(db: ForgeDB, exerciseId: string, excludeWorkoutId?: string) {
  const e = (await exposures(db, exerciseId)).filter((x) => x.workoutId !== excludeWorkoutId).at(-1)
  return e ? { date: e.date, sets: e.sets as Row<'workout_sets'>[] } : null
}

// Templates -----------------------------------------------------------------------------------------
export function saveAsTemplate(db: ForgeDB, workoutId: string, name: string) {
  return atomically(db, async () => {
    const t = await save(db, 'workout_templates', { name, position: await db.workout_templates.count() })
    for (const e of await exercisesOf(db, workoutId)) {
      const working = (await setsOf(db, e.id)).filter((s) => s.set_type !== 'warmup')
      await save(db, 'template_exercises', { template_id: t.id, exercise_id: e.exercise_id, position: e.position, target_sets: Math.max(1, working.length), rep_min: e.rep_min, rep_max: e.rep_max, rest_seconds: e.rest_seconds })
    }
    return t
  })
}

export type RoutineItem = Pick<Row<'template_exercises'>, 'exercise_id' | 'target_sets' | 'rep_min' | 'rep_max' | 'rest_seconds' | 'target_weight_kg' | 'notes'>
/** Saves the routine and its whole exercise list together. Past workouts keep their own copies, so nothing in history changes. */
export function saveRoutine(db: ForgeDB, t: Draft<'workout_templates'>, program: string, items: RoutineItem[]) {
  return atomically(db, async () => {
    if (!items.length) throw new Error('Add at least one exercise')
    const title = program.trim()
    const known = live(await db.programs.toArray()).find((p) => p.name.toLowerCase() === title.toLowerCase())
    const program_id = title ? (known ?? await save(db, 'programs', { name: title })).id : null
    const saved = await save(db, 'workout_templates', { position: await db.workout_templates.count(), ...t, program_id })
    for (const i of items) await ensureExercise(db, i.exercise_id)
    await write(db, [
      ...(await templateExercises(db, saved.id)).map((e): DraftChange => ({ table: 'template_exercises', row: { ...e, deleted_at: now() } })),
      ...items.map((i, position): DraftChange => ({ table: 'template_exercises', row: { ...i, template_id: saved.id, position } })),
    ])
    return saved
  })
}

// Recommendations -----------------------------------------------------------------------------------
export const recommendationsFor = async (db: ForgeDB, exerciseId: string) =>
  live(await db.recommendations.where('exercise_id').equals(exerciseId).toArray()).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))

export async function latestRecovery(db: ForgeDB, today: string): Promise<Recovery | null> {
  const c = live(await db.checkins.where('local_date').between(addDays(today, -1), today, true, true).toArray()).sort((a, b) => (a.local_date < b.local_date ? 1 : -1))[0]
  return c ? { sleep: c.sleep_quality, soreness: c.soreness, fatigue: c.fatigue, recovery: c.recovery } : null
}

/** Works out the current recommendation from saved sets. One card per latest session; a decided card is never rewritten. */
export async function refreshRecommendation(db: ForgeDB, exerciseId: string, today = localDate()): Promise<Row<'recommendations'> | null> {
  return atomically(db, async () => {
    const e = await db.exercises.get(exerciseId)
    if (!e || e.tracking === 'time') return null
    const history = await exposures(db, exerciseId)
    const latest = history.at(-1)
    if (!latest) return null
    const [{ weight_unit: unit }, person, existing] = await Promise.all([preferences(db), profile(db), recommendationsFor(db, exerciseId)])
    const old = existing.find((r) => r.based_on_workout_id === latest.workoutId)
    if (old && old.status !== 'pending') return old
    const repMin = e.rep_min ?? 8
    const r = recommend({
      history, today, unit, recovery: await latestRecovery(db, today),
      plan: { repMin, repMax: Math.max(repMin, e.rep_max ?? 12), targetSets: e.target_sets ?? 3, incrementKg: e.increment_kg ?? defaultIncrement(e.equipment, e.movement, unit), movement: e.movement, experience: person?.experience },
    })
    if (!r) return null
    const next: Draft<'recommendations'> = {
      ...old, exercise_id: e.id, exercise_name: e.name, based_on_workout_id: latest.workoutId, engine_version: ENGINE_VERSION, action: r.action, confidence: r.confidence, load_convention: r.loadConvention,
      current_weight_kg: r.currentWeightKg, target_weight_kg: r.targetWeightKg, target_reps: r.targetReps, target_sets: r.targetReps.length, previous_performance: r.previous, explanation: r.explanation, observations: r.notes, status: 'pending',
    }
    if (old && JSON.stringify([old.explanation, old.target_weight_kg, old.target_reps, old.confidence, old.previous_performance, old.observations]) === JSON.stringify([next.explanation, next.target_weight_kg, next.target_reps, next.confidence, next.previous_performance, next.observations])) return old
    return save(db, 'recommendations', next)
  })
}
export const decideRecommendation = (db: ForgeDB, id: string, status: 'accepted' | 'rejected', feedback: string | null = null) => patch(db, 'recommendations', id, { status, decided_at: now(), feedback })

async function recordOutcomes(db: ForgeDB, workoutId: string) {
  for (const we of await exercisesOf(db, workoutId)) {
    const open = (await recommendationsFor(db, we.exercise_id)).filter((r) => !r.outcome && r.based_on_workout_id !== workoutId)
    const did = open.length ? (await exposures(db, we.exercise_id)).find((e) => e.workoutId === workoutId) : undefined
    if (!did) continue
    const performance = { date: did.date, sets: did.sets.filter((s) => s.set_type !== 'warmup').map((s) => ({ weight_kg: s.weight_kg, reps: s.reps, rpe: s.rpe ?? null, rir: s.rir ?? null })) }
    await write(db, open.map((r): DraftChange => ({ table: 'recommendations', row: { ...r, outcome: evaluateOutcome({ targetWeightKg: r.target_weight_kg, targetReps: r.target_reps, loadConvention: r.load_convention }, did), outcome_performance: performance, outcome_workout_id: workoutId } })))
  }
}

// Nutrition -----------------------------------------------------------------------------------------
export type Food = Row<'foods'>
export function saveFood(db: ForgeDB, food: Draft<'foods'>): Promise<Food> {
  return atomically(db, async () => {
    const id = food.id ?? (food.barcode ? fixedId(`barcode:${food.barcode}`) : crypto.randomUUID())
    const old = await db.foods.get(id)
    if (old && !old.deleted_at && old.database_values && food.source === 'open_food_facts' && !food.id) return old // keep the user's correction
    return save(db, 'foods', { ...old, deleted_at: null, ...food, id, is_favorite: food.is_favorite ?? old?.is_favorite ?? false })
  })
}
/** Keeps a USDA food for logging. Choosing it again finds the same one, with any correction the user made. */
export const saveReferenceFood = (db: ForgeDB, { fdc_id, ...food }: Draft<'foods'> & { fdc_id: number }) => atomically(db, async () => {
  const id = fixedId(`usda:${fdc_id}`), old = await db.foods.get(id)
  return old && !old.deleted_at ? old : save(db, 'foods', { ...old, ...food, id, deleted_at: null })
})
export function correctFood(db: ForgeDB, id: string, p: Draft<'foods'>) {
  return atomically(db, async () => {
    const f = (await db.foods.get(id))!
    const original = f.source === 'open_food_facts' || f.source === 'usda' ? f.database_values ?? Object.fromEntries(NUTRIENTS.map((n) => [n, f[n]])) : null
    return patch(db, 'foods', id, { ...p, verification: 'manual', database_values: original })
  })
}
export const foodByBarcode = async (db: ForgeDB, barcode: string) => live(await db.foods.where('barcode').equals(barcode).toArray())[0] as Food | undefined
export const listFoods = async (db: ForgeDB) => live(await db.foods.toArray()).sort((a, b) => a.name.localeCompare(b.name))

export type DiaryEntry = Row<'diary_entries'>
export const diary = async (db: ForgeDB, date: string) => live(await db.diary_entries.where('local_date').equals(date).toArray()).sort((a, b) => (a.logged_at < b.logged_at ? -1 : 1))

const logOnce = (db: ForgeDB, entry: Draft<'diary_entries'>) => atomically(db, async () => (entry.id && (await db.diary_entries.get(entry.id))) || save(db, 'diary_entries', { ...entry, logged_at: now() }))

/** Pass an id created when the form opened and a repeated tap or retry logs the food once. */
export async function logFood(db: ForgeDB, i: { id?: string; foodId: string; quantity: number; unit: FoodUnit; meal: Meal; date: string }): Promise<DiaryEntry> {
  const f = await db.foods.get(i.foodId)
  if (!f) throw new Error('That food was not found')
  const values = scaleFood(f as FoodFacts, i.quantity, i.unit)
  if (!values) throw new Error(i.quantity > 0 ? `${f.name} has no valid conversion to ${i.unit}` : 'Enter an amount above zero')
  return logOnce(db, { id: i.id, local_date: i.date, meal: i.meal, food_id: f.id, name: f.name, brand: f.brand, source: f.source, verification: f.verification, quantity: i.quantity, unit: i.unit, ...values })
}

export function updateDiaryQuantity(db: ForgeDB, id: string, quantity: number, meal?: Meal) {
  return atomically(db, async () => {
    if (!(quantity > 0)) throw new Error('Enter an amount above zero')
    const e = (await db.diary_entries.get(id))!
    const k = quantity / e.quantity
    return save(db, 'diary_entries', { ...e, quantity, meal: meal ?? e.meal, ...Object.fromEntries(NUTRIENTS.map((n) => [n, e[n] === null ? null : round(e[n]! * k, n === 'kcal' ? 2 : 3)])) })
  })
}

export function copyMeal(db: ForgeDB, from: string, meal: Meal, to: string, toMeal = meal) {
  return atomically(db, async () => {
    for (const { id: _i, created_at: _c, rev: _r, ...e } of (await diary(db, from)).filter((x) => x.meal === meal)) await save(db, 'diary_entries', { ...e, local_date: to, meal: toMeal, logged_at: now() })
  })
}

export async function recentFoods(db: ForgeDB, limit = 20): Promise<Food[]> {
  const entries = live(await db.diary_entries.orderBy('logged_at').reverse().limit(300).toArray())
  const order = [...new Set(entries.flatMap((e) => e.food_id ?? []))]
  return live((await db.foods.bulkGet(order)).filter((f) => !!f)).slice(0, limit)
}

export function saveRecipe(db: ForgeDB, r: Draft<'recipes'>, items: { food_id: string; quantity: number; unit: FoodUnit }[]) {
  return atomically(db, async () => {
    const recipe = await save(db, 'recipes', r)
    const old = r.id ? live(await db.recipe_ingredients.where('recipe_id').equals(r.id).toArray()) : []
    await write(db, [
      ...old.map((i): DraftChange => ({ table: 'recipe_ingredients', row: { ...i, deleted_at: now() } })),
      ...items.map((i, position): DraftChange => ({ table: 'recipe_ingredients', row: { ...i, recipe_id: recipe.id, position } })),
    ])
    return recipe
  })
}
export async function recipeNutrition(db: ForgeDB, recipe: Row<'recipes'>) {
  const items = live(await db.recipe_ingredients.where('recipe_id').equals(recipe.id).toArray()).sort(byPosition)
  const foods = await db.foods.bulkGet(items.map((i) => i.food_id))
  return recipePerServing(items.map((i, n) => ({ food: foods[n] as FoodFacts, quantity: i.quantity, unit: i.unit })), recipe.servings)
}
export async function logRecipe(db: ForgeDB, i: { id?: string; recipeId: string; servings: number; meal: Meal; date: string }): Promise<DiaryEntry> {
  const r = await db.recipes.get(i.recipeId)
  const per = r && await recipeNutrition(db, r)
  if (!r || !per) throw new Error('That recipe has no usable ingredients')
  const values = scaleFood({ ...per, basis: 'per_serving', serving_g: null, serving_ml: null }, i.servings, 'serving')
  if (!values) throw new Error('Enter an amount above zero')
  return logOnce(db, { id: i.id, local_date: i.date, meal: i.meal, recipe_id: r.id, name: r.name, source: 'recipe', verification: 'manual', quantity: i.servings, unit: 'serving', ...values })
}

export const goalsOn = async (db: ForgeDB, date: string) => live(await db.nutrition_goals.where('effective_from').belowOrEqual(date).toArray()).sort((a, b) => (a.effective_from + a.updated_at < b.effective_from + b.updated_at ? 1 : -1))[0] as Row<'nutrition_goals'> | undefined
/** Goals are dated, so changing them today does not re-judge past days. */
export const saveNutritionGoals = (db: ForgeDB, g: Omit<Draft<'nutrition_goals'>, 'id'>) => save(db, 'nutrition_goals', { ...g, id: fixedId(`nutrition-goal:${g.effective_from}`), deleted_at: null })

export const addWater = (db: ForgeDB, ml: number, date: string) => save(db, 'water_entries', { ml: Math.round(ml), local_date: date, logged_at: now() })
export const waterOn = async (db: ForgeDB, date: string) => live(await db.water_entries.where('local_date').equals(date).toArray())

// Body ----------------------------------------------------------------------------------------------
export type BodyKind = Row<'body_entries'>['kind']
export const logBody = (db: ForgeDB, b: { kind: BodyKind; value: number; date: string; label?: string; note?: string }) =>
  save(db, 'body_entries', { kind: b.kind, value: round(b.value, 3), local_date: b.date, label: b.label ?? null, note: b.note ?? null, measured_at: now() })
/** Adds weigh-ins from Apple Health. Each has a fixed id, so it arrives once and stays deleted if the user deletes it. */
export const addHealthWeights = (db: ForgeDB, weights: { key: string; kg: number; at: string }[]) => atomically(db, async () => {
  const rows = weights.map((w): Draft<'body_entries'> & { id: string } => ({ id: fixedId(`health:${w.key}`), kind: 'weight', value: round(w.kg, 3), local_date: localDate(new Date(w.at)), measured_at: w.at, note: 'From Apple Health' }))
  const seen = await db.body_entries.bulkGet(rows.map((r) => r.id))
  const fresh = rows.filter((_, i) => !seen[i])
  if (fresh.length) await write(db, fresh.map((row): DraftChange => ({ table: 'body_entries', row })))
})
export const bodyEntries = async (db: ForgeDB, kind?: BodyKind) => live(await (kind ? db.body_entries.where('kind').equals(kind) : db.body_entries.toCollection()).toArray()).sort((a, b) => (a.local_date + a.measured_at < b.local_date + b.measured_at ? -1 : 1))
export const latestBody = async (db: ForgeDB, kind: BodyKind) => (await bodyEntries(db, kind)).at(-1) as Row<'body_entries'> | undefined
export const saveCheckin = (db: ForgeDB, date: string, c: Draft<'checkins'>) => atomically(db, async () => { const id = fixedId(`checkin:${date}`); return save(db, 'checkins', { ...(await db.checkins.get(id)), ...c, id, local_date: date }) })
export const saveGoal = (db: ForgeDB, kind: Row<'goals'>['kind'], g: Draft<'goals'>) => save(db, 'goals', { ...g, kind, id: fixedId(`goal:${kind}`), deleted_at: null })
export const goal = async (db: ForgeDB, kind: Row<'goals'>['kind']) => { const g = await db.goals.get(fixedId(`goal:${kind}`)); return g?.deleted_at ? undefined : g }
