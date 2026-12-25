import { describe, expect, it } from 'vitest'
import { factsFor, type CoachData } from './coach.ts'
import { exposure, set } from './fixtures.ts'
import { lbToKg as lb } from './units.ts'

const ex = (date: string, id: string, name: string, w: number, reps: number[], muscle: any = 'chest', o = {}) =>
  exposure(date, reps.map((r) => set(lb(w), r, { rir: 2 })), { exerciseId: id, exerciseName: name, muscle, secondary: [], workoutId: `w-${date}`, ...o })
const history = [
  ex('2026-01-05', 'b', 'Bench Press', 135, [8, 8, 8]), ex('2026-01-05', 's', 'Squat', 225, [5, 5, 5], 'quads'),
  ex('2026-01-12', 'b', 'Bench Press', 135, [10, 9, 9]), ex('2026-01-26', 'b', 'Bench Press', 145, [10, 9, 9]), ex('2026-01-26', 's', 'Squat', 230, [5, 5, 5], 'quads'),
]
const data: CoachData = {
  today: '2026-01-28', unit: 'lb', history, weights: [], nutrition: [],
  exercises: [{ id: 'b', name: 'Bench Press', aliases: ['bench'] }, { id: 's', name: 'Squat', aliases: ['back squat'] }, { id: 'd', name: 'Deadlift', aliases: [] }, { id: 'r', name: 'Romanian Deadlift', aliases: ['rdl'] }],
  recommendation: (id) => (id === 'b' ? { action: 'add_reps', confidence: 'moderate', explanation: 'Set 2, 3 below target.', targetWeightKg: lb(145), targetReps: [11, 10, 10], notes: [] } : null),
}
const ask = (q: string, d = data) => factsFor(q, d).facts.join('\n')

describe('coach facts', () => {
  it('answers about one lift from its own records only', () => {
    const a = ask('Should I increase my bench press?')
    expect(a).toContain('145 lb x 10, 9, 9')
    expect(a).toContain('Set 2, 3 below target.')
    expect(a).toMatch(/moderate confidence/i)
    expect(a).not.toMatch(/squat/i)
  })
  it('says plainly when a lift has no records', () => {
    expect(ask('Why might my deadlift be stalling?')).toMatch(/no completed sets.*Deadlift/i)
    expect(ask('Why might my deadlift be stalling?')).not.toMatch(/Romanian/)
  })
  it('understands plurals and short names', () => {
    expect(ask('Am I getting stronger on squats?')).toMatch(/Squat/)
    expect(ask('how is my bench')).toMatch(/Bench Press/)
  })
  it('does not call too little data a plateau', () => {
    expect(ask('Is my squat stalling?')).toMatch(/too few comparable sessions/i)
  })
  it('reports the estimated max change with numbers and calls it an estimate', () => {
    const a = ask('How has my estimated one-rep max changed on bench press?')
    expect(a).toMatch(/estimated/i)
    expect(a).toContain('193.3 lb') // 145 x (1 + 10/30)
    expect(a).toContain('171 lb') // 135 x (1 + 8/30)
  })
  it('ranks the lift that improved most', () => {
    expect(ask('Which lift improved most this month?').split('\n')[1]).toMatch(/^Bench Press/)
  })
  it('counts weekly sets and volume for a muscle', () => {
    const a = ask('How much weekly chest volume am I performing?')
    expect(a).toMatch(/3 working sets/)
    expect(a).toContain('4,060 lb') // 145 x 28
  })
  it('lists the least trained muscles', () => {
    expect(ask('Which muscle groups am I neglecting?')).toMatch(/no working sets.*back/i)
  })
  it('sends nothing personal that the question does not need', () => {
    const f = ask('Should I increase my bench press?', { ...data, weights: [{ date: '2026-01-20', value: 80 }], nutrition: [{ date: '2026-01-20', kcal: 2000, protein_g: 150 }] })
    expect(f).not.toMatch(/2,000|body weight/i)
  })
  it('admits it when there is nothing recorded', () => {
    expect(ask('What should I focus on?', { ...data, history: [], recommendation: () => null })).toMatch(/no completed workouts/i)
  })
})
