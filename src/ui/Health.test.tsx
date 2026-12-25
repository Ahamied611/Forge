import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import { ForgeProvider } from './context.tsx'

const phone = vi.hoisted(() => ({ on: false, today: {} as any, steps: null as number | null, week: [] as any[] }))
vi.mock('../services/health.ts', () => ({
  healthOn: () => phone.on, connectHealth: async () => { phone.on = true }, disconnectHealth: () => { phone.on = false },
  importWeights: async () => {}, readHealth: async () => phone.today, readSteps: async () => phone.steps, readWeek: async () => phone.week,
}))
import * as repo from '../data/repo.ts'
import { Recovery } from '../pages/Recovery.tsx'
import { HealthCard, HealthSettings, StepsLine, useStepEnergy } from './Health.tsx'

let db: ForgeDB
beforeEach(() => { db = openDb(`hc-${crypto.randomUUID()}`); phone.on = false })

it('connects and disconnects from Settings', async () => {
  render(<ForgeProvider db={db}><HealthSettings /></ForgeProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Connect Apple Health' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }))
  expect(phone.on).toBe(false)
  expect(screen.getByRole('button', { name: 'Connect Apple Health' })).toBeInTheDocument()
})

it('shows what is known, and a dash for what is not', async () => {
  phone.today = { steps: 5321, sleepMinutes: 450, restingHr: null }
  render(<ForgeProvider db={db}><MemoryRouter><HealthCard /></MemoryRouter></ForgeProvider>)
  expect(await screen.findByText('5,321')).toBeInTheDocument()
  expect(screen.getByText('7h 30m')).toBeInTheDocument()
  expect(screen.getByText('-')).toBeInTheDocument()
  expect(screen.queryByText(/nothing for FORGE to read/)).toBeNull()
})

it('says where to look when nothing can be read', async () => {
  phone.today = { steps: null, sleepMinutes: null, restingHr: null }
  render(<ForgeProvider db={db}><MemoryRouter><HealthCard /></MemoryRouter></ForgeProvider>)
  await waitFor(() => expect(screen.getByText(/nothing for FORGE to read/)).toBeInTheDocument())
})

function Target() {
  const walk = useStepEnergy('2026-01-02', { kcal: 2000, source: 'manual' })
  return <><output>{2000 + (walk?.extra ?? 0)}</output><StepsLine walk={walk} /></>
}
const show = () => render(<ForgeProvider db={db}><Target /></ForgeProvider>)
const measured = async () => { await repo.saveProfile(db, { height_cm: 180 }); await repo.logBody(db, { kind: 'weight', value: 80, date: '2026-01-01' }) }

it('adds the energy of steps to what can be eaten, and stops when switched off', async () => {
  Object.assign(phone, { on: true, steps: 10_000 })
  await measured()
  show()
  expect(await screen.findByText('2298')).toBeInTheDocument()
  expect(screen.getByText(/10,000 steps burned about 298 kcal/)).toBeInTheDocument()
  await repo.savePreferences(db, { count_steps: false })
  expect(await screen.findByText('2000')).toBeInTheDocument()
  expect(screen.queryByText(/steps/)).toBeNull()
})

it('asks for height and weight instead of guessing', async () => {
  Object.assign(phone, { on: true, steps: 10_000 })
  show()
  expect(await screen.findByText(/height and weight/)).toBeInTheDocument()
  expect(screen.getByText('2000')).toBeInTheDocument()
})

it('changes nothing when Apple Health is not connected', async () => {
  phone.steps = 10_000
  await measured()
  show()
  expect(screen.getByText('2000')).toBeInTheDocument()
  expect(screen.queryByText(/steps/)).toBeNull()
})

it('has a switch for counting steps', async () => {
  phone.on = true
  render(<ForgeProvider db={db}><HealthSettings /></ForgeProvider>)
  await userEvent.click(screen.getByRole('radio', { name: 'Off' }))
  await waitFor(async () => expect((await repo.preferences(db)).count_steps).toBe(false))
})

it('Recovery charts the week, and leaves today out of the step average', async () => {
  phone.on = true
  phone.week = Array.from({ length: 7 }, (_, i) => ({ date: `2026-01-0${i + 1}`, steps: i === 6 ? 100 : i === 0 ? null : 8000, sleepMinutes: i === 2 ? null : 450 }))
  render(<ForgeProvider db={db}><MemoryRouter><Recovery /></MemoryRouter></ForgeProvider>)
  expect(await screen.findByRole('img', { name: /Sleep for each of the last 7 nights.*Jan 3: no data.*Jan 4: 7.5 hours/ })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: /Steps for each.*Jan 1: no data.*Jan 2: 8,000 steps/ })).toBeInTheDocument()
  expect(screen.getByText('8,000', { selector: '.text-2xl' })).toBeInTheDocument()
  expect(screen.getAllByRole('row')).toHaveLength(8)
})

it('Recovery explains an empty week instead of drawing one', async () => {
  phone.on = true
  phone.week = Array.from({ length: 7 }, (_, i) => ({ date: `2026-01-0${i + 1}`, steps: null, sleepMinutes: null }))
  render(<ForgeProvider db={db}><MemoryRouter><Recovery /></MemoryRouter></ForgeProvider>)
  expect(await screen.findByText(/No sleep in Apple Health/)).toBeInTheDocument()
  expect(screen.queryByRole('img')).toBeNull()
})
