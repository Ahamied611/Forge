import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { COLOR_SCHEMES } from '../data/schema.ts'

const css = readFileSync('src/styles.css', 'utf8')
const vars = (block = '') => Object.fromEntries([...block.matchAll(/--color-([a-z-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
const block = (selector: string) => css.split(`${selector} {`)[1]?.split('}')[0]
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

it.each(COLOR_SCHEMES.flatMap((s) => [[s, 'dark'], [s, 'light']]))('%s is readable in %s mode', (scheme, theme) => {
  const own = block(theme === 'dark' ? `[data-scheme="${scheme}"]` : `:is([data-theme="light"], [data-theme="light"] *)[data-scheme="${scheme}"]`)
  expect(own).toBeDefined()
  const c = { ...vars(block('@theme')), ...(theme === 'light' ? vars(block('[data-theme="light"]')) : {}), ...vars(own) }
  for (const [text, on] of [['ink', 'bg'], ['soft', 'raised'], ['mute', 'raised'], ['mute', 'panel'], ['on-accent', 'accent'], ['accent-ink', 'card'], ['accent-ink', 'panel'], ['amber', 'card'], ['red', 'card']])
    expect(contrast(c[text], c[on]), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5)
})
