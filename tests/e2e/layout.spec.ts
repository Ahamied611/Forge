import { expect, test } from '@playwright/test'
import { open, tab, workout } from './helpers.ts'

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
  await page.getByRole('button', { name: 'Start empty workout' }).click()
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
