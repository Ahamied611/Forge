import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { openDb } from '../data/db.ts'
import { correctFood, logFood, saveReferenceFood } from '../data/repo.ts'
import { searchVerified } from './usda.ts'

const file = readFileSync('public/usda-foods.json', 'utf8')
const reply = vi.fn(async () => new Response(file)) as unknown as typeof fetch

it('finds official values for everyday foods and snacks, and loads the list once', async () => {
  const [banana] = await searchVerified('banana raw', reply)
  expect(banana).toMatchObject({ name: 'Banana, raw', source: 'usda', verification: 'verified', basis: 'per_100g', brand: null, barcode: null })
  expect(banana!.kcal).toBeGreaterThan(80)
  expect(banana!.serving_g).toBeGreaterThan(90)
  for (const q of ['chicken breast', 'white rice', 'potato chips', 'doritos', 'snickers', 'popcorn', 'pizza', 'ice cream', 'protein bar', 'egg']) expect((await searchVerified(q, reply)).length, q).toBeGreaterThan(0)
  expect(reply).toHaveBeenCalledTimes(1)
})

it('every bundled food has possible values', () => {
  const rows = JSON.parse(file) as (string | number | null)[][]
  expect(rows.length).toBeGreaterThan(13_000)
  expect(new Set(rows.map((r) => r[0])).size).toBe(rows.length)
  expect(rows.filter(([, name, kcal, p, c, f, sat, fiber, , g]) => !name || !(+kcal! >= 0 && +kcal! <= 950) || [p, c, f].some((x) => x === null || +x < 0 || +x > 100) || [sat, fiber].some((x) => x !== null && (+x < 0 || +x > 100)) || (g !== null && !(+g > 0)))).toEqual([])
})

it('saves a chosen food once, logs it as verified, and keeps a correction', async () => {
  const db = openDb(`u-${crypto.randomUUID()}`)
  const [food] = await searchVerified('banana raw', reply)
  const a = await saveReferenceFood(db, food!), b = await saveReferenceFood(db, food!)
  expect(b.id).toBe(a.id)
  expect(await logFood(db, { foodId: a.id, quantity: 1, unit: 'serving', meal: 'snacks', date: '2026-01-02' })).toMatchObject({ source: 'usda', verification: 'verified' })
  await correctFood(db, a.id, { kcal: 90 })
  expect(await saveReferenceFood(db, food!)).toMatchObject({ kcal: 90, verification: 'manual', database_values: { kcal: food!.kcal } })
})
