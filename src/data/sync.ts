import type { SupabaseClient } from '@supabase/supabase-js'
import type { ForgeDB, QueuedOp } from './db.ts'
import type { TableName } from './schema.ts'
import { atomically, normalizeTimes } from './write.ts'

interface PushOp { op_id: string; changes: { table: string; row: object; base_rev: number }[] }
interface PushResult { op_id: string; status: 'applied' | 'duplicate' | 'rejected'; error?: string; revs?: { table: TableName; id: string; rev: number; row?: any }[] }
interface PullResult { rows: { table: TableName; row: any }[]; cursor: number; more: boolean }
export interface Remote { push(ops: PushOp[]): Promise<PushResult[]>; pull(since: number): Promise<PullResult> }

export function supabaseRemote(client: SupabaseClient): Remote {
  const call = async (fn: string, args: object) => { const { data, error } = await client.rpc(fn, args); if (error) throw error; return data }
  return { push: (ops) => call('sync_push', { ops }), pull: (since) => call('sync_pull', { since, lim: 500 }) }
}

const MAX_CHANGES_PER_CALL = 400
const waiting = (db: ForgeDB) => db.outbox.orderBy('seq').filter((o) => o.error === null)
const key = (table: string, id: string) => `${table}/${id}`
const queuedRows = async (db: ForgeDB) => new Set((await db.outbox.toArray()).flatMap((o) => o.changes.map((c) => key(c.table, c.row.id))))

async function pushAll(db: ForgeDB, remote: Remote) {
  for (;;) {
    const batch: QueuedOp[] = []
    let size = 0
    for (const op of await waiting(db).limit(100).toArray()) {
      if (batch.length && size + op.changes.length > MAX_CHANGES_PER_CALL) break
      batch.push(op); size += op.changes.length
    }
    if (!batch.length) return
    const payload = await Promise.all(batch.map(async (op) => ({
      op_id: op.op_id,
      changes: await Promise.all(op.changes.map(async ({ table, row: { rev: _rev, ...row } }) => ({ table, row, base_rev: (await db.table(table).get(row.id))?.rev ?? 0 }))),
    })))
    const results = new Map((await remote.push(payload)).map((r) => [r.op_id, r]))
    await atomically(db, async () => {
      for (const op of batch) {
        const r = results.get(op.op_id)
        if (!r) throw new Error('The server did not confirm every change')
        if (r.status === 'rejected') await db.outbox.update(op.seq, { error: r.error ?? 'refused' })
        else await db.outbox.delete(op.seq)
      }
      const queued = await queuedRows(db)
      for (const op of batch) for (const v of results.get(op.op_id)!.revs ?? []) {
        if (v.row && !queued.has(key(v.table, v.id))) await db.table(v.table).put(normalizeTimes(v.row)) // another device's newer edit won
        else await db.table(v.table).update(v.id, { rev: v.rev })
      }
    })
  }
}

async function pullAll(db: ForgeDB, remote: Remote) {
  for (let more = true; more;) {
    const page = await remote.pull((await db.meta.get('cursor'))?.value ?? 0)
    await atomically(db, async () => {
      const queued = await queuedRows(db)
      // Rows with unsent local edits are settled by the next push, not overwritten here.
      for (const { table, row } of page.rows) if (!queued.has(key(table, row.id))) await db.table(table).put(normalizeTimes(row))
      await db.meta.put({ key: 'cursor', value: page.cursor })
    })
    more = page.more
  }
}

const running = new WeakMap<ForgeDB, Promise<void>>()
/** Sends queued edits, then fetches everyone else's. Safe to call at any time and to retry after any failure. */
export function sync(db: ForgeDB, remote: Remote): Promise<void> {
  const current = running.get(db)
  if (current) return current
  const run = (async () => {
    await pushAll(db, remote)
    await pullAll(db, remote)
    await db.meta.put({ key: 'synced_at', value: new Date().toISOString() })
  })().finally(() => running.delete(db))
  running.set(db, run)
  return run
}

export async function syncState(db: ForgeDB) {
  const ops = await db.outbox.toArray()
  return { pending: ops.filter((o) => o.error === null).length, refused: ops.filter((o) => o.error !== null).length, syncedAt: ((await db.meta.get('synced_at'))?.value ?? null) as string | null }
}
