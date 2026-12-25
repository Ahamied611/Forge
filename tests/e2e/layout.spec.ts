import { expect, test } from '@playwright/test'
import { addExercise, newRoutine, open, startEmpty, tab, workout } from './helpers.ts'

for (const width of [320, 393, 430]) test(`no screen scrolls sideways and controls are large enough at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 852 })
  await open(page)
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  const check = async (where: string) => {
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0) // sizes at rest, not mid-animation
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

test('animations end by themselves, and are off for people who reduce motion', async ({ page }) => {
  await open(page)
  await workout(page, [['135', '10'], ['135', '9']])
  const visit = async () => {
    const seen: number[] = []
    for (const name of ['Home', 'Train', 'Progress', 'Coach']) { await tab(page, name); await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); seen.push(await page.evaluate(() => document.getAnimations().length)) }
    return seen
  }
  expect(Math.max(...await visit())).toBeGreaterThan(0)
  await expect.poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 2500 }).toBe(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await visit()).toEqual([0, 0, 0, 0])
})

test('a sheet stays fully in view above the phone keyboard', async ({ page }) => {
  // Desktop browsers have no on-screen keyboard, so the test reports the smaller visible area the way iOS does.
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: view })
    Object.assign(window, { keyboard: (height: number, offsetTop = 0) => { Object.assign(view, { height: innerHeight - height, offsetTop }); view.dispatchEvent(new Event('resize')) } })
  })
  await page.route(/search\.openfoodfacts\.org/, (r) => r.fulfill({ json: { hits: Array.from({ length: 20 }, (_, i) => ({ code: `30176204220${10 + i}`, product_name: `Test yogurt ${i}`, nutriments: { 'energy-kcal_100g': 97 } })) } }))
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Add to Breakfast' }).click()
  const sheet = page.getByRole('dialog'), search = page.getByPlaceholder('Search foods')
  // Safari gives a "flex: 1" body no height inside a sheet that sizes to its content. Chromium does not show that fault, so the rule itself is checked.
  expect(await search.evaluate((el) => getComputedStyle(el.closest('form')!.parentElement!).flexBasis)).toBe('auto')
  await search.fill('yogurt')
  await expect(page.getByRole('button', { name: /Test yogurt 0/ })).toBeVisible()
  const { height } = page.viewportSize()!
  for (const [keyboard, pan] of [[340, 0], [340, 120]] as const) {
    await page.evaluate(([k, p]) => (window as any).keyboard(k, p), [keyboard, pan])
    await expect(async () => {
      const box = (await sheet.boundingBox())!, field = (await search.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(pan)
      expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(height - keyboard + pan)
      expect(field.y).toBeGreaterThan(box.y)
    }).toPass({ timeout: 3000 })
  }
  await page.evaluate(() => (window as any).keyboard(0))
  await expect.poll(async () => { const b = (await sheet.boundingBox())!; return Math.round(b.y + b.height) }).toBe(height)
})

test('the page behind an open sheet does not scroll', async ({ page }) => {
  await page.route(/search\.openfoodfacts\.org/, (r) => r.fulfill({ json: { hits: [] } }))
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Add to Breakfast' }).click()
  await page.getByRole('button', { name: 'Create food' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
  const before = await page.evaluate(() => scrollY)
  await page.mouse.move(200, 20) // the dimmed page above the sheet
  await page.mouse.wheel(0, 400)
  const box = (await page.getByRole('dialog').boundingBox())!
  await page.mouse.move(200, box.y + 25) // the sheet's own title bar
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => scrollY)).toBe(before)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before)
})
