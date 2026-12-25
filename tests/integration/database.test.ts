import { beforeAll, describe, expect, it } from 'vitest'
import { LIBRARY, libraryId } from '../../src/data/library.ts'
import { newClient, newUser, pull, push, sql, type Change } from './env.ts'

const id = () => crypto.randomUUID()
const t = (min: number) => new Date(Date.UTC(2026, 0, 5, 10, min)).toISOString()
type U = Awaited<ReturnType<typeof newUser>>

function exercise(over = {}): Change {
  return { table: 'exercises', row: { id: libraryId('bench-press'), library_id: libraryId('bench-press'), name: 'Bench Press', muscle: 'chest', secondary_muscles: ['triceps'], equipment: 'barbell', movement: 'push', load_convention: 'barbell_total', tracking: 'reps', updated_at: t(0), ...over } }
}
function workoutOp(w: string, we: string, sets: Record<string, unknown>[], over = {}): Change[] {
  return [
    { table: 'workouts', row: { id: w, name: 'Push', status: 'completed', started_at: t(0), ended_at: t(50), local_date: '2026-01-05', updated_at: t(50), ...over } },
    { table: 'workout_exercises', row: { id: we, workout_id: w, exercise_id: libraryId('bench-press'), exercise_name: 'Bench Press', muscle: 'chest', secondary_muscles: [], position: 0, updated_at: t(1) } },
    ...sets.map((s, i) => ({ table: 'workout_sets', row: { id: id(), workout_exercise_id: we, position: i, set_type: 'working', load_convention: 'barbell_total', weight_kg: 61.235, reps: 10, completed_at: t(5 + i), updated_at: t(5 + i), ...s } })),
  ]
}

describe('catalogue', () => {
  it('ships the same exercise library in the database and in the app', async () => {
    const rows = await sql('select id, slug, name, muscle, secondary_muscles, equipment, movement, load_convention, tracking, aliases, variation_of, rep_min, rep_max, rest_seconds from exercise_library order by slug')
    expect(rows).toEqual([...LIBRARY].sort((a, b) => (a.slug < b.slug ? -1 : 1)))
  })
})

describe('access control', () => {
  let a: U, b: U
  beforeAll(async () => { [a, b] = await Promise.all([newUser(), newUser()]) })

  it('has row-level security on every table in the public schema', async () => {
    const rows = await sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(rows).toEqual([])
  })
  it("hides one user's rows from another and from signed-out visitors", async () => {
    await push(a.client, { changes: [exercise()] })
    expect((await a.client.from('exercises').select('*')).data).toHaveLength(1)
    expect((await b.client.from('exercises').select('*')).data).toEqual([])
    expect((await pull(b.client)).rows).toEqual([])
    const anon = await newClient().from('exercises').select('*')
    expect(anon.data ?? []).toEqual([])
    expect((await newClient().rpc('sync_pull', { since: 0, lim: 10 })).error).toBeTruthy()
  })
  it('stores a pushed row under the signed-in user even when the row claims another owner', async () => {
    const wid = id()
    await push(b.client, { changes: [{ table: 'water_entries', row: { id: wid, user_id: a.uid, local_date: '2026-01-05', ml: 250, logged_at: t(0), updated_at: t(0) } }] })
    expect(await sql('select user_id from water_entries where id = $1', [wid])).toEqual([{ user_id: b.uid }])
  })
  it('refuses a direct write into another account and refuses hard deletes', async () => {
    const w = await b.client.from('water_entries').insert({ id: id(), user_id: a.uid, local_date: '2026-01-05', ml: 1, logged_at: t(0) })
    expect(w.error).toBeTruthy()
    const d = await a.client.from('exercises').delete().eq('id', libraryId('bench-press'))
    expect(d.error?.code).toBe('42501')
  })
  it("cannot attach a set to another user's workout", async () => {
    const w = id(), we = id()
    await push(a.client, { changes: [exercise(), ...workoutOp(w, we, [])] })
    const [r] = await push(b.client, { changes: [{ table: 'workout_sets', row: { id: id(), workout_exercise_id: we, position: 0, set_type: 'working', load_convention: 'barbell_total', updated_at: t(0) } }] })
    expect(r.status).toBe('rejected')
  })
})

describe('writes', () => {
  let u: U
  beforeAll(async () => { u = await newUser() })

  it('applies an operation once however often it is retried', async () => {
    const op = { op_id: id(), changes: [exercise(), ...workoutOp(id(), id(), [{}, {}, { reps: 9 }])] }
    expect((await push(u.client, op))[0].status).toBe('applied')
    expect((await push(u.client, op))[0].status).toBe('duplicate')
    const n = await sql('select count(*)::int n from workout_sets where user_id = $1', [u.uid])
    expect(n[0].n).toBe(3)
  })
  it('does not duplicate when the same rows arrive under a new operation id', async () => {
    const changes = workoutOp(id(), id(), [{}])
    await push(u.client, { changes })
    await push(u.client, { changes })
    expect(await sql('select 1 from workout_sets where id = $1', [changes[2].row.id])).toHaveLength(1)
  })
  it('rolls back the whole operation when one row is invalid, and still applies the others', async () => {
    const w = id(), okId = id()
    const [bad, good] = await push(u.client,
      { changes: workoutOp(w, id(), [{}, { weight_kg: -5 }]) },
      { changes: [{ table: 'water_entries', row: { id: okId, local_date: '2026-01-05', ml: 300, logged_at: t(0), updated_at: t(0) } }] })
    expect(bad.status).toBe('rejected')
    expect(bad.error).toMatch(/weight_kg/)
    expect(good.status).toBe('applied')
    expect(await sql('select 1 from workouts where id = $1', [w])).toEqual([])
  })
  it.each([
    ['negative weight', { weight_kg: -1 }], ['negative reps', { reps: -1 }], ['fractional reps', { reps: 2.5 }],
    ['unknown set type', { set_type: 'nope' }], ['RPE above 10', { rpe: 11 }], ['completed without reps or time', { reps: null }],
  ])('rejects a set with %s', async (_n, set) => {
    expect((await push(u.client, { changes: workoutOp(id(), id(), [set]) }))[0].status).toBe('rejected')
  })
  it('rejects an exercise entry that points at no exercise', async () => {
    const c = workoutOp(id(), id(), [])
    c[1].row.exercise_id = id()
    expect((await push(u.client, { changes: c }))[0].status).toBe('rejected')
  })
  it('rejects a table outside the allow list', async () => {
    expect((await push(u.client, { changes: [{ table: 'sync_ops', row: { id: id() } }] }))[0].status).toBe('rejected')
    expect((await push(u.client, { changes: [{ table: 'users', row: { id: id() } }] }))[0].status).toBe('rejected')
  })
})

describe('conflicts', () => {
  it('keeps the newest edit and preserves the losing version', async () => {
    const u = await newUser()
    const row = (ml: number, min: number) => ({ id: '00000000-0000-4000-8000-000000000001', local_date: '2026-01-05', ml, logged_at: t(0), updated_at: t(min) })
    const [first] = await push(u.client, { changes: [{ table: 'water_entries', row: row(100, 0) }] })
    const base_rev = first.revs![0].rev
    await push(u.client, { changes: [{ table: 'water_entries', row: row(200, 10), base_rev }] }) // device A, based on what it saw
    await push(u.client, { changes: [{ table: 'water_entries', row: row(300, 5), base_rev }] }) // device B, older edit, stale base
    expect((await u.client.from('water_entries').select('ml')).data).toEqual([{ ml: 200 }])
    expect((await u.client.from('sync_conflicts').select('losing_row')).data![0].losing_row.ml).toBe(300)
    await push(u.client, { changes: [{ table: 'water_entries', row: row(400, 20), base_rev }] }) // device B, newer edit, stale base
    expect((await u.client.from('water_entries').select('ml')).data).toEqual([{ ml: 400 }])
    const kept = (await u.client.from('sync_conflicts').select('losing_row')).data!.map((c) => c.losing_row.ml)
    expect(kept.sort()).toEqual([200, 300])
  })
  it('does not let a device with a fast clock win forever', async () => {
    const u = await newUser()
    const wid = id()
    await push(u.client, { changes: [{ table: 'water_entries', row: { id: wid, local_date: '2026-01-05', ml: 1, logged_at: t(0), updated_at: '2099-01-01T00:00:00Z' } }] })
    const [r] = await sql('select updated_at <= now() ok from water_entries where id = $1', [wid])
    expect(r.ok).toBe(true)
  })
})

describe('pull', () => {
  it('pages through every change exactly once', async () => {
    const u = await newUser()
    const ids = Array.from({ length: 25 }, id)
    await push(u.client, ...ids.map((i) => ({ changes: [{ table: 'water_entries', row: { id: i, local_date: '2026-01-05', ml: 10, logged_at: t(0), updated_at: t(0) } }] })))
    const seen: string[] = []
    let since = 0, more = true
    while (more) { const p = await pull(u.client, since, 10); seen.push(...p.rows.map((r) => r.row.id)); since = p.cursor; more = p.more }
    expect(seen.sort()).toEqual([...ids].sort())
    expect((await pull(u.client, since)).rows).toEqual([])
  })
  it('never skips a change when two devices push at once', async () => {
    const u = await newUser()
    const mk = () => ({ changes: [{ table: 'water_entries', row: { id: id(), local_date: '2026-01-05', ml: 10, logged_at: t(0), updated_at: t(0) } }] })
    const seen = new Set<string>()
    let since = 0, done = false
    const reader = (async () => { while (!done) { const p = await pull(u.client, since); p.rows.forEach((r) => seen.add(r.row.id)); since = p.cursor } })()
    await Promise.all(Array.from({ length: 20 }, () => push(u.client, mk(), mk())))
    done = true
    await reader
    ;(await pull(u.client, since)).rows.forEach((r) => seen.add(r.row.id))
    expect(seen.size).toBe(40)
  })
})

describe('history protection', () => {
  it('keeps completed workouts unchanged when a template, exercise name or library entry changes', async () => {
    const u = await newUser()
    const tpl = id(), w = id(), we = id()
    await push(u.client, { changes: [exercise(),
      { table: 'workout_templates', row: { id: tpl, name: 'Push day', position: 0, updated_at: t(0) } },
      ...workoutOp(w, we, [{}, {}], { template_id: tpl })] })
    const before = await sql('select * from exercise_history where user_id = $1 order by set_position', [u.uid])
    expect(before).toHaveLength(2)
    await push(u.client,
      { changes: [{ table: 'workout_templates', row: { id: tpl, name: 'Renamed', position: 0, deleted_at: t(9), updated_at: t(9) } }] },
      { changes: [exercise({ name: 'Flat bench', archived_at: t(9), deleted_at: t(9), updated_at: t(9) })] })
    expect(await sql('select * from exercise_history where user_id = $1 order by set_position', [u.uid])).toEqual(before)
  })
  it('derives personal records from completed working sets only', async () => {
    const u = await newUser()
    await push(u.client, { changes: [exercise(), ...workoutOp(id(), id(), [{ set_type: 'warmup', weight_kg: 200, reps: 1 }, { weight_kg: 60, reps: 10 }, { weight_kg: 80, reps: 3 }])] })
    const { data } = await u.client.from('personal_records').select('heaviest_kg, best_e1rm_kg')
    expect(data![0].heaviest_kg).toBe(80)
    expect(data![0].best_e1rm_kg).toBeCloseTo(88, 5) // 80 * (1 + 3/30); 60x10 gives 80
  })
})

describe('account', () => {
  it('deletes the signed-in account and all of its rows, and nobody else', async () => {
    const [a, b] = await Promise.all([newUser(), newUser()])
    for (const u of [a, b]) await push(u.client, { changes: [exercise(), ...workoutOp(id(), id(), [{}])] })
    expect((await a.client.rpc('delete_account')).error).toBeNull()
    expect(await sql('select 1 from auth.users where id = $1', [a.uid])).toEqual([])
    expect(await sql('select 1 from workout_sets where user_id = $1', [a.uid])).toEqual([])
    expect(await sql('select 1 from workout_sets where user_id = $1', [b.uid])).toHaveLength(1)
  })
  it('keeps progress photos private to their owner', async () => {
    const [a, b] = await Promise.all([newUser(), newUser()])
    const path = `${a.uid}/p.jpg`
    const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })
    expect((await a.client.storage.from('progress-photos').upload(path, file)).error).toBeNull()
    expect((await a.client.storage.from('progress-photos').download(path)).error).toBeNull()
    expect((await b.client.storage.from('progress-photos').download(path)).error).toBeTruthy()
    expect((await b.client.storage.from('progress-photos').upload(`${a.uid}/x.jpg`, file)).error).toBeTruthy()
    const open = await fetch(`http://127.0.0.1:54321/storage/v1/object/public/progress-photos/${path}`)
    expect(open.ok).toBe(false)
  })
})

describe('verified foods', () => {
  it('accepts official USDA values, and refuses the verified mark on anything else', async () => {
    const u = await newUser()
    const food = (source: string): Change => ({ table: 'foods', row: { id: id(), name: 'Banana, raw', source, verification: 'verified', basis: 'per_100g', kcal: 97, updated_at: t(0) } })
    expect((await push(u.client, { changes: [food('usda')] }))[0]!.status).toBe('applied')
    expect((await push(u.client, { changes: [food('open_food_facts')] }))[0]!.status).not.toBe('applied')
    expect((await pull(u.client)).rows.filter((r) => r.table === 'foods')).toHaveLength(1)
  })
})
