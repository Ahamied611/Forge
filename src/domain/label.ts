import type { FoodFacts, Nutrient } from './nutrition.ts'

/** One line of text in a photo, in pixels from the top left. `x` and `y` are its top left corner. `rise` is how far its right end sits below its left end. */
export interface TextLine { text: string; x: number; y: number; w: number; h: number; rise: number }
export type LabelFacts = Record<Nutrient, number | null> & { basis: FoodFacts['basis']; serving: number | null; unit: 'g' | 'ml'; serving_name: string | null }
interface Piece { text: string; x: number; w: number; cy: number; h: number }

const NAMES: Record<Exclude<Nutrient, 'kcal'>, RegExp> = {
  fat_g: /^\W*(total )?fat\b/i,
  sat_fat_g: /^\W*(of which )?(saturates|sat(urated|\.)? ?(fat|fatty acids)?)\b/i,
  carbs_g: /^\W*(total |available )?carb/i,
  fiber_g: /^\W*(of which |dietary )?fib(er|re)\b/i,
  protein_g: /^\W*proteins?\b/i,
}
const number = (s: string) => Number(/^\d{1,3},\d{3}$/.test(s) ? s.replace(',', '') : s.replace(',', '.'))
const SIZE = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i
const at = (p: Piece, index: number) => p.x + (p.w * index) / p.text.length

/**
 * Finds the nutrition facts in the text of a photo. It only returns numbers that stand beside their name with the right unit;
 * anything unclear stays null for the person to fill in. Null when there is no label.
 */
export function readLabel(lines: TextLine[]): LabelFacts | null {
  // The slope of the photo, from its wide lines, so a name and its number line up again.
  const slopes = lines.filter((l) => l.w > 4 * l.h).map((l) => l.rise / l.w).sort((a, b) => a - b), slope = slopes[slopes.length >> 1] ?? 0
  // Small packages run everything together with commas, so each part between commas is looked at on its own.
  const pieces: Piece[] = lines.flatMap((l) => [...l.text.matchAll(/(?:[^,;•:]|[,:](?! ))+/g)].map((m): Piece => {
    const x = l.x + (l.w * m.index) / l.text.length
    const text = m[0].replace(/\b[oO](?=\s*m?g\b)/g, '0')
    return { text, x, w: (l.w * m[0].length) / l.text.length, cy: l.y + l.h / 2 - slope * l.x, h: l.h }
  })).sort((a, b) => a.cy - b.cy || a.x - b.x)
  const beside = (p: Piece) => pieces.filter((o) => o !== p && o.x >= p.x && Math.abs(o.cy - p.cy) < 0.6 * Math.max(o.h, p.h)).sort((a, b) => a.x - b.x)

  let column: number | null = null, basis: FoodFacts['basis'] = 'per_serving'
  for (const p of pieces) {
    const m = /\b100\s*(g|ml)\b/i.exec(p.text)
    if (!m || /reference|intake/i.test(p.text)) continue
    basis = m[1].toLowerCase() === 'g' ? 'per_100g' : 'per_100ml'
    column = at(p, m.index + m[0].length / 2)
    break
  }

  /** The number for a name: in the 100 g column if there is one, otherwise the first one after the name. */
  const pick = (found: { value: number | null; x: number }[]) => {
    if (!found.length) return null
    return (column === null ? found[0] : found.reduce((a, b) => (Math.abs(b.x - column!) < Math.abs(a.x - column!) ? b : a))).value
  }
  const values = (from: Piece[], pattern: RegExp) => from.flatMap((p) => [...p.text.matchAll(pattern)].map((m) => ({ value: m[1] ? null : number(m[2]), x: at(p, m.index + m[0].length / 2) })))
  const nutrient = (name: RegExp) => {
    for (const p of pieces) {
      const m = name.exec(p.text)
      if (!m) continue
      const value = values([{ ...p, text: p.text.slice(m[0].length), x: at(p, m[0].length), w: p.w * (1 - m[0].length / p.text.length) }, ...beside(p)].filter((o) => o.text), /(<|less than|under)?\s*(\d+(?:[.,]\d+)?)\s*g\b/gi)
      if (value.length) { const v = pick(value); return v !== null && v <= 500 ? v : null }
    }
    return null
  }
  const energy = () => {
    const kcal = values(pieces.filter((p) => !/reference|intake|average|a day/i.test(p.text)), /(<)?\s*(\d+(?:[.,]\d+)?)\s*kcal\b/gi)
    if (kcal.length) return pick(kcal)
    for (const p of pieces) {
      const m = /\bcalories\b(?! from)/i.exec(p.text), end = m ? m.index + m[0].length : 0
      if (!m) continue
      const v = values([{ ...p, text: p.text.slice(end), x: at(p, end), w: p.w * (1 - end / p.text.length) }, ...beside(p).filter((o) => !/from fat/i.test(o.text))].filter((o) => o.text), /(<)?\s*\b(\d+(?:[.,]\d+)?)\b(?!\s*(?:%|m?g\b))/gi)
      if (v.length) return pick(v)
    }
    return null
  }

  let serving: number | null = null, unit: 'g' | 'ml' = basis === 'per_100ml' ? 'ml' : 'g', serving_name: string | null = null
  for (const p of pieces) {
    const us = /\bserv(ing|\.)? size\W*/i.exec(p.text)
    if (!us && !/\b(per|serving|portion)\b/i.test(p.text)) continue
    // On small packages the size follows the colon, as the next part of the same line.
    const text = us ? [p.text.slice(us.index + us[0].length), ...beside(p).map((o) => o.text)].find((t) => SIZE.test(t)) : p.text.replace(/\b100\s*(g|ml)\b/gi, '')
    const m = text && SIZE.exec(text)
    if (!m) continue
    serving = number(m[1]); unit = m[2].toLowerCase() as 'g' | 'ml'
    if (us) serving_name = text.split('(')[0].replace(SIZE, '').trim() || null
    break
  }

  const kcal = energy()
  const facts = { kcal: kcal !== null && kcal <= 5000 ? kcal : null, protein_g: nutrient(NAMES.protein_g), carbs_g: nutrient(NAMES.carbs_g), fat_g: nutrient(NAMES.fat_g), sat_fat_g: nutrient(NAMES.sat_fat_g), fiber_g: nutrient(NAMES.fiber_g) }
  return Object.values(facts).every((v) => v === null) ? null : { basis, serving, unit, serving_name, ...facts }
}
