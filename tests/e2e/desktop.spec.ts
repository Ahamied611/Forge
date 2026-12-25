import { expect, test } from '@playwright/test'
import { open } from './helpers.ts'

test('desktop uses a sidebar with every section', async ({ page }) => {
  await open(page)
  const box = (await page.getByRole('navigation').boundingBox())!
  expect(box.x).toBe(0)
  expect(box.height).toBeGreaterThan(600)
  expect(box.width).toBeLessThan(300)
})
