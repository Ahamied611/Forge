import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import { bodyEntries, remove } from '../data/repo.ts'

const phone = vi.hoisted(() => ({ asked: [] as any[], samples: {} as Record<string, any[]>, steps: [] as any[], ranges: [] as string[][], locked: false }))
vi.mock('./device.ts', () => ({ NATIVE: true }))
vi.mock('@capgo/capacitor-health', () => ({ Health: {
  isAvailable: async () => ({ available: true }),
  requestAuthorization: async (o: unknown) => { phone.asked.push(o); return {} },
  queryAggregated: async (o: any) => { phone.ranges.push([o.startDate, o.endDate]); if (phone.locked) throw new Error('Protected health data is inaccessible'); return { samples: phone.steps } },
  readSamples: async (o: any) => { if (phone.locked) throw new Error('Protected health data is inaccessible'); return { samples: phone.samples[o.dataType] ?? [] } },
} }))
import { connectHealth, disconnectHealth, healthOn, importWeights, readHealth, readSteps, readWeek } from './health.ts'

let db: ForgeDB
beforeEach(() => {
  db = openDb(`h-${crypto.randomUUID()}`)
  Object.assign(phone, { asked: [], samples: {}, steps: [], ranges: [], locked: false })
  const disk = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) })
})
const now = new Date(2026, 0, 2, 9)

it('asks to read only what it shows, and never to write', async () => {
  expect(healthOn()).toBe(false)
  await connectHealth()
  expect(phone.asked).toEqual([{ read: ['steps', 'sleep', 'restingHeartRate', 'weight'], write: [] }])
  expect(healthOn()).toBe(true)
  disconnectHealth()
  expect(healthOn()).toBe(false)
})

it("reads today's steps, last night's sleep and the latest resting heart rate", async () => {
  phone.steps = [{ value: 5321.4 }]
  phone.samples.sleep = [{ startDate: new Date(2026, 0, 1, 23).toISOString(), endDate: new Date(2026, 0, 2, 6, 30).toISOString(), sleepState: 'asleep' }]
  phone.samples.restingHeartRate = [{ value: 52, startDate: new Date(2026, 0, 1, 8).toISOString() }]
  expect(await readHealth(now)).toEqual({ steps: 5321, sleepMinutes: 450, restingHr: { bpm: 52, date: '2026-01-01' } })
})

it('reports missing or unreadable data as unknown, never as zero', async () => {
  const none = { steps: null, sleepMinutes: null, restingHr: null }
  expect(await readHealth(now)).toEqual(none)
  phone.locked = true
  expect(await readHealth(now)).toEqual(none)
})

it('brings each weigh-in over once, and a deleted one stays deleted', async () => {
  phone.samples.weight = [{ value: 80.25, startDate: new Date(2026, 0, 2, 7).toISOString(), platformId: 'A1' }]
  await Promise.all([importWeights(db), importWeights(db)])
  const [w, ...more] = await bodyEntries(db, 'weight')
  expect(more).toEqual([])
  expect(w).toMatchObject({ kind: 'weight', value: 80.25, local_date: '2026-01-02', note: 'From Apple Health' })
  await remove(db, 'body_entries', w!.id)
  await importWeights(db)
  expect(await bodyEntries(db, 'weight')).toEqual([])
})

it('reads the steps of one whole day, and of today only up to now', async () => {
  phone.steps = [{ value: 9100 }]
  expect(await readSteps('2026-01-01', now)).toBe(9100)
  expect(await readSteps('2026-01-02', now)).toBe(9100)
  expect(phone.ranges).toEqual([[new Date(2026, 0, 1).toISOString(), new Date(2026, 0, 2).toISOString()], [new Date(2026, 0, 2).toISOString(), now.toISOString()]])
  expect(await readSteps('2026-01-03', now)).toBeNull()
})

it('reads seven days of sleep and steps, and leaves days without data empty', async () => {
  phone.steps = [{ value: 8000, startDate: new Date(2026, 0, 1).toISOString() }, { value: 5000.4, startDate: new Date(2026, 0, 2).toISOString() }]
  phone.samples.sleep = [
    { startDate: new Date(2025, 11, 31, 23).toISOString(), endDate: new Date(2026, 0, 1, 7).toISOString(), sleepState: 'asleep' },
    { startDate: new Date(2026, 0, 2, 1).toISOString(), endDate: new Date(2026, 0, 2, 7, 30).toISOString(), sleepState: 'deep' },
  ]
  const week = await readWeek(now)
  expect(week).toHaveLength(7)
  expect(week[0]).toEqual({ date: '2025-12-27', steps: null, sleepMinutes: null })
  expect(week.slice(-2)).toEqual([{ date: '2026-01-01', steps: 8000, sleepMinutes: 480 }, { date: '2026-01-02', steps: 5000, sleepMinutes: 390 }])
})
