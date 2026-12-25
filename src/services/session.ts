import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { adoptLocal } from '../data/backup.ts'
import { openDb, type ForgeDB } from '../data/db.ts'
import { supabaseRemote, sync, syncState } from '../data/sync.ts'
import { uploadPhotos } from './photos.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const PREVIEW = import.meta.env.MODE === 'preview'
/** Null when this build has no cloud project configured. Everything then stays on the device. */
export const cloud: SupabaseClient | null = !PREVIEW && url && key ? createClient(url, key) : null

const UID = 'forge:uid'
export const savedUid = () => { try { return localStorage.getItem(UID) } catch { return null } }
/** Each account has its own database on the device, so signing out or switching never mixes records. */
export const dbName = (uid: string | null) => `forge-${uid ?? 'local'}`

export async function syncNow(db: ForgeDB) {
  if (!cloud) return
  await sync(db, supabaseRemote(cloud))
  await uploadPhotos(db, cloud)
}

export async function signIn(mode: 'in' | 'up', email: string, password: string, local: ForgeDB): Promise<{ uid: string } | { confirmEmail: true }> {
  const { data, error } = mode === 'up' ? await cloud!.auth.signUp({ email, password }) : await cloud!.auth.signInWithPassword({ email, password })
  if (error) throw error
  if (!data.session || !data.user) return { confirmEmail: true }
  const uid = data.user.id
  const account = openDb(dbName(uid))
  try { await adoptLocal(local, account, supabaseRemote(cloud!)) } catch (e) { await cloud!.auth.signOut({ scope: 'local' }); throw e } finally { account.close() }
  localStorage.setItem(UID, uid)
  local.close()
  await Dexie.delete(local.name) // everything in it is now in the account
  return { uid }
}

export async function signOut(db: ForgeDB) {
  const { pending, refused } = await syncState(db)
  await cloud!.auth.signOut({ scope: 'local' })
  localStorage.removeItem(UID)
  db.close()
  if (!pending && !refused) await Dexie.delete(db.name) // unsent work stays on the device until the next sign-in
}

export async function deleteAccount(db: ForgeDB, uid: string) {
  const files = await db.progress_photos.toArray()
  const uploaded = files.filter((p) => p.uploaded_at).map((p) => `${uid}/${p.storage_path}`)
  if (uploaded.length) { const { error } = await cloud!.storage.from('progress-photos').remove(uploaded); if (error) throw error }
  const { error } = await cloud!.rpc('delete_account')
  if (error) throw error
  await cloud!.auth.signOut({ scope: 'local' })
  localStorage.removeItem(UID)
  db.close()
  await Dexie.delete(db.name)
}
