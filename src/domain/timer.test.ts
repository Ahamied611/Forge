import { describe, expect, it } from 'vitest'
import { adjust, pause, remaining, resume, start } from './timer.ts'

describe('rest timer', () => {
  it('counts against the clock, so locking the phone does not stop it', () => {
    const t = start(90, 1000)
    expect(remaining(t, 1000)).toBe(90)
    expect(remaining(t, 31_000)).toBe(60)
    expect(remaining(t, 999_999)).toBe(0)
  })
  it('pauses, resumes and adjusts', () => {
    let t = pause(start(90, 0), 30_000)
    expect(remaining(t, 80_000)).toBe(60)
    t = resume(t, 80_000)
    expect(remaining(t, 90_000)).toBe(50)
    t = adjust(t, 15, 90_000)
    expect([remaining(t, 90_000), t.total]).toEqual([65, 105])
    expect(remaining(adjust(t, -500, 90_000), 90_000)).toBe(0)
  })
  it('adjusts while paused without starting', () => {
    const t = adjust(pause(start(60, 0), 10_000), 15, 20_000)
    expect(remaining(t, 99_000)).toBe(65)
  })
})
