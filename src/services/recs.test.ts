import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { openDb } from '../data/db.ts'
import { libraryId } from '../data/library.ts'
import { watch } from '../data/watch.ts'
import * as repo from '../data/repo.ts'
import { currentRecs, refreshAll } from './coachData.ts'

it('the live list shows a decision as soon as it is made', async () => {
  const db = openDb('recs')
  const w = await repo.startWorkout(db, {})
  const we = await repo.addExercise(db, w.id, libraryId('bench-press'))
  for (const s of await repo.setsOf(db, we.id)) await repo.updateSet(db, s.id, { weight_kg: 60, reps: 10, completed_at: repo.stamp() })
  await repo.finishWorkout(db, w.id)
  const seen: string[][] = []
  const stop = watch(db, currentRecs, (r) => seen.push(r.map((x) => x.status)), () => {})
  await refreshAll(db)
  await new Promise((r) => setTimeout(r, 50))
  await repo.decideRecommendation(db, (await currentRecs(db))[0].id, 'accepted')
  await new Promise((r) => setTimeout(r, 50))
  stop()
  expect(seen.at(-1)).toEqual(['accepted'])
})
