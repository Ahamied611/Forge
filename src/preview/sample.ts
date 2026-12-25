import type { ForgeDB } from '../data/db.ts'
import { LIBRARY, libraryId } from '../data/library.ts'
import * as repo from '../data/repo.ts'
import type { Meal } from '../data/schema.ts'
import { write, type DraftChange } from '../data/write.ts'
import { addDays, localDate, weekStart } from '../domain/dates.ts'
import { scaleFood, type FoodFacts } from '../domain/nutrition.ts'
import { lbToKg } from '../domain/units.ts'

/** Same numbers on every load, so screens can be compared between versions. */
function random(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 } }

// [exercise, first weight in lb, step, sessions per step, sets, reps from, reps to, rest]
type Plan = [slug: string, start: number, step: number, every: number, sets: number, min: number, max: number, rest: number]
const ROUTINES: { name: string; weekday: number; plan: Plan[] }[] = [
  { name: 'Push', weekday: 1, plan: [['bench-press', 145, 5, 4, 4, 6, 8, 180], ['overhead-press', 85, 5, 8, 3, 6, 8, 150], ['incline-dumbbell-press', 45, 5, 8, 3, 8, 12, 120], ['lateral-raise', 15, 2.5, 12, 3, 12, 15, 60], ['triceps-pushdown', 45, 5, 8, 3, 10, 12, 90]] },
  { name: 'Pull', weekday: 3, plan: [['deadlift', 225, 10, 4, 3, 4, 6, 240], ['lat-pulldown', 120, 5, 6, 3, 8, 12, 120], ['barbell-row', 115, 5, 6, 3, 6, 10, 150], ['face-pull', 35, 5, 12, 3, 12, 15, 60], ['dumbbell-curl', 25, 5, 16, 3, 8, 12, 90]] },
  { name: 'Legs', weekday: 5, plan: [['squat', 185, 5, 2, 4, 5, 8, 210], ['romanian-deadlift', 155, 10, 6, 3, 8, 10, 150], ['leg-press', 270, 20, 6, 3, 8, 12, 150], ['leg-curl', 80, 5, 8, 3, 10, 12, 90], ['standing-calf-raise', 120, 10, 8, 4, 10, 15, 60]] },
]
// Rounded, typical values typed in for the sample. Not taken from any product.
const FOODS: [key: string, name: string, kcal: number, protein: number, carbs: number, fat: number, sat: number, fiber: number, serving: number, called: string][] = [
  ['oats', 'Rolled oats', 380, 13, 67, 7, 1.2, 10, 50, '1/2 cup'], ['yogurt', 'Greek yogurt', 73, 10, 4, 2, 1.3, 0, 200, '1 bowl'], ['berries', 'Mixed berries', 50, 1, 12, 0.3, 0, 4, 100, '1 cup'], ['eggs', 'Eggs', 143, 13, 1, 10, 3.1, 0, 100, '2 eggs'],
  ['rice', 'Cooked rice', 130, 2.7, 28, 0.3, 0.1, 0.4, 200, '1 cup'], ['chicken', 'Chicken breast, grilled', 165, 31, 0, 3.6, 1, 0, 170, '1 breast'], ['salmon', 'Salmon, baked', 206, 22, 0, 12, 2.5, 0, 150, '1 fillet'], ['broccoli', 'Broccoli, steamed', 35, 2.4, 7, 0.4, 0, 3.3, 150, '1 cup'],
  ['potato', 'Potatoes, roasted', 150, 3, 25, 4.5, 0.6, 2.5, 200, '1 plate'], ['oil', 'Olive oil', 884, 0, 0, 100, 14, 0, 10, '2 tsp'], ['shake', 'Protein shake', 100, 20, 3, 1.2, 0.6, 0.3, 300, '1 shaker'], ['banana', 'Banana', 89, 1.1, 23, 0.3, 0.1, 2.6, 120, '1 banana'], ['almonds', 'Almonds', 579, 21, 22, 50, 3.8, 12.5, 30, '1 handful'],
]
const MENU: Record<Meal, [string, number][][]> = {
  breakfast: [[['oats', 1.5], ['yogurt', 1], ['berries', 1]], [['eggs', 1.5], ['oats', 1], ['banana', 1]]],
  lunch: [[['chicken', 1], ['rice', 1.25], ['broccoli', 1], ['oil', 1]], [['salmon', 1], ['potato', 1], ['broccoli', 1]]],
  dinner: [[['salmon', 1], ['rice', 1.25], ['broccoli', 1], ['oil', 1]], [['chicken', 1.25], ['potato', 1.5], ['oil', 1], ['broccoli', 1]]],
  snacks: [[['shake', 1.5], ['banana', 1], ['almonds', 1]], [['yogurt', 1], ['almonds', 1]]],
}

/** Fills a separate preview database with invented records. Never called by the real app. */
export async function fillSample(db: ForgeDB) {
  const rnd = random(7), today = localDate(), rows: DraftChange[] = []
  const at = (date: string, hour: number, minute = 0) => new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString()
  const uuid = () => crypto.randomUUID()
  await repo.saveProfile(db, { onboarded_at: at(addDays(today, -90), 9), birth_year: 1994, height_cm: 178, objective: 'recomposition', activity_level: 'light', training_days: 3, experience: 'intermediate' })
  await repo.saveNutritionGoals(db, { effective_from: addDays(today, -90), source: 'manual', kcal: 2450, protein_g: 170, carbs_g: 265, fat_g: 78, fiber_g: 32, water_ml: 2840 })
  await repo.saveGoal(db, 'body_weight', { start_value: lbToKg(184), target_value: lbToKg(175) })
  await repo.saveGoal(db, 'workouts_per_week', { target_value: 3 })

  const templates: Record<string, string> = {}
  for (const r of ROUTINES) templates[r.name] = (await repo.saveRoutine(db, { name: r.name, weekday: r.weekday }, 'Push pull legs', r.plan.map(([slug, , , , sets, min, max, rest]) => ({ exercise_id: libraryId(slug), target_sets: sets, rep_min: min, rep_max: max, rest_seconds: rest, target_weight_kg: null, notes: null })))).id
  for (const [slug, , , , sets, min, max, rest] of ROUTINES.flatMap((r) => r.plan)) await repo.updateExercise(db, libraryId(slug), { rep_min: min, rep_max: max, target_sets: sets, rest_seconds: rest })

  for (let week = 0; week < 13; week++) for (const r of ROUTINES) {
    const date = addDays(weekStart(today), (week - 12) * 7 + r.weekday - 1)
    if (date >= today || (week === 5 && r.name === 'Legs')) continue // one missed session, as in real life
    const w = uuid()
    rows.push({ table: 'workouts', row: { id: w, name: r.name, template_id: templates[r.name], status: 'completed', started_at: at(date, 18), ended_at: at(date, 19, Math.floor(rnd() * 20)), local_date: date } })
    r.plan.forEach(([slug, start, step, every, sets, min, max, rest], position) => {
      const lib = LIBRARY.find((e) => e.id === libraryId(slug))!, e = uuid()
      rows.push({ table: 'workout_exercises', row: { id: e, workout_id: w, exercise_id: lib.id, exercise_name: lib.name, muscle: lib.muscle, secondary_muscles: lib.secondary_muscles, position, rest_seconds: rest, target_sets: sets, rep_min: min, rep_max: max } })
      const level = Math.floor(week / every), phase = every === 1 ? 1 : (week % every) / (every - 1)
      const top = Math.round(min + (max - min) * phase)
      for (let i = 0; i < sets; i++) rows.push({ table: 'workout_sets', row: { workout_exercise_id: e, position: i, load_convention: lib.load_convention, weight_kg: lbToKg(start + level * step), reps: Math.max(1, top - (i > 1 && rnd() < 0.55 ? 1 : 0)), rir: i === sets - 1 ? 1 : 2, completed_at: at(date, 18, 5 + position * 9 + i * 3) } })
    })
  }
  const ids = Object.fromEntries(FOODS.map(([k]) => [k, uuid()]))
  const facts = Object.fromEntries(FOODS.map(([k, , kcal, protein_g, carbs_g, fat_g, sat_fat_g, fiber_g, serving_g]): [string, FoodFacts] => [k, { kcal, protein_g, carbs_g, fat_g, sat_fat_g, fiber_g, basis: 'per_100g', serving_g, serving_ml: null }]))
  for (const [k, name, , , , , , , , serving_name] of FOODS) rows.push({ table: 'foods', row: { id: ids[k], name, source: 'manual', verification: 'manual', serving_name, ...facts[k], is_favorite: ['oats', 'chicken', 'shake'].includes(k) } })
  for (let d = 27; d >= 0; d--) {
    const date = addDays(today, -d)
    if (d === 9 || d === 17) continue
    const meals = (d === 0 ? ['breakfast', 'lunch'] : ['breakfast', 'lunch', 'dinner', 'snacks']) as Meal[]
    meals.forEach((meal, m) => { for (const [k, q] of MENU[meal][Math.floor(rnd() * 2)]) rows.push({ table: 'diary_entries', row: { local_date: date, meal, food_id: ids[k], name: FOODS.find((f) => f[0] === k)![1], source: 'manual', verification: 'manual', quantity: q, unit: 'serving', ...scaleFood(facts[k], q, 'serving')!, logged_at: at(date, 8 + m * 4) } }) })
    for (let g = 0; g < (d === 0 ? 4 : 8 + Math.floor(rnd() * 4)); g++) rows.push({ table: 'water_entries', row: { local_date: date, ml: 237, logged_at: at(date, 8 + g) } })
  }
  for (let d = 84; d >= 0; d--) if (d % 7 !== 3 && d % 5 !== 4) rows.push({ table: 'body_entries', row: { kind: 'weight', value: Math.round(lbToKg(179.6 + d * 0.052 + (rnd() - 0.5) * 2.4) * 1000) / 1000, local_date: addDays(today, -d), measured_at: at(addDays(today, -d), 7) } })
  for (let d = 84; d >= 0; d -= 14) rows.push({ table: 'body_entries', row: { kind: 'waist', value: Math.round((85.6 + d * 0.03) * 10) / 10, local_date: addDays(today, -d), measured_at: at(addDays(today, -d), 7) } })
  rows.push({ table: 'checkins', row: { local_date: addDays(today, -1), sleep_quality: 4, soreness: 2, fatigue: 2, recovery: 4 } })
  for (let i = 0; i < rows.length; i += 500) await write(db, rows.slice(i, i + 500))
  await db.outbox.clear()
}
