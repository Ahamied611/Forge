import { expect, test } from '@playwright/test'
import { customFood, open, tab } from './helpers.ts'

test('search, log a serving, see totals change, and keep them after a refresh', async ({ page }) => {
  await open(page)
  await customFood(page, 'Rolled oats', '380')
  await page.getByLabel('Amount').fill('50')
  await expect(page.getByTestId('preview-kcal')).toHaveText('190')
  await page.getByRole('button', { name: 'Add to diary' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('190')

  await page.getByRole('button', { name: 'Add to Lunch' }).click()
  await page.getByPlaceholder('Search foods').fill('oats')
  await page.getByRole('dialog').getByRole('button', { name: /Rolled oats/ }).click()
  await page.getByLabel('Amount').fill('100')
  await page.getByRole('button', { name: 'Add to diary' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('570')
  await expect(page.getByTestId('protein-eaten')).toHaveText('20')

  await page.reload()
  await tab(page, 'Nutrition')
  await expect(page.getByTestId('kcal-eaten')).toHaveText('570')
  await tab(page, 'Home')
  await expect(page.getByTestId('kcal-eaten')).toHaveText('570')
})

test('edit and delete an entry, and look back at another day', async ({ page }) => {
  await open(page)
  await customFood(page, 'Rolled oats', '380')
  await page.getByLabel('Amount').fill('100')
  await page.getByRole('button', { name: 'Add to diary' }).click()
  await page.getByRole('button', { name: /Rolled oats/ }).click()
  await page.getByLabel('Amount').fill('200')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('760')
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('0')
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: /Rolled oats/ }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('0')
})

test('an invalid amount cannot be logged', async ({ page }) => {
  await open(page)
  await customFood(page, 'Rolled oats', '380')
  for (const bad of ['0', '-5', 'abc', '']) {
    await page.getByLabel('Amount').fill(bad)
    await expect(page.getByRole('button', { name: 'Add to diary' })).toBeDisabled()
  }
})

test('a typed barcode finds a product, and an unknown one offers manual entry', async ({ page }) => {
  await page.route('https://world.openfoodfacts.org/**', (r) => r.request().url().includes('3017620422003')
    ? r.fulfill({ json: { code: '3017620422003', status: 1, product: { product_name: 'Test spread', brands: 'Stub', serving_size: '15 g', serving_quantity: 15, serving_quantity_unit: 'g', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3 } } } })
    : r.fulfill({ status: 404, json: { status: 0 } }))
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Scan barcode' }).click()
  await page.getByLabel('Barcode number').fill('3017620422003')
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect(page.getByRole('heading', { name: 'Test spread' })).toBeVisible()
  await expect(page.getByText('Not verified')).toBeVisible()
  await expect(page.getByText('Open Food Facts, entered by volunteers')).toBeVisible()
  await expect(page.getByText(/Not stated: .*Carbs/)).toBeVisible()
  await page.getByRole('button', { name: 'Add to diary' }).click()
  await expect(page.getByTestId('kcal-eaten')).toHaveText('81')

  await page.getByRole('button', { name: 'Scan barcode' }).click()
  await page.getByLabel('Barcode number').fill('96385074')
  await page.getByRole('button', { name: 'Look up' }).click()
  await expect(page.getByText(/is not in Open Food Facts/)).toBeVisible()
  await page.getByRole('button', { name: 'Enter it yourself' }).click()
  await expect(page.getByLabel('Barcode', { exact: true })).toHaveValue('96385074')
})

test('water adds up', async ({ page }) => {
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: /^Add 8 fl oz/ }).click()
  await page.getByRole('button', { name: /^Add 16 fl oz/ }).click()
  await expect(page.getByTestId('water')).toHaveText('24')
})

test('typing a food searches Open Food Facts by itself, once per pause', async ({ page }) => {
  const asked: string[] = []
  await page.route('https://search.openfoodfacts.org/**', (r) => {
    asked.push(new URL(r.request().url()).searchParams.get('q')!)
    return r.fulfill({ json: { hits: [{ code: '3017620422003', product_name: 'Test yogurt', brands: ['xx:stub'], nutriments: { 'energy-kcal_100g': 97, proteins_100g: 9 } }] } })
  })
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Add to Breakfast' }).click()
  await page.getByPlaceholder('Search foods').pressSequentially('greek yogurt', { delay: 40 })
  await page.getByRole('button', { name: /Test yogurt/ }).click()
  expect(asked.every((q) => q.startsWith('greek yogurt*'))).toBe(true)
  expect(asked).toHaveLength(1)
  await page.getByLabel('Amount').fill('200')
  await expect(page.getByTestId('preview-kcal')).toHaveText('194')
})

test('foods with official values say Verified in search, on the food and in the diary, and others say Not verified', async ({ page }) => {
  await page.route('https://search.openfoodfacts.org/**', (r) => r.fulfill({ json: { hits: [{ code: '3017620422003', product_name: 'Banana bar', brands: ['xx:stub'], nutriments: { 'energy-kcal_100g': 400 } }] } }))
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Add to Snacks' }).click()
  await page.getByPlaceholder('Search foods').fill('banana')
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('button', { name: /Banana bar.*Not verified/ })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /more verified foods/ })).toBeVisible()
  await sheet.getByRole('button', { name: /^Banana, raw ?Verified/ }).click()
  await expect(page.getByLabel('Amount')).toBeVisible()
  await expect(sheet.getByText('Verified', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Official USDA values')).toBeVisible()
  await sheet.getByRole('button', { name: 'Add to diary' }).click()
  await page.getByRole('button', { name: /^Banana, raw/ }).click()
  await expect(page.getByRole('dialog').getByText('Verified', { exact: true })).toBeVisible()
})
