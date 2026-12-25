import { expect, test } from '@playwright/test'
import { open, tab, workout } from './helpers.ts'

test('a recommendation uses the recorded sets, and the decision is kept', async ({ page }) => {
  await open(page)
  await tab(page, 'Coach')
  await expect(page.getByText(/Complete a workout/)).toBeVisible()
  await workout(page, [['135', '9'], ['135', '9'], ['135', '8']])
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  await tab(page, 'Coach')
  const card = page.getByRole('article', { name: 'Bench Press' })
  await expect(card.getByText('135 lb x 10, 10, 9')).toBeVisible()
  await expect(card.getByText('Low confidence')).toBeVisible()
  await expect(card.getByText(/not reached the top target|has not reached/)).toBeVisible()
  await card.getByRole('button', { name: 'Accept' }).click()
  await expect(card.getByText('Accepted')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article', { name: 'Bench Press' }).getByText('Accepted')).toBeVisible()
})

test('the chat answers from saved data and says so when AI is unavailable', async ({ page }) => {
  await open(page)
  await workout(page, [['135', '10'], ['135', '10'], ['135', '9']])
  await tab(page, 'Coach')
  await page.getByRole('radio', { name: 'Chat' }).click()
  await page.getByLabel('Ask your coach').fill('Should I increase my bench press?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText(/Latest, .*135 lb x 10, 10, 9/)).toBeVisible()
  await expect(page.getByText('From your records, without AI')).toBeVisible()
})
