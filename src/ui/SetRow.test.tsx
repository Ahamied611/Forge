import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import { libraryId } from '../data/library.ts'
import * as repo from '../data/repo.ts'
import { lbToKg } from '../domain/units.ts'
import { ForgeProvider } from '../ui/context.tsx'
import { ExerciseCard } from './ExerciseCard.tsx'

let db: ForgeDB, we: Awaited<ReturnType<typeof repo.addExercise>>
const BENCH = libraryId('bench-press')
beforeEach(async () => {
  db = openDb(`c-${crypto.randomUUID()}`)
  const old = await repo.startWorkout(db, { at: '2026-01-05T10:00:00Z' })
  const o = await repo.addExercise(db, old.id, BENCH)
  for (const s of await repo.setsOf(db, o.id)) await repo.deleteSet(db, s.id)
  for (const reps of [10, 9]) await repo.addSet(db, o.id, { weight_kg: lbToKg(135), reps, completed_at: '2026-01-05T10:10:00Z' })
  await repo.finishWorkout(db, old.id)
  const w = await repo.startWorkout(db, {})
  we = await repo.addExercise(db, w.id, BENCH)
  render(<ForgeProvider db={db}><ExerciseCard entry={we} live /></ForgeProvider>)
  await screen.findByText('Bench Press')
})
const first = async () => (await repo.setsOf(db, we.id))[0]

describe('logging a set', () => {
  it('shows last time beside each set', async () => {
    expect(await screen.findByText('135 x 10')).toBeInTheDocument()
    expect(screen.getByText('135 x 9')).toBeInTheDocument()
  })
  it('saves the typed weight and reps when the set is ticked', async () => {
    const user = userEvent.setup()
    const weight = await screen.findByLabelText('Set 1 weight in lb'), reps = screen.getByLabelText('Set 1 reps')
    await user.clear(weight); await user.type(weight, '140'); await user.type(reps, '8')
    await user.click(screen.getByRole('button', { name: 'Complete set 1' }))
    await waitFor(async () => expect(await first()).toMatchObject({ weight_kg: lbToKg(140), reps: 8, completed_at: expect.any(String) }))
  })
  it('uses last time’s reps when ticked with reps left empty', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Complete set 1' }))
    await waitFor(async () => expect(await first()).toMatchObject({ weight_kg: lbToKg(135), reps: 10 }))
  })
  it('keeps the saved value and explains when the input is not a number', async () => {
    const user = userEvent.setup()
    const weight = await screen.findByLabelText('Set 1 weight in lb')
    await user.clear(weight); await user.type(weight, '-50'); await user.tab()
    expect(weight).toHaveAttribute('aria-invalid', 'true')
    expect((await first()).weight_kg).toBe(lbToKg(135))
  })
  it('can untick a set to correct it', async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Complete set 1' }))
    await user.click(await screen.findByRole('button', { name: 'Undo set 1' }))
    await waitFor(async () => expect((await first()).completed_at).toBeNull())
  })
})
