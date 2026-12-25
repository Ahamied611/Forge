import type { ForgeDB } from '../data/db.ts'
import { foodByBarcode, saveFood, type Food } from '../data/repo.ts'
import { isValidBarcode, parseOffProduct, type ProductFood } from '../domain/nutrition.ts'

const HOST = 'https://world.openfoodfacts.org'
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,nutriments,ingredients_text'

export type Lookup = { status: 'found'; food: Food } | { status: 'not_found' | 'unavailable' | 'invalid'; barcode: string }

async function getJson(url: string, fetcher: typeof fetch, timeoutMs: number): Promise<{ http: number; body: any }> {
  const abort = new AbortController()
  const t = setTimeout(() => abort.abort(new Error('timeout')), timeoutMs)
  try {
    const r = await fetcher(url, { signal: abort.signal, credentials: 'omit' })
    if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`)
    return { http: r.status, body: await r.json() }
  } finally { clearTimeout(t) }
}

export async function lookupBarcode(db: ForgeDB, barcode: string, fetcher: typeof fetch = fetch, timeoutMs = 8000): Promise<Lookup> {
  if (!isValidBarcode(barcode)) return { status: 'invalid', barcode }
  const known = await foodByBarcode(db, barcode)
  if (known) return { status: 'found', food: known }
  try {
    const { body } = await getJson(`${HOST}/api/v2/product/${barcode}?fields=${FIELDS}`, fetcher, timeoutMs)
    const product = parseOffProduct(body)
    if (!product) return { status: 'not_found', barcode }
    return { status: 'found', food: await saveFood(db, { ...product, barcode, fetched_at: new Date().toISOString() }) }
  } catch (e) {
    console.warn('Product lookup failed', e)
    return { status: 'unavailable', barcode }
  }
}

export async function searchProducts(query: string, fetcher: typeof fetch = fetch, timeoutMs = 8000): Promise<{ status: 'ok'; foods: ProductFood[] } | { status: 'unavailable' }> {
  try {
    const { body } = await getJson(`${HOST}/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`, fetcher, timeoutMs)
    return { status: 'ok', foods: (body.products ?? []).flatMap((p: any) => parseOffProduct({ code: p.code, product: p }) ?? []) }
  } catch (e) {
    console.warn('Product search failed', e)
    return { status: 'unavailable' }
  }
}
