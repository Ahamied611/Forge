// Real decoding of a real camera stream: Chromium plays a video of an EAN-13 barcode as its camera.
// This proves the scanning code. It does not replace a test on an actual iPhone.
import { chromium, devices, expect, test } from '@playwright/test'
import { barcodeVideo } from './barcode-video.ts'
import { open, tab } from './helpers.ts'

test('scans a barcode from the camera', async ({ baseURL }, info) => {
  const file = info.outputPath('barcode.y4m')
  barcodeVideo('3017620422003', file)
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`] })
  const { defaultBrowserType: _d, ...phone } = devices['iPhone 15']
  const page = await (await browser.newContext({ ...phone, baseURL, serviceWorkers: 'block' })).newPage()
  await page.route('https://world.openfoodfacts.org/**', (r) => r.fulfill({ json: { code: '3017620422003', status: 1, product: { product_name: 'Scanned spread', nutriments: { 'energy-kcal_100g': 539 } } } }))
  await open(page)
  await tab(page, 'Nutrition')
  await page.getByRole('button', { name: 'Scan barcode' }).click()
  await expect(page.getByRole('heading', { name: 'Scanned spread' })).toBeVisible({ timeout: 20000 })
  await browser.close()
})
