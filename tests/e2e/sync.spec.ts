import { expect, test, type Page } from '@playwright/test'
import { open, tab, workout } from './helpers.ts'

const signIn = async (page: Page, email: string, mode: 'Create account' | 'Sign in') => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: mode, exact: true }).click()
  await expect(page.getByText('All changes synced')).toBeVisible({ timeout: 15000 })
}

test('data recorded before sign-up moves into the account and appears on a second device', async ({ browser, page }) => {
  const email = `e2e-${crypto.randomUUID()}@example.test`
  await open(page)
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  await signIn(page, email, 'Create account')

  const other = await (await browser.newContext()).newPage()
  await open(other)
  await signIn(other, email, 'Sign in')
  await tab(other, 'Progress')
  await other.getByRole('link', { name: /Bench Press/ }).first().click()
  await expect(other.getByText('135 lb x 10, 10, 9')).toBeVisible()
})
