import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { libraryId } from './library.ts'
import { openDb, type ForgeDB } from './db.ts'
import * as repo from './repo.ts'
import { exportCsv, exportJson, importJson } from './backup.ts'
import { lbToKg } from '../domain/units.ts'

let db: ForgeDB, name: string
beforeEach(() => { name = `t-${crypto.randomUUID()}`; db = openDb(name) })
const BENCH = libraryId('bench-press')
const reopen = async () => { db.close(); db = openDb(name) }

async function logWorkout(sets: [number, number][], opts: { at?: string; exercise?: string; over?: object } = {}) {
  const w = await repo.startWorkout(db, { at: opts.at })
  const we = await repo.addExercise(db, w.id, opts.exercise ?? BENCH)
  for (const s of await repo.setsOf(db, we.id)) await repo.deleteSet(db, s.id)
  for (const [lb, reps] of sets) await repo.addSet(db, we.id, { weight_kg: lbToKg(lb), reps, completed_at: opts.at ?? new Date().toISOString(), ...opts.over })
  await repo.finishWorkout(db, w.id, opts.at)
  return { w, we }
}

describe('active workout', () => {
  it('survives the app closing mid-workout, with every logged set', async () => {
    const w = await repo.startWorkout(db, {})
    const we = await repo.addExercise(db, w.id, BENCH)
    const [first] = await repo.setsOf(db, we.id)
    await repo.updateSet(db, first.id, { weight_kg: lbToKg(135), reps: 10, completed_at: new Date().toISOString() })
    await reopen()
    const active = await repo.activeWorkout(db)
    expect(active?.id).toBe(w.id)
    expect((await repo.setsOf(db, we.id))[0]).toMatchObject({ reps: 10, weight_kg: lbToKg(135) })
  })
  it('resumes the active workout instead of starting a second one', async () => {
    const a = await repo.startWorkout(db, {})
    expect((await repo.startWorkout(db, {})).id).toBe(a.id)
    expect(await db.workouts.count()).toBe(1)
  })
  it('starts one workout even when the button is tapped twice', async () => {
    const [a, b] = await Promise.all([repo.startWorkout(db, {}), repo.startWorkout(db, {})])
    expect(a.id).toBe(b.id)
  })
  it('shows the previous session for an exercise and pre-fills from it', async () => {
    await logWorkout([[135, 10], [135, 10], [135, 9]], { at: '2026-01-05T10:00:00Z' })
    const w = await repo.startWorkout(db, {})
    const we = await repo.addExercise(db, w.id, BENCH)
    const prev = await repo.previousPerformance(db, BENCH, w.id)
    expect(prev!.sets.map((s) => [Math.round(s.weight_kg! / 0.45359237), s.reps])).toEqual([[135, 10], [135, 10], [135, 9]])
    const sets = await repo.setsOf(db, we.id)
    expect(sets).toHaveLength(3)
    expect(sets.every((s) => s.completed_at === null && s.weight_kg === lbToKg(135) && s.reps === null)).toBe(true) // suggested weight, nothing claimed as done
  })
  it('duplicates, edits and deletes sets independently, and reorders exercises', async () => {
    const w = await repo.startWorkout(db, {})
    const a = await repo.addExercise(db, w.id, BENCH), b = await repo.addExercise(db, w.id, libraryId('squat'))
    const s = await repo.addSet(db, a.id, { weight_kg: 60, reps: 8 })
    const d = await repo.duplicateSet(db, s.id)
    await repo.updateSet(db, d.id, { reps: 5 })
    expect((await repo.setsOf(db, a.id)).slice(-2).map((x) => x.reps)).toEqual([8, 5])
    await repo.deleteSet(db, s.id)
    expect((await repo.setsOf(db, a.id)).at(-1)!.reps).toBe(5)
    await repo.moveExercise(db, b.id, -1)
    expect((await repo.exercisesOf(db, w.id)).map((x) => x.id)).toEqual([b.id, a.id])
  })
  it('drops unfinished sets on finish and refuses to finish an empty workout', async () => {
    const w = await repo.startWorkout(db, {})
    const we = await repo.addExercise(db, w.id, BENCH)
    await expect(repo.finishWorkout(db, w.id)).rejects.toThrow(/no completed sets/i)
    await repo.addSet(db, we.id, { weight_kg: 60, reps: 8, completed_at: new Date().toISOString() })
    await repo.finishWorkout(db, w.id)
    expect(await repo.setsOf(db, we.id)).toHaveLength(1)
    expect(await repo.activeWorkout(db)).toBeUndefined()
  })
  it('finishing twice records it once', async () => {
    const { w } = await logWorkout([[135, 10]], { at: '2026-01-05T10:00:00Z' })
    await repo.finishWorkout(db, w.id)
    expect((await db.workouts.get(w.id))!.ended_at).toBe('2026-01-05T10:00:00Z')
    expect(await repo.exposures(db)).toHaveLength(1)
  })
  it.each([['negative weight', { weight_kg: -1 }], ['fractional reps', { reps: 1.5 }], ['negative reps', { reps: -3 }], ['completed with no reps', { completed_at: '2026-01-05T10:00:00Z', reps: null }]])('rejects %s and changes nothing', async (_n, patch) => {
    const w = await repo.startWorkout(db, {})
    const we = await repo.addExercise(db, w.id, BENCH)
    const s = await repo.addSet(db, we.id, { weight_kg: 60, reps: 8 })
    const queued = await db.outbox.count()
    await expect(repo.updateSet(db, s.id, patch)).rejects.toThrow()
    expect(await db.workout_sets.get(s.id)).toMatchObject({ weight_kg: 60, reps: 8 })
    expect(await db.outbox.count()).toBe(queued)
  })
})

describe('history', () => {
  it('is untouched by renaming, archiving or editing a template', async () => {
    const { w } = await logWorkout([[135, 10]], { at: '2026-01-05T10:00:00Z' })
    const t = await repo.saveAsTemplate(db, w.id, 'Push')
    const before = JSON.stringify(await repo.exposures(db))
    await repo.updateExercise(db, BENCH, { name: 'Flat bench', archived_at: new Date().toISOString() })
    const te = (await repo.templateExercises(db, t.id))[0]
    await repo.write(db, [{ table: 'template_exercises', row: { ...te, target_sets: 9 } }])
    await repo.remove(db, 'workout_templates', t.id)
    expect(JSON.stringify(await repo.exposures(db))).toBe(before)
    expect((await repo.listExercises(db)).some((e) => e.id === BENCH)).toBe(false)
  })
  it('lets a past set be corrected without touching its neighbours', async () => {
    const { we } = await logWorkout([[135, 10], [135, 9]], { at: '2026-01-05T10:00:00Z' })
    const [a, b] = await repo.setsOf(db, we.id)
    await repo.updateSet(db, b.id, { reps: 8 })
    const [a2, b2] = await repo.setsOf(db, we.id)
    expect(a2).toEqual(a)
    expect(b2).toMatchObject({ reps: 8, weight_kg: b.weight_kg, completed_at: b.completed_at })
  })
  it('starts from a template with its targets, and repeats an earlier workout', async () => {
    const { w } = await logWorkout([[135, 10], [135, 9]], { at: '2026-01-05T10:00:00Z' })
    const t = await repo.saveAsTemplate(db, w.id, 'Push')
    const again = await repo.startWorkout(db, { templateId: t.id })
    const [we] = await repo.exercisesOf(db, again.id)
    expect(we).toMatchObject({ exercise_id: BENCH, target_sets: 2 })
    expect(await repo.setsOf(db, we.id)).toHaveLength(2)
    await repo.discardWorkout(db, again.id)
    const rep = await repo.startWorkout(db, { repeatId: w.id })
    expect(rep.name).toBe(w.name)
    expect(await repo.setsOf(db, (await repo.exercisesOf(db, rep.id))[0].id)).toHaveLength(2)
  })
  it('leaves discarded and unfinished workouts out', async () => {
    const w = await repo.startWorkout(db, {})
    await repo.addExercise(db, w.id, BENCH)
    expect(await repo.exposures(db)).toEqual([])
    await repo.discardWorkout(db, w.id)
    expect(await repo.exposures(db)).toEqual([])
    expect(await repo.activeWorkout(db)).toBeUndefined()
  })
})

describe('recommendations', () => {
  it('come from saved sets, are stored, and record the decision and what happened next', async () => {
    const at = (d: string) => ({ at: `2026-01-${d}T10:00:00Z`, over: { rir: 2 } })
    await logWorkout([[135, 9], [135, 9], [135, 8]], at('05'))
    await logWorkout([[135, 10], [135, 10], [135, 9]], at('08'))
    await repo.updateExercise(db, BENCH, { rep_min: 6, rep_max: 10 })
    const rec = (await repo.refreshRecommendation(db, BENCH, '2026-01-09'))!
    expect(rec).toMatchObject({ action: 'add_reps', target_reps: [10, 10, 10], target_weight_kg: lbToKg(135), status: 'pending' })
    expect(rec.previous_performance.sets.map((s: any) => s.reps)).toEqual([10, 10, 9])
    expect((await repo.refreshRecommendation(db, BENCH, '2026-01-09'))!.id).toBe(rec.id) // same history, same card
    await repo.decideRecommendation(db, rec.id, 'accepted')
    await logWorkout([[135, 10], [135, 10], [135, 10]], at('12'))
    expect(await db.recommendations.get(rec.id)).toMatchObject({ status: 'accepted', outcome: 'met' })
    expect((await repo.refreshRecommendation(db, BENCH, '2026-01-13'))!.id).not.toBe(rec.id)
  })
  it('never change a template or exercise settings by themselves', async () => {
    await logWorkout([[135, 10]], { at: '2026-01-05T10:00:00Z' })
    const before = JSON.stringify([await db.exercises.toArray(), await db.template_exercises.toArray()])
    await repo.refreshRecommendation(db, BENCH, '2026-01-06')
    expect(JSON.stringify([await db.exercises.toArray(), await db.template_exercises.toArray()])).toBe(before)
  })
})

describe('nutrition', () => {
  const food = { name: 'Oats', brand: null, barcode: null, source: 'manual' as const, verification: 'manual' as const, basis: 'per_100g' as const, kcal: 380, protein_g: 13, carbs_g: 60, fat_g: 7, sat_fat_g: null, fiber_g: null, serving_name: null, serving_g: 40, serving_ml: null }
  it('keeps past days unchanged when a food is corrected later', async () => {
    const f = await repo.saveFood(db, food)
    const e = await repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'g', meal: 'breakfast', date: '2026-01-05' })
    await repo.saveFood(db, { ...f, kcal: 999 })
    expect((await db.diary_entries.get(e.id))!.kcal).toBe(190)
  })
  it('logs a double tap once', async () => {
    const f = await repo.saveFood(db, food)
    const input = { id: crypto.randomUUID(), foodId: f.id, quantity: 50, unit: 'g' as const, meal: 'lunch' as const, date: '2026-01-05' }
    await Promise.all([repo.logFood(db, input), repo.logFood(db, input)])
    expect(await repo.diary(db, '2026-01-05')).toHaveLength(1)
  })
  it('rescales an entry from its own values when the quantity changes', async () => {
    const f = await repo.saveFood(db, food)
    const e = await repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'g', meal: 'lunch', date: '2026-01-05' })
    await repo.updateDiaryQuantity(db, e.id, 100)
    expect(await db.diary_entries.get(e.id)).toMatchObject({ quantity: 100, kcal: 380, protein_g: 13, fiber_g: null })
    await expect(repo.updateDiaryQuantity(db, e.id, 0)).rejects.toThrow()
  })
  it('refuses an impossible unit', async () => {
    const f = await repo.saveFood(db, food)
    await expect(repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'ml', meal: 'lunch', date: '2026-01-05' })).rejects.toThrow(/ml/)
  })
  it('keeps one food per barcode, and remembers the database values when corrected', async () => {
    const scanned = { ...food, barcode: '3017620422003', source: 'open_food_facts' as const, verification: 'database' as const }
    const a = await repo.saveFood(db, scanned), b = await repo.saveFood(db, scanned)
    expect(b.id).toBe(a.id)
    const c = await repo.correctFood(db, a.id, { kcal: 400 })
    expect(c).toMatchObject({ id: a.id, kcal: 400, verification: 'manual', database_values: { kcal: 380 } })
    expect((await repo.saveFood(db, scanned)).kcal).toBe(400) // a re-scan does not undo the correction
  })
  it('copies a meal to another day', async () => {
    const f = await repo.saveFood(db, food)
    await repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'g', meal: 'breakfast', date: '2026-01-05' })
    await repo.copyMeal(db, '2026-01-05', 'breakfast', '2026-01-06')
    expect(await repo.diary(db, '2026-01-06')).toMatchObject([{ meal: 'breakfast', kcal: 190 }])
    expect(await repo.diary(db, '2026-01-05')).toHaveLength(1)
  })
  it('logs a recipe serving', async () => {
    const f = await repo.saveFood(db, food)
    const r = await repo.saveRecipe(db, { name: 'Porridge', servings: 2 }, [{ food_id: f.id, quantity: 100, unit: 'g' }])
    expect(await repo.logRecipe(db, { recipeId: r.id, servings: 1, meal: 'breakfast', date: '2026-01-05' })).toMatchObject({ kcal: 190, source: 'recipe', name: 'Porridge' })
  })
  it('lists recently used foods first, without repeats', async () => {
    const a = await repo.saveFood(db, food), b = await repo.saveFood(db, { ...food, name: 'Milk' })
    for (const f of [a, b, a]) await repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'g', meal: 'lunch', date: '2026-01-05' })
    expect((await repo.recentFoods(db)).map((f) => f.name)).toEqual(['Oats', 'Milk'])
  })
})

describe('export and backup', () => {
  it('writes workouts and nutrition as CSV that survives commas, quotes and formulas', async () => {
    await logWorkout([[135, 10]], { at: '2026-01-05T10:00:00Z' })
    const f = await repo.saveFood(db, { name: '=Bar, "dark"', brand: null, barcode: null, source: 'manual', verification: 'manual', basis: 'per_serving', kcal: 200, protein_g: null, carbs_g: 1, fat_g: 1, sat_fat_g: null, fiber_g: null, serving_name: null, serving_g: null, serving_ml: null })
    await repo.logFood(db, { foodId: f.id, quantity: 1, unit: 'serving', meal: 'snacks', date: '2026-01-05' })
    const w = (await exportCsv(db, 'workouts')).split('\r\n')
    expect(w[0]).toMatch(/^date,workout,exercise,set,set_type,load,weight_lb,weight_kg,reps/)
    expect(w[1]).toContain('Bench Press,1,working,barbell_total,135,61.235,10')
    const n = (await exportCsv(db, 'nutrition')).split('\r\n')
    expect(n[1]).toContain(`"'=Bar, ""dark"""`)
    expect(n[1]).toContain(',200,,1,1,') // unknown protein stays blank
  })
  it('restores a full backup into an empty app, twice, without duplicates', async () => {
    await logWorkout([[135, 10], [140, 8]], { at: '2026-01-05T10:00:00Z' })
    const backup = JSON.stringify(await exportJson(db))
    const other = openDb(`t-${crypto.randomUUID()}`)
    await importJson(other, JSON.parse(backup))
    await importJson(other, JSON.parse(backup))
    expect(await repo.exposures(other)).toEqual(await repo.exposures(db))
    expect(await other.workout_sets.count()).toBe(await db.workout_sets.count())
  })
  it('does not let an old backup overwrite newer edits, and rejects a file that is not a backup', async () => {
    const { we } = await logWorkout([[135, 10]], { at: '2026-01-05T10:00:00Z' })
    const old = JSON.parse(JSON.stringify(await exportJson(db)))
    await new Promise((r) => setTimeout(r, 5))
    const [s] = await repo.setsOf(db, we.id)
    await repo.updateSet(db, s.id, { reps: 11 })
    await importJson(db, old)
    expect((await repo.setsOf(db, we.id))[0].reps).toBe(11)
    await expect(importJson(db, { hello: 1 })).rejects.toThrow(/backup/i)
  })
})

it('a routine can be created, reordered and trimmed, and its program is reused by name', async () => {
  const [a, b] = [{ id: BENCH }, { id: libraryId('squat') }]
  const item = (exercise_id: string) => ({ exercise_id, target_sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 90, target_weight_kg: null, notes: null })
  const r = await repo.saveRoutine(db, { name: 'Push', weekday: 1 }, 'Split', [item(a.id), item(b.id)])
  const second = await repo.saveRoutine(db, { name: 'Pull' }, ' split ', [item(b.id)])
  expect(second.program_id).toBe(r.program_id)
  expect(await db.programs.count()).toBe(1)
  await repo.saveRoutine(db, r, '', [item(b.id)])
  expect((await repo.templateExercises(db, r.id)).map((e) => [e.exercise_id, e.position])).toEqual([[b.id, 0]])
  expect((await db.workout_templates.get(r.id))!).toMatchObject({ program_id: null, weekday: 1, name: 'Push' })
  await expect(repo.saveRoutine(db, { name: 'Empty' }, '', [])).rejects.toThrow(/exercise/)
})

describe('color scheme', () => {
  it('is aqua until another is chosen, also for settings saved before schemes existed', async () => {
    expect((await repo.preferences(db)).color_scheme).toBe('aqua')
    const { color_scheme: _c, ...old } = await repo.savePreferences(db, { weight_unit: 'kg' })
    await db.preferences.put(old as any)
    expect(await repo.preferences(db)).toMatchObject({ color_scheme: 'aqua', weight_unit: 'kg' })
    await repo.savePreferences(db, { color_scheme: 'ember' })
    expect(await repo.preferences(db)).toMatchObject({ color_scheme: 'ember', weight_unit: 'kg' })
    await expect(repo.savePreferences(db, { color_scheme: 'pink' as any })).rejects.toThrow()
  })
})
