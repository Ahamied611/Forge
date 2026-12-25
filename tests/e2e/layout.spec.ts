import { expect, test } from '@playwright/test'
import { addExercise, newRoutine, open, startEmpty, tab, workout } from './helpers.ts'

for (const width of [320, 393, 430]) test(`no screen scrolls sideways and controls are large enough at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 852 })
  await open(page)
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  const check = async (where: string) => {
    const r = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: [...document.querySelectorAll('button, a[href], input, select')].flatMap((e) => {
        const b = e.getBoundingClientRect()
        return b.width && (b.height < 40 || b.width < 32) && !e.closest('[data-dense]') && getComputedStyle(e).visibility !== 'hidden' ? [`${e.tagName} "${e.getAttribute('aria-label') ?? e.textContent}" ${Math.round(b.width)}x${Math.round(b.height)}`] : []
      }),
    }))
    expect(r, where).toEqual({ over: 0, small: [] })
  }
  for (const name of ['Home', 'Nutrition', 'Train', 'Progress', 'Coach']) { await tab(page, name); await page.waitForTimeout(150); await check(name) }
  await tab(page, 'Train')
  await page.getByRole('link', { name: 'Routines' }).click()
  await check('Routines')
  await startEmpty(page)
  await page.getByRole('button', { name: 'Add exercise' }).click()
  await page.getByPlaceholder('Search exercises').fill('Bench Press')
  await page.getByRole('button', { name: /^Bench Press/ }).first().click()
  await expect(page.getByLabel('Set 1 reps', { exact: true })).toBeVisible()
  await check('active workout')
  await page.getByRole('button', { name: 'Minimize workout' }).click()
  await tab(page, 'Home')
  await page.getByRole('link', { name: 'Settings' }).click()
  await check('settings')
})

test('a routine with many long exercise names does not widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 852 })
  await open(page)
  await newRoutine(page)
  await page.getByLabel('Routine name').fill('A routine with quite a long name for a phone')
  for (const name of ['Incline Dumbbell Press', 'Overhead Triceps Extension', 'Dumbbell Romanian Deadlift', 'Bulgarian Split Squat']) await addExercise(page, name)
  await page.getByRole('button', { name: 'Save routine' }).click()
  await expect(page.getByRole('button', { name: /^Start A routine/ })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})

test('a color scheme chosen in Settings applies at once and stays', async ({ page }) => {
  await open(page)
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await background()).toBe('rgb(0, 0, 0)')
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('radiogroup', { name: 'Color scheme' }).getByRole('radio')).toHaveText(['Aqua', 'Ember', 'Cobalt', 'Mono', 'Lime'])
  await page.getByRole('radio', { name: 'Ember' }).click()
  await expect.poll(background).toBe('rgb(17, 16, 16)')
  await page.reload()
  await expect.poll(background).toBe('rgb(17, 16, 16)')
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#111010')
})
