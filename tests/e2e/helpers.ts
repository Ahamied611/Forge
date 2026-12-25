import { expect, type Page } from '@playwright/test'

export async function open(page: Page) {
  // no test may depend on, or load, the real food database; a test's own page.route wins over this
  await page.context().route(/openfoodfacts\.org/, (r) => r.fulfill({ json: { hits: [] } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Skip setup' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
}
export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()

export const startEmpty = (page: Page) => page.getByRole('button', { name: 'Start empty workout' }).click()
export async function newRoutine(page: Page) {
  await tab(page, 'Train')
  await page.getByRole('link', { name: 'Routines' }).click()
  await page.getByRole('button', { name: 'New routine' }).click()
}

export async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.getByPlaceholder('Search exercises').fill(name)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click()
}
export async function logSet(page: Page, n: number, weight: string, reps: string, rir?: string) {
  await page.getByLabel(`Set ${n} weight in lb`).fill(weight)
  await page.getByLabel(`Set ${n} reps`, { exact: true }).fill(reps)
  if (rir) await page.getByLabel(`Set ${n} reps in reserve`).fill(rir)
  await page.getByRole('button', { name: `Complete set ${n}` }).click()
  await expect(page.getByRole('button', { name: `Undo set ${n}` })).toBeVisible()
}
export async function workout(page: Page, sets: [string, string][], rir = '2') {
  await tab(page, 'Train')
  await startEmpty(page)
  await addExercise(page, 'Bench Press')
  for (const [i, [w, r]] of sets.entries()) await logSet(page, i + 1, w, r, rir)
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('button', { name: 'Finish workout' }).click()
  await expect(page.getByRole('heading', { name: 'Workout complete' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
}
export async function customFood(page: Page, name: string, kcal: string) {
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Add to Breakfast' }).click()
  await page.getByRole('button', { name: 'Create food' }).click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Calories').fill(kcal)
  await page.getByLabel('Protein (g)').fill('13')
  await page.getByLabel('Carbs (g)').fill('60')
  await page.getByLabel('Fat (g)', { exact: true }).fill('7')
  await page.getByRole('button', { name: 'Save food' }).click()
}
