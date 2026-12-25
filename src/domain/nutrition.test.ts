import { describe, expect, it } from 'vitest'
import { estimateTargets, isValidBarcode, parseOffProduct, recipePerServing, scaleFood, sumNutrition, type FoodFacts } from './nutrition.ts'

const oats: FoodFacts = { basis: 'per_100g', kcal: 380, protein_g: 13, carbs_g: 60, fat_g: 7, sat_fat_g: null, fiber_g: 10, serving_g: 40, serving_ml: null }
const milk: FoodFacts = { basis: 'per_100ml', kcal: 50, protein_g: 3.4, carbs_g: 4.8, fat_g: 1.8, sat_fat_g: 1.1, fiber_g: 0, serving_g: null, serving_ml: 250 }
const bar: FoodFacts = { basis: 'per_serving', kcal: 200, protein_g: 20, carbs_g: 21, fat_g: 8, sat_fat_g: null, fiber_g: null, serving_g: null, serving_ml: null }

describe('servings', () => {
  it('scales by grams, millilitres and servings', () => {
    expect(scaleFood(oats, 50, 'g')).toMatchObject({ kcal: 190, protein_g: 6.5, fiber_g: 5 })
    expect(scaleFood(oats, 2, 'serving')!.kcal).toBe(304)
    expect(scaleFood(milk, 1.5, 'serving')!.kcal).toBeCloseTo(187.5)
    expect(scaleFood(bar, 0.5, 'serving')!.kcal).toBe(100)
  })
  it('keeps an unknown nutrient unknown instead of zero', () => {
    expect(scaleFood(oats, 100, 'g')!.sat_fat_g).toBeNull()
  })
  it('refuses to turn millilitres into grams without a stated density', () => {
    expect(scaleFood(oats, 100, 'ml')).toBeNull()
    expect(scaleFood(milk, 100, 'g')).toBeNull()
    expect(scaleFood(bar, 100, 'g')).toBeNull()
  })
  it('converts through the serving when the label gives both', () => {
    const oil: FoodFacts = { ...oats, kcal: 900, serving_g: 13.6, serving_ml: 15 }
    expect(scaleFood(oil, 15, 'ml')!.kcal).toBeCloseTo(122.4)
    expect(scaleFood({ ...bar, serving_g: 60 }, 30, 'g')!.kcal).toBe(100)
  })
  it('refuses invalid quantities', () => {
    for (const q of [0, -1, NaN, Infinity]) expect(scaleFood(oats, q, 'g')).toBeNull()
  })
})

describe('totals', () => {
  it('adds entries and reports which nutrients are incomplete', () => {
    const t = sumNutrition([scaleFood(oats, 100, 'g')!, scaleFood(bar, 1, 'serving')!])
    expect(t).toMatchObject({ kcal: 580, protein_g: 33, carbs_g: 81, fat_g: 15, fiber_g: 10 })
    expect(t.incomplete).toEqual(['sat_fat_g', 'fiber_g'])
  })
  it('is zero and complete for an empty day', () => {
    expect(sumNutrition([])).toMatchObject({ kcal: 0, protein_g: 0, incomplete: [] })
  })
  it('does not drift over many small entries', () => {
    expect(sumNutrition(Array.from({ length: 1000 }, () => ({ ...scaleFood(bar, 1, 'serving')!, kcal: 0.1 }))).kcal).toBe(100)
  })
  it('divides a recipe by its servings', () => {
    const r = recipePerServing([{ food: oats, quantity: 100, unit: 'g' }, { food: milk, quantity: 200, unit: 'ml' }], 2)!
    expect(r.kcal).toBe(240)
    expect(r.sat_fat_g).toBeNull() // oats does not state it, so the recipe cannot
    expect(recipePerServing([{ food: oats, quantity: 100, unit: 'ml' }], 2)).toBeNull()
  })
})

describe('calorie and macro estimates', () => {
  const p = { sex: 'male' as const, age: 30, heightCm: 180, weightKg: 80, goalWeightKg: null, activity: 'moderate' as const, trainingDays: 4, objective: 'maintenance' as const }
  it('uses Mifflin-St Jeor', () => {
    const t = estimateTargets(p)!
    expect(t.bmr).toBe(1780) // 10*80 + 6.25*180 - 5*30 + 5
    expect(t.tdee).toBe(2759) // x 1.55
    expect(t.kcal).toBe(2760)
  })
  it('applies modest changes per objective', () => {
    const k = (objective: any) => estimateTargets({ ...p, objective })!.kcal
    expect(k('fat_loss')).toBeLessThan(k('recomposition'))
    expect(k('recomposition')).toBeLessThan(k('maintenance'))
    expect(k('maintenance')).toBeLessThan(k('muscle_gain'))
    expect(k('fat_loss')).toBeGreaterThanOrEqual(2759 * 0.8 - 10)
    expect(k('muscle_gain')).toBeLessThanOrEqual(2759 * 1.1 + 10)
  })
  it('never sets a target below resting needs', () => {
    const t = estimateTargets({ ...p, sex: 'female', age: 60, heightCm: 155, weightKg: 50, activity: 'sedentary', trainingDays: 0, objective: 'fat_loss' })!
    expect(t.kcal).toBeGreaterThanOrEqual(t.bmr)
  })
  it('uses the midpoint of both formulas, and says so, when sex is not given', () => {
    const t = estimateTargets({ ...p, sex: null })!
    expect(t.bmr).toBe(1697)
    expect(t.assumptions.join(' ')).toMatch(/sex/i)
  })
  it('has macros that add up to the calories', () => {
    for (const objective of ['fat_loss', 'muscle_gain', 'maintenance', 'recomposition'] as const) {
      const t = estimateTargets({ ...p, objective })!
      expect(Math.abs(t.protein_g * 4 + t.carbs_g * 4 + t.fat_g * 9 - t.kcal)).toBeLessThanOrEqual(6)
    }
  })
  it('gives no estimate for minors or impossible inputs', () => {
    expect(estimateTargets({ ...p, age: 16 })).toBeNull()
    expect(estimateTargets({ ...p, weightKg: 0 })).toBeNull()
  })
})

describe('barcodes', () => {
  it('checks the check digit', () => {
    expect(isValidBarcode('3017620422003')).toBe(true) // EAN-13
    expect(isValidBarcode('036000291452')).toBe(true) // UPC-A
    expect(isValidBarcode('96385074')).toBe(true) // EAN-8
    for (const bad of ['3017620422004', '123', 'abcdefgh', '', '30176204220031']) expect(isValidBarcode(bad)).toBe(false)
  })
})

describe('Open Food Facts products', () => {
  const base = { code: '3017620422003', product: { product_name: 'Spread', brands: 'Brand', serving_size: '15 g', serving_quantity: 15, serving_quantity_unit: 'g', ingredients_text: 'Sugar',
    nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, 'saturated-fat_100g': 10.6 } } }
  it('maps the fields and leaves missing ones empty', () => {
    expect(parseOffProduct(base)).toMatchObject({ name: 'Spread', brand: 'Brand', barcode: '3017620422003', basis: 'per_100g', kcal: 539, protein_g: 6.3, sat_fat_g: 10.6, fiber_g: null, serving_g: 15, serving_ml: null, ingredients: 'Sugar', source: 'open_food_facts', verification: 'database' })
  })
  it('converts kilojoules when kcal is missing', () => {
    const p = structuredClone(base) as any; delete p.product.nutriments['energy-kcal_100g']; p.product.nutriments['energy-kj_100g'] = 2252
    expect(parseOffProduct(p)!.kcal).toBeCloseTo(538.2, 1)
  })
  it('treats a drink as per 100 ml', () => {
    const p = structuredClone(base) as any; Object.assign(p.product, { serving_size: '330 ml', serving_quantity: 330, serving_quantity_unit: 'ml' })
    expect(parseOffProduct(p)).toMatchObject({ basis: 'per_100ml', serving_ml: 330, serving_g: null })
  })
  it('drops impossible values instead of trusting them', () => {
    const p = structuredClone(base) as any; Object.assign(p.product.nutriments, { proteins_100g: 630, fat_100g: -1, 'energy-kcal_100g': 'lots' })
    expect(parseOffProduct(p)).toMatchObject({ protein_g: null, fat_g: null, kcal: null })
  })
  it('returns nothing for an unknown product or a nameless one', () => {
    expect(parseOffProduct({ status: 0 })).toBeNull()
    expect(parseOffProduct({ code: '1', product: { product_name: ' ' } })).toBeNull()
    expect(parseOffProduct(null)).toBeNull()
  })
})
