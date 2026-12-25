import type { ForgeDB } from './db.ts'
import type { Draft } from './schema.ts'
import { now, patch } from './write.ts'

// The database commits a moment after a keystroke. localStorage is written immediately, so a number typed
// just before iOS closes the app is noted here first and put back the next time the app opens.
const keys = (prefix: string) => {
  try { return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith(prefix)).sort() } catch { return [] }
}

export async function typed(db: ForgeDB, setId: string, p: Draft<'workout_sets'>) {
  const mine = `${db.name}/typed/${setId}/`, key = mine + now()
  try { localStorage.setItem(key, JSON.stringify(p)) } catch { /* storage is off or full: the database is still written */ }
  const row = await patch(db, 'workout_sets', setId, p)
  for (const k of keys(mine)) if (k <= key) localStorage.removeItem(k)
  return row
}

export async function restoreTyped(db: ForgeDB) {
  const prefix = `${db.name}/typed/`
  for (const k of keys(prefix)) {
    try {
      const id = k.slice(prefix.length).split('/')[0], p = JSON.parse(localStorage.getItem(k)!)
      const row = await db.workout_sets.get(id)
      if (row && !row.deleted_at) await patch(db, 'workout_sets', id, p)
    } catch (e) { console.error('Could not restore a typed value', e) }
    localStorage.removeItem(k)
  }
}
