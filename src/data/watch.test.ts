import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { openDb } from './db.ts'
import * as repo from './repo.ts'
import { watch } from './watch.ts'

const settle = () => new Promise((r) => setTimeout(r, 40))

it('reruns when a table read deep inside nested functions changes', async () => {
  const db = openDb('watch-1'), seen: number[] = []
  const inner = async (d: typeof db) => (await Promise.all([repo.exposures(d), d.workouts.toArray()])).length
  const outer = async (d: typeof db) => { await inner(d); await inner(d); return d.table('water_entries').count() }
  const stop = watch(db, outer, (n) => seen.push(n), () => {})
  await settle()
  await repo.addWater(db, 250, '2026-01-01')
  await settle()
  stop()
  await repo.addWater(db, 250, '2026-01-01')
  await settle()
  expect(seen).toEqual([0, 1])
})
it('does not rerun for tables it never read, and never misses a change made while it runs', async () => {
  const db = openDb('watch-2')
  let runs = 0, seen = -1
  const stop = watch(db, async (d) => { runs++; const n = await d.water_entries.count(); await settle(); return n }, (n) => { seen = n }, () => {})
  await new Promise((r) => setTimeout(r, 10))
  await repo.addWater(db, 250, '2026-01-01')
  await settle(); await settle(); await settle()
  expect(seen).toBe(1)
  const before = runs
  await repo.logBody(db, { kind: 'weight', value: 80, date: '2026-01-01' })
  await settle()
  expect(runs).toBe(before)
  stop()
})
it('reports a failing query', async () => {
  const errors: unknown[] = []
  watch(openDb('watch-3'), async () => { throw new Error('no') }, () => {}, (e) => errors.push(e))
  await settle()
  expect(errors).toHaveLength(1)
})
