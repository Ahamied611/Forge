import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import { correctFood } from '../data/repo.ts'
import { lookupBarcode, searchAsTyped, searchProducts } from './products.ts'

let db: ForgeDB
beforeEach(() => { db = openDb(`p-${crypto.randomUUID()}`) })
const CODE = '3017620422003'
const product = { code: CODE, status: 1, product: { product_name: 'Spread', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3 } } }
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe('barcode lookup', () => {
  it('saves a found product with its source, then answers from the device', async () => {
    const f = reply(product)
    const r = await lookupBarcode(db, CODE, f)
    expect(r).toMatchObject({ status: 'found', food: { name: 'Spread', kcal: 539, carbs_g: null, source: 'open_food_facts', verification: 'database' } })
    expect((await lookupBarcode(db, CODE, reply(null, 500))).status).toBe('found')
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('asks only for that product, with nothing about the user', async () => {
    const f = reply(product)
    await lookupBarcode(db, CODE, f)
    const [url, init] = (f as any).mock.calls[0]
    expect(url).toMatch(new RegExp(`^https://world\\.openfoodfacts\\.org/api/v2/product/${CODE}`))
    expect(init?.body).toBeUndefined()
    expect(init?.credentials).toBe('omit')
  })
  it('says not found, never inventing a product', async () => {
    expect(await lookupBarcode(db, CODE, reply({ status: 0 }, 404))).toEqual({ status: 'not_found', barcode: CODE })
    expect(await lookupBarcode(db, CODE, reply({ status: 0 }))).toEqual({ status: 'not_found', barcode: CODE })
    expect(await db.foods.count()).toBe(0)
  })
  it('says unavailable when offline, on a server error, on nonsense or after a timeout', async () => {
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    const html = vi.fn(async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch
    const hang = ((_u: string, i: RequestInit) => new Promise((_r, no) => i.signal!.addEventListener('abort', () => no(i.signal!.reason)))) as unknown as typeof fetch
    for (const f of [offline, reply({}, 503), html]) expect((await lookupBarcode(db, CODE, f)).status).toBe('unavailable')
    expect((await lookupBarcode(db, CODE, hang, 20)).status).toBe('unavailable')
  })
  it('refuses a misread code without a request', async () => {
    const f = reply(product)
    expect((await lookupBarcode(db, '3017620422004', f)).status).toBe('invalid')
    expect(f).not.toHaveBeenCalled()
  })
  it('uses the correction the user made earlier', async () => {
    const r = await lookupBarcode(db, CODE, reply(product))
    if (r.status !== 'found') throw new Error()
    await correctFood(db, r.food.id, { kcal: 500 })
    expect(await lookupBarcode(db, CODE, reply(product))).toMatchObject({ food: { kcal: 500, verification: 'manual' } })
  })
})

describe('online search', () => {
  it('returns usable products and skips the rest', async () => {
    const r = await searchProducts('spread', reply({ hits: [{ code: CODE, ...product.product, brands: ['xx:nut-co', 'xx:other'] }, { code: '1', product_name: '' }, { code: '2', product_name: 'No energy stated' }] }))
    expect(r).toEqual({ status: 'ok', foods: [expect.objectContaining({ name: 'Spread', brand: 'Nut Co', barcode: CODE, kcal: 539 })] })
  })
  it('uses the search service, and never lets typed symbols act as query commands', async () => {
    const net = vi.fn(reply({ hits: [] }))
    await searchProducts('Reese\'s "PB" AND (cups) brands:*', net, 8000, null)
    const url = new URL(String(net.mock.calls[0]![0]))
    expect(url.origin + url.pathname).toBe('https://search.openfoodfacts.org/search')
    expect(url.searchParams.get('q')).toBe("reese's pb and cups brands*")
  })
  it('looks for products sold in this country first, and everywhere when there are none', async () => {
    const net = vi.fn(async (url: unknown) => new Response(JSON.stringify({ hits: String(url).includes('countries') ? [] : [{ code: CODE, ...product.product }] })))
    expect(await searchProducts('coke', net as unknown as typeof fetch, 8000, 'US')).toMatchObject({ foods: [{ name: 'Spread' }] })
    expect(net.mock.calls.map(([u]) => new URL(String(u)).searchParams.get('q'))).toEqual(['coke* countries:"en:united-states"', 'coke*'])
  })
  it('puts products people scan often first, and leaves out ones with known data errors', async () => {
    const hit = (product_name: string, code: string, more = {}) => ({ code, product_name, nutriments: { 'energy-kcal_100g': 40 }, ...more })
    const r = await searchProducts('coke', reply({ hits: [hit('Rare', '11111111'), hit('Wrong', '22222222', { data_quality_errors_tags: ['en:energy-value-in-kcal-does-not-match'] }), hit('Popular', '33333333', { unique_scans_n: 400 })] }))
    expect(r).toMatchObject({ foods: [{ name: 'Popular' }, { name: 'Rare' }] })
  })
  it('does not ask when nothing searchable was typed', async () => {
    const net = vi.fn(reply({ hits: [] }))
    expect(await searchProducts('***', net)).toEqual({ status: 'ok', foods: [] })
    expect(net).not.toHaveBeenCalled()
  })
  it('reports when the service is unavailable', async () => {
    expect((await searchProducts('spread', reply({}, 503))).status).toBe('unavailable')
  })
})

describe('search while typing', () => {
  const now = () => new AbortController().signal
  const calls = () => vi.fn(reply({ hits: [{ code: CODE, ...product.product }] }))
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('asks once, after typing pauses, for the last words typed', async () => {
    const net = calls(), first = new AbortController()
    const a = searchAsTyped('pean', first.signal, net)
    await vi.advanceTimersByTimeAsync(300)
    first.abort()
    const b = searchAsTyped('peanut butter', now(), net)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await a).toBeNull()
    expect(await b).toMatchObject({ status: 'ok', foods: [{ name: 'Spread' }] })
    expect(net).toHaveBeenCalledTimes(1)
    expect(new URL(String(net.mock.calls[0]![0])).searchParams.get('q')).toMatch(/^peanut butter\*/)
  })
  it('does not ask again for words it already looked up', async () => {
    const net = calls()
    const a = searchAsTyped('Oat drink', now(), net)
    await vi.advanceTimersByTimeAsync(2000)
    await a
    expect(await searchAsTyped('oat drink', now(), net)).toMatchObject({ status: 'ok' })
    expect(net).toHaveBeenCalledTimes(1)
  })
  it('tries again after a failure instead of remembering it', async () => {
    const a = searchAsTyped('rice cake', now(), reply({}, 503))
    await vi.advanceTimersByTimeAsync(2000)
    expect(await a).toEqual({ status: 'unavailable' })
    const b = searchAsTyped('rice cake', now(), calls())
    await vi.advanceTimersByTimeAsync(2000)
    expect(await b).toMatchObject({ status: 'ok' })
  })
})
