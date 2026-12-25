import Dexie from 'dexie'
import type { ForgeDB } from './db.ts'

/**
 * Runs a query again whenever a table it reads changes, in this tab or another.
 * Dexie's own liveQuery loses track of reads inside deeply nested async functions, which left stale numbers on screen,
 * so the tables are recorded here explicitly.
 */
export function watch<T>(db: ForgeDB, query: (db: ForgeDB) => Promise<T>, next: (value: T) => void, fail: (error: unknown) => void): () => void {
  const read = new Set<string>()
  const tables = new Set(db.tables.map((t) => t.name))
  const recording = new Proxy(db, {
    get(target, name: string) {
      if (tables.has(name)) read.add(name)
      if (name === 'table') return (t: string) => { read.add(t); return target.table(t) }
      if (name === 'transaction' || name === 'tables') for (const t of tables) read.add(t)
      const value = Reflect.get(target, name)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  let running = false, again = false, stopped = false
  const run = async () => {
    if (running) { again = true; return }
    running = true
    do {
      again = false
      try { const value = await query(recording); if (!stopped && !again) next(value) } catch (e) { if (!stopped) fail(e) }
    } while (again && !stopped)
    running = false
  }
  const prefix = `idb://${db.name}/`
  const changed = (parts: object) => { if (Object.keys(parts).some((k) => k.startsWith(prefix) && read.has(k.slice(prefix.length).split('/')[0]))) void run() }
  Dexie.on('storagemutated', changed)
  void run()
  return () => { stopped = true; Dexie.on.storagemutated.unsubscribe(changed) }
}
