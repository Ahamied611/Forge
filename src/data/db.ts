import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Row, TableName } from './schema.ts'
import { restoreTyped } from './typed.ts'

export interface Change<T extends TableName = TableName> { table: T; row: Row<T> }
/** One all-or-nothing edit waiting to reach the server. A non-null error means the server refused it. */
export interface QueuedOp { seq: number; op_id: string; changes: Change[]; error: string | null }

export type ForgeDB = Dexie & { [T in TableName]: Table<Row<T>, string> } & {
  outbox: EntityTable<QueuedOp, 'seq'>
  meta: Table<{ key: string; value: any }, string>
  photo_blobs: Table<{ id: string; blob: Blob }, string>
}

const INDEXES: Record<TableName, string> = {
  profiles: 'id', preferences: 'id', nutrition_goals: 'id, effective_from', goals: 'id', exercises: 'id', programs: 'id',
  workout_templates: 'id, program_id', template_exercises: 'id, template_id', workouts: 'id, status, started_at', workout_exercises: 'id, workout_id, exercise_id',
  workout_sets: 'id, workout_exercise_id', foods: 'id, barcode', recipes: 'id', recipe_ingredients: 'id, recipe_id', diary_entries: 'id, local_date, logged_at',
  water_entries: 'id, local_date', body_entries: 'id, kind', progress_photos: 'id, local_date', checkins: 'id, local_date', recommendations: 'id, exercise_id', coach_messages: 'id, conversation_id',
}

export function openDb(name: string): ForgeDB {
  const db = new Dexie(name, { cache: 'disabled' }) as ForgeDB
  // Never edit a released version; add the next one, so data on phones is upgraded instead of lost.
  db.version(1).stores({ ...INDEXES, outbox: '++seq', meta: 'key', photo_blobs: 'id' })
  db.on('ready', () => restoreTyped(db), true) // everything else waits, so no screen shows the older value
  return db
}
