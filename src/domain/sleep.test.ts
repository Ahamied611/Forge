import { expect, it } from 'vitest'
import { sleepMinutes } from './sleep.ts'

const s = (from: string, to: string, sleepState?: string) => ({ startDate: `2026-01-02T${from}:00Z`, endDate: `2026-01-02T${to}:00Z`, sleepState })

it('adds up sleep stages and leaves out time awake or only in bed', () => {
  expect(sleepMinutes([s('00:00', '08:00', 'inBed'), s('00:30', '03:00', 'light'), s('03:00', '03:20', 'awake'), s('03:20', '05:00', 'deep'), s('05:00', '07:00', 'rem')])).toBe(370)
})
it('counts a night once when a watch and a phone both recorded it', () => {
  expect(sleepMinutes([s('01:00', '05:00', 'asleep'), s('00:30', '02:00', 'light'), s('02:00', '04:00', 'deep')])).toBe(270)
})
it('is unknown, not zero, without sleep records', () => {
  expect(sleepMinutes([])).toBeNull()
  expect(sleepMinutes([s('00:00', '08:00', 'inBed')])).toBeNull()
})
