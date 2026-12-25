import type { ForgeDB } from '../data/db.ts'
import { foodByBarcode, saveFood, type Food } from '../data/repo.ts'
import { isValidBarcode, parseOffProduct, type ProductFood } from '../domain/nutrition.ts'
import { webFetch } from './device.ts'

const HOST = 'https://world.openfoodfacts.org'
const SEARCH = 'https://search.openfoodfacts.org/search' // the main site forbids searching while typing; this service is made for search
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,nutriments,ingredients_text'
const SEARCH_FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments,unique_scans_n,data_quality_errors_tags'

/** The country the phone is set to, as Open Food Facts names it: "en:united-states". */
const deviceRegion = () => { try { return new Intl.Locale(navigator.language).region ?? null } catch { return null } }
const countryTag = (region: string) => `en:${new Intl.DisplayNames(['en'], { type: 'region' }).of(region)!.toLowerCase().replace(/[^a-z]+/g, '-')}`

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

type Search = { status: 'ok'; foods: ProductFood[] } | { status: 'unavailable' }

/** Brands arrive as tags, such as "xx:kirkland-signature". */
const brandName = (tags: unknown) => (Array.isArray(tags) ? String(tags[0] ?? '') : String(tags ?? '')).replace(/^\w\w:/, '').replace(/-/g, ' ').replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())

export async function searchProducts(query: string, fetcher: typeof fetch = webFetch, timeoutMs = 8000, region: string | null = deviceRegion()): Promise<Search> {
  // The service reads symbols and capital AND/OR/NOT as commands, so only plain words are sent.
  const words = query.toLowerCase().replace(/[^\p{L}\p{M}\p{N}'%.,]+/gu, ' ').trim()
  if (!words) return { status: 'ok', foods: [] }
  const typed = /[\p{L}\p{N}]{2}$/u.test(words) ? `${words}*` : words // the last word may be half typed
  const ask = async (q: string) => {
    const { body } = await getJson(`${SEARCH}?q=${encodeURIComponent(q)}&langs=en&page_size=100&fields=${SEARCH_FIELDS}`, fetcher, timeoutMs)
    const score = (p: any, at: number) => Math.log10(1 + (Number(p.unique_scans_n) || 0)) - at / 40 // often scanned products first, among close matches
    return ((body.hits ?? []) as any[]).filter((p) => !p.data_quality_errors_tags?.length).map((p, at) => ({ p, score: score(p, at) })).sort((a, b) => b.score - a.score)
      .flatMap(({ p }) => parseOffProduct({ code: p.code, product: { ...p, brands: brandName(p.brands) } }) ?? []).filter((f) => f.kcal !== null)
  }
  try {
    const local = region ? await ask(`${typed} countries:"${countryTag(region)}"`) : []
    return { status: 'ok', foods: local.length ? local : await ask(typed) }
  } catch (e) {
    console.warn('Product search failed', e)
    return { status: 'unavailable' }
  }
}

const PAUSE = 500
const known = new Map<string, Search>()
/** Searches once typing has paused. Null means the words changed first. */
export async function searchAsTyped(query: string, signal: AbortSignal, fetcher: typeof fetch = webFetch): Promise<Search | null> {
  const key = query.trim().toLowerCase()
  if (known.has(key)) return known.get(key)!
  await new Promise((r) => setTimeout(r, PAUSE))
  if (signal.aborted) return null
  const r = await searchProducts(key, fetcher)
  if (r.status === 'ok') known.set(key, r)
  return signal.aborted ? null : r
}
