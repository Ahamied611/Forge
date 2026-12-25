import type { SupabaseClient } from '@supabase/supabase-js'
import type { ForgeDB } from '../data/db.ts'
import { now, patch, save } from '../data/write.ts'

const MAX_SIDE = 1600
/** Shrinks the photo and re-encodes it, which also strips location and other camera details. */
async function prepare(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file)
  const k = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * k); canvas.height = Math.round(image.height * k)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('That photo could not be read'))), 'image/jpeg', 0.85))
}

export async function addPhoto(db: ForgeDB, file: Blob, date: string) {
  const blob = await prepare(file)
  const id = crypto.randomUUID()
  await db.photo_blobs.put({ id, blob })
  await save(db, 'progress_photos', { id, local_date: date, storage_path: `${id}.jpg` })
}

export async function uploadPhotos(db: ForgeDB, client: SupabaseClient) {
  const { data } = await client.auth.getSession()
  const uid = data.session?.user.id
  if (!uid) return
  for (const p of await db.progress_photos.filter((x) => !x.uploaded_at && !x.deleted_at).toArray()) {
    const local = await db.photo_blobs.get(p.id)
    if (!local) continue
    const { error } = await client.storage.from('progress-photos').upload(`${uid}/${p.storage_path}`, local.blob, { upsert: true, contentType: 'image/jpeg' })
    if (error) throw error
    await patch(db, 'progress_photos', p.id, { uploaded_at: now() })
  }
}

/** From this device, or downloaded once from the private folder. */
export async function photoBlob(db: ForgeDB, client: SupabaseClient | null, id: string): Promise<Blob | null> {
  const local = await db.photo_blobs.get(id)
  if (local) return local.blob
  const p = await db.progress_photos.get(id)
  const uid = (await client?.auth.getSession())?.data.session?.user.id
  if (!client || !p?.uploaded_at || !uid) return null
  const { data } = await client.storage.from('progress-photos').download(`${uid}/${p.storage_path}`)
  if (data) await db.photo_blobs.put({ id, blob: data })
  return data
}
