import { expect, it } from 'vitest'
import { readLabel, type TextLine } from './label.ts'

/** Rows of a label as the phone reports them: each cell is [text, x], rows are 30 apart and 20 high. */
const lines = (rows: [string, number][][], slope = 0): TextLine[] => rows.flatMap((cells, r) => cells.map(([text, x]) => {
  const w = text.length * 10, y = 100 + r * 30 + slope * x
  return { text, x, y, w, h: 20, rise: slope * w }
}))
const US: [string, number][][] = [
  [['Nutrition Facts', 0]], [['8 servings per container', 0]], [['Serving size', 0], ['2/3 cup (55g)', 300]], [['Amount per serving', 0]], [['Calories', 0], ['230', 350]], [['% Daily Value*', 300]],
  [['Total Fat 8g', 0], ['10%', 400]], [['Saturated Fat 1g', 20], ['5%', 400]], [['Trans Fat 0g', 20]], [['Cholesterol 0mg', 0], ['0%', 400]], [['Sodium 160mg', 0], ['7%', 400]],
  [['Total Carbohydrate 37g', 0], ['13%', 400]], [['Dietary Fiber 4g', 20], ['14%', 400]], [['Total Sugars 12g', 20]], [['Protein 3g', 0]],
  [['* The % Daily Value tells you how much a nutrient adds. 2,000 calories a day is used for advice.', 0]],
]
const values = { kcal: 230, fat_g: 8, sat_fat_g: 1, carbs_g: 37, fiber_g: 4, protein_g: 3 }

it('reads a US label per serving', () => {
  expect(readLabel(lines(US))).toEqual({ basis: 'per_serving', serving: 55, unit: 'g', serving_name: '2/3 cup', ...values })
})
it('reads the same from a photo taken at a slight angle', () => {
  for (const slope of [0.08, -0.08]) expect(readLabel(lines(US, slope))).toMatchObject({ serving: 55, ...values })
})
it('takes the serving column when the label also lists the whole package', () => {
  expect(readLabel(lines([[['Serving size', 0], ['1 cup (240mL)', 300]], [['Per serving', 200], ['Per container', 400]], [['Calories', 0], ['110', 200], ['220', 400]], [['Total Fat', 0], ['2.5g', 200], ['3%', 280], ['5g', 400], ['6%', 460]], [['Protein', 0], ['8g', 200], ['16g', 400]]])))
    .toMatchObject({ basis: 'per_serving', serving: 240, unit: 'ml', serving_name: '1 cup', kcal: 110, fat_g: 2.5, protein_g: 8, carbs_g: null })
})
it('reads the 100 g column of a European label, wherever it stands', () => {
  const eu = (a: number, b: number) => lines([[['Per 100g', a], ['Per 30g serving', b]], [['Energy', 0], ['2252kJ/539kcal', a - 40], ['676kJ/162kcal', b]], [['Fat', 0], ['30,9g', a], ['9,3g', b]], [['of which saturates', 0], ['10.6g', a], ['3.2g', b]], [['Carbohydrate', 0], ['57.5g', a], ['17.3g', b]], [['Fibre', 0], ['<0.5g', a], ['<0.5g', b]], [['Protein', 0], ['6.3g', a], ['1.9g', b]], [['Reference intake of an average adult (8400kJ/2000kcal)', 0]]])
  for (const [a, b] of [[300, 500], [500, 260]]) expect(readLabel(eu(a, b))).toEqual({ basis: 'per_100g', serving: 30, unit: 'g', serving_name: null, kcal: 539, fat_g: 30.9, sat_fat_g: 10.6, carbs_g: 57.5, fiber_g: null, protein_g: 6.3 })
})
it('reads energy printed on two lines, and drinks per 100 ml', () => {
  expect(readLabel(lines([[['Per 100 ml', 300]], [['Energy', 0], ['180 kJ', 300]], [['42 kcal', 300]], [['Fat', 0], ['0 g', 300]], [['Carbohydrate', 0], ['10.6 g', 300]]]))).toMatchObject({ basis: 'per_100ml', kcal: 42, fat_g: 0, carbs_g: 10.6, protein_g: null })
})
it('reads the running text of a small package', () => {
  expect(readLabel(lines([[['Serv. size: 1 bar (40g), Amount per serving: Calories 190, Total Fat 7g (9% DV),', 0]], [['Sat. Fat 2.5g (13% DV), Trans Fat 0g, Total Carb. 22g (8% DV), Fiber 3g (11% DV), Protein 10g', 0]]])))
    .toEqual({ basis: 'per_serving', serving: 40, unit: 'g', serving_name: '1 bar', kcal: 190, fat_g: 7, sat_fat_g: 2.5, carbs_g: 22, fiber_g: 3, protein_g: 10 })
})
it('leaves out what it cannot be sure of', () => {
  // "8g" misread as "89" has no unit left; "Less than 1g" is not a value; the letter O before a unit is a zero.
  expect(readLabel(lines([[['Calories 100', 0], ['Calories from Fat 70', 300]], [['Total Fat 89', 0], ['10%', 400]], [['Saturated Fat Og', 0]], [['Dietary Fiber less than 1g', 0]], [['Protein 5g', 0]]])))
    .toMatchObject({ kcal: 100, fat_g: null, sat_fat_g: 0, fiber_g: null, protein_g: 5 })
  expect(readLabel(lines([[['Calories 6000 kcal', 0]], [['Protein 900g', 0]]]))).toBeNull()
})
it('says nothing was found when the photo is not a label', () => {
  expect(readLabel([])).toBeNull()
  expect(readLabel(lines([[['Crunchy peanut butter', 0]], [['Net wt 16 oz (454g)', 0]], [['7g protein per serving', 0]]]))).toBeNull()
})
