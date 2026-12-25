// Renders the PNG icons from public/icon.svg. Usage: node scripts/icons.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/icon.svg', 'utf8')
const square = svg.replace(' rx="112"', '')
const browser = await chromium.launch()
for (const [file, size, art] of [['icon-192', 192, svg], ['icon-512', 512, svg], ['icon-maskable-512', 512, square], ['apple-touch-icon', 180, square]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`)
  await page.screenshot({ path: `public/${file}.png`, omitBackground: true })
}
await browser.close()
