import type { ForgeDB } from '../data/db.ts'
import * as repo from '../data/repo.ts'
import { atomically } from '../data/write.ts'
import type { Row } from '../data/schema.ts'
import type { CoachData } from '../domain/coach.ts'
import { addDays, localDate } from '../domain/dates.ts'
import { sumNutrition } from '../domain/nutrition.ts'

async function recent(db: ForgeDB): Promise<string[]> {
  const from = addDays(localDate(), -90)
  return [...new Set((await repo.exposures(db)).filter((e) => e.date >= from).reverse().map((e) => e.exerciseId))]
}
/** Works out every recently trained exercise again. This writes, so it cannot run inside a live query. */
/** One transaction, so every suggestion appears together instead of one by one. */
export function refreshAll(db: ForgeDB, only?: string): Promise<Row<'recommendations'>[]> {
  return atomically(db, async () => {
    const out = []
    for (const id of only ? [only] : await recent(db)) { const r = await repo.refreshRecommendation(db, id); if (r) out.push(r) }
    return out
  })
}

export async function currentRecs(db: ForgeDB, only?: string): Promise<Row<'recommendations'>[]> {
  const [history, recs] = await Promise.all([repo.exposures(db, only), db.recommendations.toArray()])
  const from = addDays(localDate(), -90)
  const latest = new Map<string, string>()
  for (const e of [...history].reverse()) if ((only || e.date >= from) && !latest.has(e.exerciseId)) latest.set(e.exerciseId, e.workoutId)
  return [...latest].flatMap(([id, workout]) => recs.find((r) => !r.deleted_at && r.exercise_id === id && r.based_on_workout_id === workout) ?? [])
}

export async function coachData(db: ForgeDB): Promise<CoachData> {
  const today = localDate()
  const [history, exercises, prefs, weights, recs, entries] = await Promise.all([
    repo.exposures(db), repo.listExercises(db, { archived: true }), repo.preferences(db), repo.bodyEntries(db, 'weight'), refreshAll(db),
    db.diary_entries.where('local_date').between(addDays(today, -6), today, true, true).filter((e) => !e.deleted_at).toArray(),
  ])
  const byExercise = new Map(recs.map((r) => [r.exercise_id, r]))
  return {
    today, unit: prefs.weight_unit, history, exercises: exercises.map(({ id, name, aliases }) => ({ id, name, aliases })), weights: weights.map((w) => ({ date: w.local_date, value: w.value })),
    nutrition: [...new Set(entries.map((e) => e.local_date))].map((date) => { const t = sumNutrition(entries.filter((e) => e.local_date === date)); return { date, kcal: t.kcal, protein_g: t.protein_g } }),
    recommendation: (id) => { const r = byExercise.get(id); return r ? { action: r.action, confidence: r.confidence, explanation: r.explanation, targetWeightKg: r.target_weight_kg, targetReps: r.target_reps, notes: r.observations } : null },
  }
}
