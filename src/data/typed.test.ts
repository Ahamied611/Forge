import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from './db.ts'
import { libraryId } from './library.ts'
import * as repo from './repo.ts'

let db: ForgeDB, name: string, set: string, disk: Map<string, string>
beforeEach(async () => {
  disk = new Map()
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k), key: (i: number) => [...disk.keys()][i] ?? null, get length() { return disk.size } })
  name = `t-${crypto.randomUUID()}`; db = openDb(name)
  const w = await repo.startWorkout(db, {})
  const we = await repo.addExercise(db, w.id, libraryId('bench-press'))
  set = (await repo.setsOf(db, we.id))[0].id
})
const row = async () => (await db.workout_sets.get(set))!
/** Closes the app before the database has finished, keeping only what was already on disk. */
async function killDuring(...edits: Parameters<typeof repo.updateSet>[2][]) {
  const pending = edits.map((p) => repo.updateSet(db, set, p).catch(() => {}))
  db.close()
  const kept = new Map(disk)
  await Promise.all(pending)
  disk = kept; db = openDb(name)
}

it('keeps numbers typed in the instant before the app is closed', async () => {
  await killDuring({ reps: 1 }, { reps: 12 }, { weight_kg: 100 })
  expect(await row()).toMatchObject({ reps: 12, weight_kg: 100 })
  expect(disk.size).toBe(0)
  expect((await db.outbox.toArray()).at(-1)!.changes[0].row).toMatchObject({ reps: 12, weight_kg: 100 })
})
it('leaves nothing behind once a value is saved, and never replays an old one over it', async () => {
  await repo.updateSet(db, set, { reps: 5 })
  expect(disk.size).toBe(0)
  await killDuring({ reps: 6 })
  await repo.updateSet(db, set, { reps: 7 })
  db.close(); db = openDb(name)
  expect((await row()).reps).toBe(7)
})
it('does not bring back a deleted set, and one bad entry does not block opening', async () => {
  await repo.deleteSet(db, set)
  disk.set(`${name}/typed/${set}/2026-01-01T00:00:00.000Z`, '{"reps":9}')
  disk.set(`${name}/typed/${set}/2026-01-01T00:00:01.000Z`, 'not json')
  db.close(); db = openDb(name)
  expect(await row()).toMatchObject({ reps: null }); expect((await row()).deleted_at).not.toBeNull()
  expect(disk.size).toBe(0)
})
it('never replays into another account', async () => {
  await killDuring({ reps: 8 })
  const other = openDb(`${name}-other`)
  expect(await other.workout_sets.count()).toBe(0)
  expect(disk.size).toBe(1)
  expect((await row()).reps).toBe(8)
})
