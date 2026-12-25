import { Health } from '@capgo/capacitor-health'
import type { ForgeDB } from '../data/db.ts'
import { addHealthWeights } from '../data/repo.ts'
import { localDate } from '../domain/dates.ts'
import { sleepMinutes } from '../domain/sleep.ts'
import { NATIVE } from './device.ts'

export interface HealthToday { steps: number | null; sleepMinutes: number | null; restingHr: { bpm: number; date: string } | null }

// Permission belongs to this phone, so the choice is kept on the phone and not in the synced preferences.
const KEY = 'forge:health'
export const healthOn = () => { try { return NATIVE && localStorage.getItem(KEY) === 'on' } catch { return false } }
export const disconnectHealth = () => localStorage.removeItem(KEY)

export async function connectHealth() {
  if (!(await Health.isAvailable()).available) throw new Error('Apple Health is not available on this device')
  await Health.requestAuthorization({ read: ['steps', 'sleep', 'restingHeartRate', 'weight'], write: [] })
  localStorage.setItem(KEY, 'on')
}

/** iOS never says whether reading was refused. Missing, refused and unreadable all come back as unknown. */
const known = <T>(work: Promise<T | null>) => work.catch((e) => { console.warn('Apple Health could not be read', e); return null })

/** Steps of one local day. iOS adds them up itself, so steps seen by both the watch and the phone count once. */
export function readSteps(date: string, now = new Date()): Promise<number | null> {
  const [y, m, d] = date.split('-').map(Number), from = new Date(y, m - 1, d), next = new Date(y, m - 1, d + 1)
  if (from > now) return Promise.resolve(null)
  return known(Health.queryAggregated({ dataType: 'steps', startDate: from.toISOString(), endDate: (next < now ? next : now).toISOString(), bucket: 'day', aggregation: 'sum' }).then(({ samples: [s] }) => (s ? Math.round(s.value) : null)))
}

export async function readHealth(now = new Date()): Promise<HealthToday> {
  const day = (offset: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour).toISOString()
  const [steps, sleep, restingHr] = await Promise.all([
    readSteps(localDate(now), now),
    known(Health.readSamples({ dataType: 'sleep', startDate: day(-1, 18), endDate: day(0, 14), limit: 1000 }).then((r) => sleepMinutes(r.samples))),
    known(Health.readSamples({ dataType: 'restingHeartRate', startDate: day(-7), endDate: now.toISOString(), limit: 1, ascending: false }).then(({ samples: [s] }) => (s ? { bpm: Math.round(s.value), date: localDate(new Date(s.startDate)) } : null))),
  ])
  return { steps, sleepMinutes: sleep, restingHr }
}

export interface HealthDay { date: string; steps: number | null; sleepMinutes: number | null }
/** The last seven days, oldest first. A night belongs to the day it ends on. */
export async function readWeek(now = new Date()): Promise<HealthDay[]> {
  const at = (offset: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour)
  const [steps, sleep] = await Promise.all([
    known(Health.queryAggregated({ dataType: 'steps', startDate: at(-6).toISOString(), endDate: now.toISOString(), bucket: 'day', aggregation: 'sum' }).then((r) => new Map(r.samples.map((s) => [localDate(new Date(s.startDate)), Math.round(s.value)])))),
    known(Health.readSamples({ dataType: 'sleep', startDate: at(-7, 18).toISOString(), endDate: now.toISOString(), limit: 3000 }).then((r) => r.samples)),
  ])
  return Array.from({ length: 7 }, (_, i) => i - 6).map((d) => {
    const date = localDate(at(d)), from = at(d - 1, 18).getTime(), to = at(d, 14).getTime()
    return { date, steps: steps?.get(date) ?? null, sleepMinutes: sleep && sleepMinutes(sleep.filter((s) => Date.parse(s.startDate) >= from && Date.parse(s.startDate) < to)) }
  })
}

export async function importWeights(db: ForgeDB, now = new Date()) {
  const { samples } = await Health.readSamples({ dataType: 'weight', startDate: new Date(now.getTime() - 90 * 86_400_000).toISOString(), endDate: now.toISOString(), limit: 500 })
  await addHealthWeights(db, samples.flatMap((s) => (s.platformId ? [{ key: s.platformId, kg: s.value, at: s.startDate }] : [])))
}
