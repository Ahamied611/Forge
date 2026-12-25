import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import pg from 'pg'

// The published demo keys of `supabase start`. They only work against a local stack.
export const API_URL = 'http://127.0.0.1:54321'
export const DB_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
export const PUBLISHABLE_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'

// Tests must never reach a hosted project, whatever the shell has set.
const configured = process.env.VITE_SUPABASE_URL
if (configured && !/127\.0\.0\.1|localhost/.test(configured)) throw new Error(`Refusing to run integration tests with VITE_SUPABASE_URL=${configured}`)

export const newClient = () => createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false } })

export async function newUser(): Promise<{ client: SupabaseClient; uid: string; email: string; password: string }> {
  const client = newClient()
  const email = `test-${crypto.randomUUID()}@example.test`
  const password = 'correct-horse-battery'
  const { data, error } = await client.auth.signUp({ email, password })
  if (error) throw error
  return { client, uid: data.user!.id, email, password }
}

export async function sql<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client(DB_URL)
  await c.connect()
  try { return (await c.query<T>(text, params)).rows } finally { await c.end() }
}

export interface Change { table: string; row: Record<string, unknown>; base_rev?: number }
export async function push(client: SupabaseClient, ...ops: { op_id?: string; changes: Change[] }[]) {
  const { data, error } = await client.rpc('sync_push', { ops: ops.map((o) => ({ op_id: o.op_id ?? crypto.randomUUID(), changes: o.changes })) })
  if (error) throw error
  return data as { op_id: string; status: string; error?: string; revs?: { table: string; id: string; rev: number }[] }[]
}
export async function pull(client: SupabaseClient, since = 0, lim = 1000) {
  const { data, error } = await client.rpc('sync_pull', { since, lim })
  if (error) throw error
  return data as { rows: { table: string; row: any }[]; cursor: number; more: boolean }
}
