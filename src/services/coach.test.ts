import { describe, expect, it, vi } from 'vitest'
import { askCoach, type CoachTransport } from './coach.ts'

const facts = ['Bench Press, 2026-01-26: 145 lb x 10, 9, 9.']
describe('coach chat', () => {
  it('sends the question with its facts and labels the answer as AI', async () => {
    const t = vi.fn<CoachTransport>(async () => 'Stay at 145 lb.')
    expect(await askCoach('bench?', facts, [], t)).toEqual({ text: 'Stay at 145 lb.', by: 'ai' })
    expect(t.mock.calls[0][0]).toMatchObject({ question: 'bench?', facts })
  })
  it.each([['fails', async () => { throw new Error('503') }], ['returns nothing', async () => '  '], ['returns something that is not text', async () => ({}) as any]])('answers from the calculations when the service %s', async (_n, t) => {
    expect(await askCoach('bench?', facts, [], t as CoachTransport)).toEqual({ text: facts[0], by: 'calculations' })
  })
  it('answers from the calculations when no AI service is connected', async () => {
    expect(await askCoach('bench?', facts, [], null)).toEqual({ text: facts[0], by: 'calculations' })
  })
  it('keeps the earlier conversation short', async () => {
    const t = vi.fn<CoachTransport>(async () => 'ok')
    await askCoach('q', facts, Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: `m${i}` })), t)
    expect(t.mock.calls[0][0].history.length).toBeLessThanOrEqual(8)
    expect(t.mock.calls[0][0].history[0].role).toBe('user')
  })
})
