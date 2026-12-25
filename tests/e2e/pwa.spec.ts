import { expect, test } from '@playwright/test'
import { open, tab, workout } from './helpers.ts'

test.use({ serviceWorkers: 'allow' })

test('is installable and opens without a connection', async ({ page, context }) => {
  await page.goto('/')
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json())
  expect(manifest).toMatchObject({ name: 'FORGE', display: 'standalone', start_url: '/' })
  expect(manifest.icons.map((i: any) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
  expect(await page.locator('link[rel=apple-touch-icon]').count()).toBe(1)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await open(page)
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  await context.setOffline(true)
  await page.reload()
  await tab(page, 'Train')
  await expect(page.getByRole('link', { name: /Workout/ }).first()).toBeVisible()
})
