import { displayWeight, round } from '../domain/units.ts'
import type { ForgeDB } from './db.ts'
import * as repo from './repo.ts'
import { TABLES, type Row, type TableName } from './schema.ts'
import { sync, type Remote } from './sync.ts'
import { atomically, write, type DraftChange } from './write.ts'

const FORMAT = 'forge-backup'
export interface Backup { format: typeof FORMAT; version: 1; exported_at: string; tables: Record<TableName, any[]> }

export async function exportJson(db: ForgeDB): Promise<Backup> {
  return db.transaction('r', db.tables, async () => {
    const tables: any = {}
    for (const t of TABLES) tables[t] = await db.table(t).toArray()
    return { format: FORMAT, version: 1, exported_at: new Date().toISOString(), tables }
  })
}

const CHUNK = 200
/** Adds what is missing and updates what is older. Newer edits on this device are kept. */
export async function importJson(db: ForgeDB, data: unknown, { onlyMissing = false } = {}): Promise<number> {
  const b = data as Backup
  if (b?.format !== FORMAT || b.version !== 1 || typeof b.tables !== 'object') throw new Error('This file is not a FORGE backup')
  return atomically(db, async () => {
    const changes: DraftChange[] = []
    for (const table of TABLES) for (const row of b.tables[table] ?? []) {
      const own = await db.table(table).get(row.id)
      if (!own || (!onlyMissing && Date.parse(own.updated_at) < Date.parse(row.updated_at))) changes.push({ table, row })
    }
    for (let i = 0; i < changes.length; i += CHUNK) await write(db, changes.slice(i, i + CHUNK), { keepTimes: true })
    return changes.length
  })
}

/** Moves what was recorded without an account into the account. The account's own rows always win, so an empty new profile cannot replace a real one. */
export async function adoptLocal(local: ForgeDB, account: ForgeDB, remote: Remote) {
  await sync(account, remote)
  await importJson(account, await exportJson(local), { onlyMissing: true })
  await account.photo_blobs.bulkPut(await local.photo_blobs.toArray())
  await sync(account, remote)
}

/** Quotes what CSV needs, and stops spreadsheets from running text as a formula. */
function cell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
const csv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')

export async function exportCsv(db: ForgeDB, what: 'workouts' | 'nutrition' | 'body'): Promise<string> {
  if (what === 'nutrition') {
    const rows = (await db.diary_entries.orderBy('local_date').toArray()).filter((e) => !e.deleted_at)
    const cols = ['quantity', 'unit', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'sat_fat_g', 'fiber_g', 'source'] as const
    return csv(['date', 'meal', 'food', 'brand', ...cols, 'data_quality'], rows.map((e) => [e.local_date, e.meal, e.name, e.brand, ...cols.map((c) => e[c]), e.verification]))
  }
  if (what === 'body') return csv(['date', 'measurement', 'value', 'unit', 'value_lb_or_in', 'note'], (await repo.bodyEntries(db)).map((e) => {
    const unit = e.kind === 'weight' ? 'kg' : e.kind === 'body_fat' ? '%' : 'cm'
    return [e.local_date, e.label ?? e.kind, e.value, unit, unit === 'kg' ? displayWeight(e.value, 'lb') : unit === 'cm' ? round(e.value / 2.54, 2) : null, e.note]
  }))
  const names = new Map((await db.workouts.toArray()).map((w) => [w.id, w]))
  return csv(['date', 'workout', 'exercise', 'set', 'set_type', 'load', 'weight_lb', 'weight_kg', 'reps', 'duration_seconds', 'rpe', 'rir', 'set_notes', 'workout_notes'],
    (await repo.exposures(db)).flatMap((e) => (e.sets as Row<'workout_sets'>[]).map((s, i) => [e.date, names.get(e.workoutId)!.name, e.exerciseName, i + 1, s.set_type, s.load_convention,
      s.weight_kg === null ? null : displayWeight(s.weight_kg, 'lb'), s.weight_kg === null ? null : round(s.weight_kg, 3), s.reps, s.duration_seconds, s.rpe, s.rir, s.notes, names.get(e.workoutId)!.notes])))
}
