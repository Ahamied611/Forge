// Part 3.6 of the specification: the fifteen things the data system must prove before any interface is built.
// Runs the real client data layer against a real Postgres, Auth and API (the local Supabase stack).
import 'fake-indexeddb/auto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { openDb, type ForgeDB } from '../../src/data/db.ts'
import * as repo from '../../src/data/repo.ts'
import { exportCsv, exportJson } from '../../src/data/backup.ts'
import { supabaseRemote, sync } from '../../src/data/sync.ts'
import { libraryId } from '../../src/data/library.ts'
import { sumNutrition } from '../../src/domain/nutrition.ts'
import { displayWeight, lbToKg } from '../../src/domain/units.ts'
import { newClient, newUser, sql } from './env.ts'

let u: Awaited<ReturnType<typeof newUser>>, db: ForgeDB, remote: ReturnType<typeof supabaseRemote>
const name = `acc-${crypto.randomUUID()}`
const count = async (table: string) => (await sql(`select count(*)::int n from ${table} where user_id = $1 and deleted_at is null`, [u.uid]))[0].n

describe('database acceptance', () => {
  let exerciseId: string, workoutId: string, weId: string
  beforeAll(async () => { u = await newUser(); db = openDb(name); remote = supabaseRemote(u.client) })

  it('1. creates a user', () => expect(u.uid).toMatch(/^[0-9a-f-]{36}$/))
  it('2. saves a profile', async () => {
    await repo.saveProfile(db, { height_cm: 180, objective: 'muscle_gain' })
    await sync(db, remote)
    expect((await sql('select height_cm::float h from profiles where user_id = $1', [u.uid]))[0].h).toBe(180)
  })
  it('3. creates an exercise', async () => {
    exerciseId = (await repo.createExercise(db, { name: 'Cable Y Raise', muscle: 'shoulders', equipment: 'cable', movement: 'isolation', load_convention: 'machine_displayed' })).id
    await sync(db, remote)
    expect(await count('exercises')).toBe(1)
  })
  it('4. creates a workout, 5. adds exercises, 6. logs multiple sets', async () => {
    const w = await repo.startWorkout(db, { at: '2026-01-05T10:00:00Z' })
    workoutId = w.id
    for (const e of [exerciseId, libraryId('bench-press')]) {
      const we = await repo.addExercise(db, w.id, e)
      for (const s of await repo.setsOf(db, we.id)) await repo.deleteSet(db, s.id)
      for (const reps of [10, 10, 9]) await repo.addSet(db, we.id, { weight_kg: lbToKg(135), reps, rir: 2, completed_at: '2026-01-05T10:10:00Z' })
      weId = we.id
    }
    await repo.finishWorkout(db, w.id, '2026-01-05T11:00:00Z')
    await sync(db, remote)
    expect([await count('workouts'), await count('workout_exercises'), await count('workout_sets')]).toEqual([1, 2, 6])
  })
  it('7. retrieves historical performances', async () => {
    const { data } = await u.client.from('exercise_history').select('reps').eq('exercise_id', libraryId('bench-press')).order('set_position')
    expect(data!.map((r) => r.reps)).toEqual([10, 10, 9])
  })
  it('8. edits a past workout without corrupting other records', async () => {
    const before = await sql('select id, reps, weight_kg from workout_sets where user_id = $1 order by id', [u.uid])
    const target = (await repo.setsOf(db, weId))[2]
    await repo.updateSet(db, target.id, { reps: 11 })
    await sync(db, remote)
    const after = await sql('select id, reps, weight_kg from workout_sets where user_id = $1 order by id', [u.uid])
    expect(after).toEqual(before.map((r) => (r.id === target.id ? { ...r, reps: '11' } : r)))
  })
  it('9. saves food entries and 10. calculates nutrition totals', async () => {
    const f = await repo.saveFood(db, { name: 'Oats', brand: null, barcode: null, source: 'manual', verification: 'manual', basis: 'per_100g', kcal: 380, protein_g: 13, carbs_g: 60, fat_g: 7, sat_fat_g: null, fiber_g: 10, serving_name: null, serving_g: 40, serving_ml: null })
    await repo.logFood(db, { foodId: f.id, quantity: 50, unit: 'g', meal: 'breakfast', date: '2026-01-05' })
    await repo.logFood(db, { foodId: f.id, quantity: 1, unit: 'serving', meal: 'snacks', date: '2026-01-05' })
    await sync(db, remote)
    expect(sumNutrition(await repo.diary(db, '2026-01-05')).kcal).toBe(342)
    expect((await sql('select sum(kcal)::float k from diary_entries where user_id = $1', [u.uid]))[0].k).toBe(342)
  })
  it('11. saves body measurements', async () => {
    await repo.logBody(db, { kind: 'weight', value: lbToKg(180), date: '2026-01-05' })
    await repo.logBody(db, { kind: 'waist', value: 85, date: '2026-01-05' })
    await sync(db, remote)
    expect(await count('body_entries')).toBe(2)
  })
  it('12. saves recommendations and the decision on them', async () => {
    const r = (await repo.refreshRecommendation(db, libraryId('bench-press'), '2026-01-06'))!
    await repo.decideRecommendation(db, r.id, 'rejected')
    await sync(db, remote)
    expect(await sql('select status, target_reps, confidence from recommendations where user_id = $1 and exercise_id = $2', [u.uid, libraryId('bench-press')])).toEqual([{ status: 'rejected', target_reps: r.target_reps, confidence: 'insufficient' }])
  })
  it('13. converts measurement units after a full round trip', async () => {
    const { data } = await u.client.from('exercise_history').select('weight_kg')
    expect(data!.map((r) => displayWeight(r.weight_kg, 'lb'))).toEqual(Array(6).fill(135))
  })
  it('14. exports historical data', async () => {
    expect((await exportCsv(db, 'workouts')).trim().split('\r\n')).toHaveLength(7)
    expect((await exportJson(db)).tables.workout_sets).toHaveLength((await db.workout_sets.count()))
  })
  it('15. recovers everything after reopening, and on a second device', async () => {
    const before = await repo.exposures(db)
    db.close(); db = openDb(name)
    expect(await repo.exposures(db)).toEqual(before)

    const signedIn: SupabaseClient = newClient()
    expect((await signedIn.auth.signInWithPassword({ email: u.email, password: u.password })).error).toBeNull()
    const phone = openDb(`acc-${crypto.randomUUID()}`)
    await sync(phone, supabaseRemote(signedIn))
    expect(await repo.exposures(phone)).toEqual(before)
    expect((await repo.profile(phone))!.height_cm).toBe(180)
    expect(workoutId).toBe((await phone.workouts.toArray())[0].id)
  })
})
