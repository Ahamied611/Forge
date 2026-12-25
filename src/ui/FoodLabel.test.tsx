import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { openDb, type ForgeDB } from '../data/db.ts'
import type { LabelFacts } from '../domain/label.ts'

const photo = vi.hoisted(() => ({ result: null as LabelFacts | null, fails: false }))
vi.mock('../services/device.ts', async (real) => ({ ...(await real<object>()), NATIVE: true }))
vi.mock('../services/label.ts', () => ({ readLabelPhoto: async () => { if (photo.fails) throw new Error('unreadable'); return photo.result } }))
import * as repo from '../data/repo.ts'
import { ForgeProvider } from './context.tsx'
import { FoodSheet } from './FoodSheet.tsx'

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true } // jsdom has none
let db: ForgeDB
const MILK: LabelFacts = { basis: 'per_serving', serving: 240, unit: 'ml', serving_name: '1 cup', kcal: 110, fat_g: 2.5, sat_fat_g: 1.5, carbs_g: 13, fiber_g: null, protein_g: 8 }
const stop = vi.fn()
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement
const LABEL = new File(['x'], 'label.jpg', { type: 'image/jpeg' })
const shoot = () => userEvent.upload(screen.getByLabelText(/Photo of the nutrition label|Use another photo/), LABEL)
beforeEach(async () => {
  db = openDb(`fl-${crypto.randomUUID()}`); photo.fails = false; photo.result = MILK
  render(<ForgeProvider db={db}><FoodSheet meal="breakfast" date="2026-12-24" onClose={() => {}} /></ForgeProvider>)
})
const open = () => userEvent.click(screen.getByRole('button', { name: 'Create food' }))
const create = async () => { await open(); await userEvent.click(screen.getByRole('button', { name: 'Type it in' })) }

it('fills the form from a photo, names what was not found, and saves only when asked', async () => {
  await create()
  await userEvent.type(field('Fiber (g)'), '9')
  await shoot()
  await waitFor(() => expect(field('Calories').value).toBe('110'))
  expect(field('One serving (ml)').value).toBe('240')
  expect(field('Fiber (g)').value).toBe('') // an older number never stays among the new ones
  expect(screen.getByText(/Compare every number .* Not found: Fiber\./)).toBeInTheDocument()
  expect(await db.foods.count()).toBe(0)
  await userEvent.type(field('Name'), 'Milk')
  await userEvent.click(screen.getByRole('button', { name: 'Save food' }))
  await waitFor(async () => expect((await repo.listFoods(db))[0]).toMatchObject({ name: 'Milk', basis: 'per_serving', serving_ml: 240, serving_g: null, serving_name: '1 cup', kcal: 110, fiber_g: null, source: 'manual', verification: 'manual' }))
})

it('keeps what was typed when the photo holds no label or cannot be read', async () => {
  await create()
  await userEvent.type(field('Calories'), '50')
  photo.result = null
  await shoot()
  expect(await screen.findByText(/No nutrition label was found/)).toBeInTheDocument()
  photo.fails = true
  await shoot()
  expect(await screen.findByText(/could not be read/)).toBeInTheDocument()
  expect(field('Calories').value).toBe('50')
})

it('keeps milliliters when a food measured per serving is corrected', async () => {
  await repo.saveFood(db, { name: 'Shake', basis: 'per_serving', serving_ml: 330, kcal: 200, is_favorite: true, source: 'manual', verification: 'manual' })
  await userEvent.click(await screen.findByRole('button', { name: /^Shake/ }))
  await userEvent.click(await screen.findByRole('button', { name: /Correct|Edit/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save food' }))
  await waitFor(async () => expect((await repo.listFoods(db))[0]).toMatchObject({ serving_ml: 330, serving_g: null }))
})

it('opens the camera for a new food, and one tap closes it and fills the form', async () => {
  stop.mockClear()
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: async () => { const t = { stop }; return { getTracks: () => [t], getVideoTracks: () => [t] } } } }))
  HTMLMediaElement.prototype.play = async () => {}
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as any
  HTMLCanvasElement.prototype.toBlob = (done) => done(LABEL)
  await open()
  const shutter = await screen.findByRole('button', { name: 'Take the picture' })
  await waitFor(() => expect(shutter).toBeEnabled())
  await userEvent.click(shutter)
  await waitFor(() => expect(field('Calories').value).toBe('110'))
  expect(stop).toHaveBeenCalled()
  expect(document.querySelector('video')).toBeNull()
  vi.unstubAllGlobals()
})

it('still offers a photo or typing when there is no camera', async () => {
  await open()
  expect(await screen.findByText(/No camera was found/)).toBeInTheDocument()
  await userEvent.upload(field('Choose a photo'), LABEL)
  await waitFor(() => expect(field('Calories').value).toBe('110'))
})
