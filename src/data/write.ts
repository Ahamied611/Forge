import type { Change, ForgeDB } from './db.ts'
import { schemas, TABLES, type Draft, type Row, type TableName } from './schema.ts'

export type DraftChange = { [T in TableName]: { table: T; row: Draft<T> } }[TableName]

let lastTick = 0
/** The current time, always later than the previous call, so quick edits keep their order. */
export const now = () => new Date((lastTick = Math.max(Date.now(), lastTick + 1))).toISOString()

/** One spelling per moment, so a row looks the same before and after a trip to the server. */
export function normalizeTimes<R extends object>(row: R): R {
  const out: any = { ...row }
  for (const [k, v] of Object.entries(out)) if (k.endsWith('_at') && typeof v === 'string' && !Number.isNaN(Date.parse(v))) out[k] = new Date(v).toISOString().replace('.000Z', 'Z')
  return out
}

/** Every table in one transaction: a multi-row edit is saved completely or not at all. */
export const atomically = <R>(db: ForgeDB, fn: () => Promise<R>): Promise<R> => db.transaction('rw', db.tables, fn)

/** The only way user data changes: check the rows, save them and queue them for the server together. */
export function write(db: ForgeDB, drafts: DraftChange[], { keepTimes = false } = {}): Promise<Row<any>[]> {
  return atomically(db, async () => {
    const time = now()
    const changes: Change[] = []
    for (const { table, row } of drafts) {
      const old = row.id ? await db.table(table).get(row.id) : undefined
      const full = { created_at: old?.created_at ?? time, ...row, id: row.id ?? crypto.randomUUID(), rev: old?.rev ?? 0, updated_at: keepTimes ? row.updated_at ?? time : time }
      const parsed = schemas[table].safeParse(full)
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; '))
      changes.push({ table, row: normalizeTimes(parsed.data) as any })
    }
    for (const c of changes) await db.table(c.table).put(c.row)
    await db.outbox.add({ op_id: crypto.randomUUID(), changes, error: null })
    return changes.map((c) => c.row)
  })
}

export async function save<T extends TableName>(db: ForgeDB, table: T, row: Draft<T>): Promise<Row<T>> {
  return (await write(db, [{ table, row } as DraftChange]))[0] as Row<T>
}

export function patch<T extends TableName>(db: ForgeDB, table: T, id: string, changes: Draft<T>): Promise<Row<T>> {
  return atomically(db, async () => {
    const old = await db.table(table).get(id)
    if (!old) throw new Error(`Nothing to change: ${table} ${id} was not found`)
    return save(db, table, { ...old, ...changes, id })
  })
}

/** Marks a row as removed. It stays on record and can be recovered. */
export const remove = (db: ForgeDB, table: TableName, id: string) => patch(db, table, id, { deleted_at: now() })
export { TABLES }
