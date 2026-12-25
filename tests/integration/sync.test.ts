import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type ForgeDB } from '../../src/data/db.ts'
import * as repo from '../../src/data/repo.ts'
import { adoptLocal, exportJson, importJson } from '../../src/data/backup.ts'
import { supabaseRemote, sync, syncState, type Remote } from '../../src/data/sync.ts'
import { libraryId } from '../../src/data/library.ts'
import { newUser, sql } from './env.ts'

let u: Awaited<ReturnType<typeof newUser>>, a: ForgeDB, b: ForgeDB, remote: Remote
beforeEach(async () => { u = await newUser(); remote = supabaseRemote(u.client); a = openDb(`s-${crypto.randomUUID()}`); b = openDb(`s-${crypto.randomUUID()}`) })
const water = (db: ForgeDB) => db.water_entries.filter((w) => !w.deleted_at).toArray()
const conflicts = () => sql('select losing_row from sync_conflicts where user_id = $1', [u.uid])

describe('sync', () => {
  it('sends work done offline once the connection returns', async () => {
    const offline: Remote = { push: async () => { throw new TypeError('Failed to fetch') }, pull: async () => { throw new TypeError('Failed to fetch') } }
    await repo.addWater(a, 250, '2026-01-05')
    await expect(sync(a, offline)).rejects.toThrow()
    expect((await syncState(a)).pending).toBe(1)
    await sync(a, remote)
    expect((await syncState(a)).pending).toBe(0)
    await sync(b, remote)
    expect(await water(b)).toMatchObject([{ ml: 250 }])
  })
  it('carries the chosen color scheme to another device', async () => {
    await repo.savePreferences(a, { color_scheme: 'cobalt', count_steps: false })
    await sync(a, remote); await sync(b, remote)
    expect((await syncState(a)).pending).toBe(0)
    expect(await repo.preferences(b)).toMatchObject({ color_scheme: 'cobalt', count_steps: false })
    await expect(sql("update preferences set color_scheme = 'pink' where user_id = $1", [u.uid])).rejects.toThrow(/check/)
  })
  it('does not duplicate when the reply is lost after the server saved the change', async () => {
    const lossy: Remote = { ...remote, push: async (ops) => { await remote.push(ops); throw new TypeError('connection reset') } }
    await repo.addWater(a, 250, '2026-01-05')
    await expect(sync(a, lossy)).rejects.toThrow()
    await sync(a, remote); await sync(a, remote)
    expect(await sql('select 1 from water_entries where user_id = $1', [u.uid])).toHaveLength(1)
    expect((await syncState(a)).pending).toBe(0)
  })
  it('runs once when triggered several times together', async () => {
    let pushes = 0
    const counting: Remote = { ...remote, push: (ops) => { pushes++; return remote.push(ops) } }
    await repo.addWater(a, 250, '2026-01-05')
    await Promise.all([sync(a, counting), sync(a, counting), sync(a, counting)])
    expect(pushes).toBe(1)
  })
  it('does not record a conflict against its own rapid edits', async () => {
    const w = await repo.addWater(a, 100, '2026-01-05')
    for (const ml of [200, 300]) await repo.write(a, [{ table: 'water_entries', row: { ...w, ml } }])
    await sync(a, remote)
    await repo.write(a, [{ table: 'water_entries', row: { ...w, ml: 400 } }])
    await sync(a, remote)
    expect(await conflicts()).toEqual([])
    expect((await sql('select ml from water_entries where user_id = $1', [u.uid]))[0].ml).toBe(400)
  })
  it('settles both devices on the newest edit and keeps the other', async () => {
    const w = await repo.addWater(a, 100, '2026-01-05')
    await sync(a, remote); await sync(b, remote)
    await repo.write(b, [{ table: 'water_entries', row: { ...(await b.water_entries.get(w.id))!, ml: 200 } }])
    await new Promise((r) => setTimeout(r, 10))
    await repo.write(a, [{ table: 'water_entries', row: { ...(await a.water_entries.get(w.id))!, ml: 300 } }])
    await sync(a, remote); await sync(b, remote); await sync(a, remote)
    expect([(await water(a))[0].ml, (await water(b))[0].ml]).toEqual([300, 300])
    expect((await conflicts()).map((c) => c.losing_row.ml)).toEqual([200])
  })
  it('does not overwrite an unsent local edit with a pulled row', async () => {
    const w = await repo.addWater(a, 100, '2026-01-05')
    await sync(a, remote); await sync(b, remote)
    await repo.write(a, [{ table: 'water_entries', row: { ...w, ml: 150 } }]); await sync(a, remote)
    await new Promise((r) => setTimeout(r, 10))
    await repo.write(b, [{ table: 'water_entries', row: { ...(await b.water_entries.get(w.id))!, ml: 175 } }])
    const pullOnly: Remote = { push: async () => { throw new Error('offline') }, pull: remote.pull }
    await expect(sync(b, pullOnly)).rejects.toThrow()
    expect((await water(b))[0].ml).toBe(175)
  })
  it('spreads deletions', async () => {
    const w = await repo.addWater(a, 100, '2026-01-05')
    await sync(a, remote); await sync(b, remote)
    await repo.remove(b, 'water_entries', w.id)
    await sync(b, remote); await sync(a, remote)
    expect(await water(a)).toEqual([])
  })
  it('sets a refused change aside, reports it, and carries on with the rest', async () => {
    await a.outbox.add({ op_id: crypto.randomUUID(), changes: [{ table: 'water_entries', row: { id: crypto.randomUUID(), local_date: '2026-01-05', ml: -5, logged_at: '2026-01-05T10:00:00Z' } as any }], error: null })
    await repo.addWater(a, 250, '2026-01-05')
    await sync(a, remote)
    expect(await syncState(a)).toMatchObject({ pending: 0, refused: 1 })
    expect(await sql('select ml from water_entries where user_id = $1', [u.uid])).toEqual([{ ml: 250 }])
  })
  it('resumes a workout on another device, including a workout interrupted halfway', async () => {
    const w = await repo.startWorkout(a, {})
    const we = await repo.addExercise(a, w.id, libraryId('squat'))
    await repo.addSet(a, we.id, { weight_kg: 100, reps: 5, completed_at: new Date().toISOString() })
    await sync(a, remote); await sync(b, remote)
    expect((await repo.activeWorkout(b))?.id).toBe(w.id)
    expect((await repo.setsOf(b, we.id)).some((s) => s.reps === 5)).toBe(true)
  })
  it('moves data recorded before sign-up into the new account', async () => {
    await repo.addWater(a, 250, '2026-01-05')
    const w = await repo.startWorkout(a, {})
    const we = await repo.addExercise(a, w.id, libraryId('squat'))
    await repo.addSet(a, we.id, { weight_kg: 100, reps: 5, completed_at: new Date().toISOString() })
    await repo.finishWorkout(a, w.id)
    await importJson(b, await exportJson(a))
    await sync(b, remote)
    expect(await syncState(b)).toMatchObject({ pending: 0, refused: 0 })
    expect((await sql('select 1 from exercise_history where user_id = $1', [u.uid])).length).toBe(1)
  })
  it('downloads a large history in pages', async () => {
    const rows = Array.from({ length: 1300 }, (_, i) => ({ table: 'water_entries' as const, row: { id: crypto.randomUUID(), local_date: '2026-01-05', ml: 1 + (i % 500), logged_at: '2026-01-05T10:00:00Z' } }))
    await repo.write(a, rows)
    await sync(a, remote); await sync(b, remote)
    expect(await b.water_entries.count()).toBe(1300)
  })
})

describe('signing in with data already on the device', () => {
  it('adds the device data without blanking the profile in the account', async () => {
    await repo.saveProfile(a, { height_cm: 180, onboarded_at: '2026-01-01T00:00:00Z' })
    await repo.addWater(a, 100, '2026-01-05')
    await sync(a, remote)
    // A second phone: setup skipped, one glass of water logged, then signed in.
    const loose = openDb(`s-${crypto.randomUUID()}`)
    await repo.saveProfile(loose, { onboarded_at: '2026-02-01T00:00:00Z' })
    await repo.addWater(loose, 200, '2026-02-01')
    await adoptLocal(loose, b, remote)
    expect((await repo.profile(b))!.height_cm).toBe(180)
    expect((await water(b)).map((w) => w.ml).sort()).toEqual([100, 200])
    expect((await sql('select height_cm::int h from profiles where user_id = $1', [u.uid]))[0].h).toBe(180)
  })
  it('keeps the device data when signing in fails halfway', async () => {
    await repo.addWater(a, 200, '2026-02-01')
    const broken: Remote = { ...remote, pull: async () => { throw new Error('offline') } }
    await expect(adoptLocal(a, b, broken)).rejects.toThrow()
    expect(await water(a)).toHaveLength(1)
  })
})
