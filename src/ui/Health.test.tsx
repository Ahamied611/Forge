import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import { ForgeProvider } from './context.tsx'

const phone = vi.hoisted(() => ({ on: false, today: {} as any }))
vi.mock('../services/health.ts', () => ({
  healthOn: () => phone.on, connectHealth: async () => { phone.on = true }, disconnectHealth: () => { phone.on = false },
  importWeights: async () => {}, readHealth: async () => phone.today,
}))
import { HealthCard, HealthSettings } from './Health.tsx'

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
  render(<ForgeProvider db={db}><HealthCard /></ForgeProvider>)
  expect(await screen.findByText('5,321')).toBeInTheDocument()
  expect(screen.getByText('7h 30m')).toBeInTheDocument()
  expect(screen.getByText('-')).toBeInTheDocument()
  expect(screen.queryByText(/nothing for FORGE to read/)).toBeNull()
})

it('says where to look when nothing can be read', async () => {
  phone.today = { steps: null, sleepMinutes: null, restingHr: null }
  render(<ForgeProvider db={db}><HealthCard /></ForgeProvider>)
  await waitFor(() => expect(screen.getByText(/nothing for FORGE to read/)).toBeInTheDocument())
})
