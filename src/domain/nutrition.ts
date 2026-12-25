import { round } from './units.ts'

export const NUTRIENTS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'sat_fat_g', 'fiber_g'] as const
export type Nutrient = (typeof NUTRIENTS)[number]
/** Null means the source did not state the value. It is never treated as zero without saying so. */
export type Nutrition = Record<Nutrient, number | null>
export type FoodUnit = 'g' | 'ml' | 'serving'
export interface FoodFacts extends Nutrition {
  basis: 'per_100g' | 'per_100ml' | 'per_serving'
  serving_g: number | null
  serving_ml: number | null
}

/** How many multiples of the food's basis a quantity is, or null when the label gives no valid conversion. */
function factor(f: FoodFacts, quantity: number, unit: FoodUnit): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null
  const { serving_g: g, serving_ml: ml } = f
  if (f.basis === 'per_serving') {
    if (unit === 'serving') return quantity
    const size = unit === 'g' ? g : ml
    return size ? quantity / size : null
  }
  const own = f.basis === 'per_100g' ? 'g' : 'ml'
  const [ownServing, otherServing] = own === 'g' ? [g, ml] : [ml, g]
  if (unit === own) return quantity / 100
  if (unit === 'serving') return ownServing ? (quantity * ownServing) / 100 : null
  return ownServing && otherServing ? (quantity * ownServing) / otherServing / 100 : null
}

export function scaleFood(food: FoodFacts, quantity: number, unit: FoodUnit): Nutrition | null {
  const k = factor(food, quantity, unit)
  if (k === null) return null
  return Object.fromEntries(NUTRIENTS.map((n) => [n, food[n] === null ? null : round(food[n]! * k, n === 'kcal' ? 2 : 3)])) as Nutrition
}

/** Units this food can honestly be logged in. */
export const unitsFor = (food: FoodFacts): FoodUnit[] => (['serving', 'g', 'ml'] as const).filter((u) => factor(food, 1, u) !== null)

export type Totals = Record<Nutrient, number> & { incomplete: Nutrient[] }
export function sumNutrition(items: Nutrition[]): Totals {
  const sums = Object.fromEntries(NUTRIENTS.map((n) => [n, round(items.reduce((a, i) => a + (i[n] ?? 0), 0), 2)])) as Record<Nutrient, number>
  return { ...sums, incomplete: NUTRIENTS.filter((n) => items.some((i) => i[n] === null)) }
}

export function recipePerServing(items: { food: FoodFacts; quantity: number; unit: FoodUnit }[], servings: number): Nutrition | null {
  const parts = items.map((i) => scaleFood(i.food, i.quantity, i.unit))
  if (!parts.length || !(servings > 0) || parts.some((p) => p === null)) return null
  const t = sumNutrition(parts as Nutrition[])
  return Object.fromEntries(NUTRIENTS.map((n) => [n, t.incomplete.includes(n) ? null : round(t[n] / servings, 3)])) as Nutrition
}

// Targets -------------------------------------------------------------------------------------------
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active'
export type Objective = 'fat_loss' | 'muscle_gain' | 'maintenance' | 'recomposition'
const ACTIVITY: Record<Activity, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 }
/** Deliberately modest: at most a 20% deficit or a 10% surplus. */
const OBJECTIVE: Record<Objective, { energy: number; protein: number }> = {
  fat_loss: { energy: 0.8, protein: 2 }, recomposition: { energy: 0.93, protein: 2 }, maintenance: { energy: 1, protein: 1.6 }, muscle_gain: { energy: 1.1, protein: 1.8 },
}

export interface TargetInput {
  sex: 'male' | 'female' | null; age: number; heightCm: number; weightKg: number; goalWeightKg: number | null
  activity: Activity; trainingDays: number; objective: Objective
}
export interface Targets { bmr: number; tdee: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number; assumptions: string[] }

/** Mifflin-St Jeor resting energy times an activity factor. An estimate for adults, not medical advice. */
export function estimateTargets(p: TargetInput): Targets | null {
  if (!(p.age >= 18 && p.age <= 100) || !(p.heightCm >= 120 && p.heightCm <= 230) || !(p.weightKg >= 35 && p.weightKg <= 300)) return null
  const assumptions = ['Mifflin-St Jeor resting energy with a standard activity factor.']
  const offset = p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78
  if (!p.sex) assumptions.push('Sex was not given, so the midpoint of both formulas is used.')
  const bmr = Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + offset)
  const fromTraining = p.trainingDays >= 4 ? 1.55 : p.trainingDays >= 1 ? 1.375 : 1.2
  const multiplier = Math.max(ACTIVITY[p.activity], fromTraining)
  if (multiplier > ACTIVITY[p.activity]) assumptions.push(`Activity was raised to match ${p.trainingDays} training days a week.`)
  const tdee = Math.round(bmr * multiplier)
  const o = OBJECTIVE[p.objective]
  let kcal = Math.round((tdee * o.energy) / 10) * 10
  if (kcal < bmr) { kcal = Math.ceil(bmr / 10) * 10; assumptions.push('The target was raised so it does not go below resting energy needs.') }
  const reference = p.goalWeightKg ? Math.min(p.weightKg, p.goalWeightKg) : p.weightKg
  const fat_g = Math.round((kcal * 0.27) / 9)
  const protein_g = Math.min(Math.round(reference * o.protein), Math.floor((kcal * 0.4) / 4))
  return { bmr, tdee, kcal, protein_g, fat_g, carbs_g: Math.round((kcal - protein_g * 4 - fat_g * 9) / 4), assumptions }
}

// Packaged products ---------------------------------------------------------------------------------
export function isValidBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false
  const digits = [...code].map(Number)
  const check = digits.pop()!
  return (10 - (digits.reverse().reduce((s, d, i) => s + d * (i % 2 ? 1 : 3), 0) % 10)) % 10 === check
}

export interface ProductFood extends FoodFacts {
  name: string; brand: string | null; barcode: string; serving_name: string | null; ingredients: string | null
  source: 'open_food_facts'; verification: 'database'; source_url: string
}

/** Reads an Open Food Facts response. Missing or impossible values become null, never a guess. */
export function parseOffProduct(json: any): ProductFood | null {
  const p = json?.product
  const name = typeof p?.product_name === 'string' ? p.product_name.trim() : ''
  const code = String(json?.code ?? p?.code ?? '')
  if (!name || !code) return null
  const num = (v: unknown, max: number) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && n >= 0 && n <= max ? n : null }
  const n = p.nutriments ?? {}
  const grams = (key: string) => num(n[`${key}_100g`], 100)
  const kj = num(n['energy-kj_100g'] ?? n.energy_100g, 4000)
  const size = num(p.serving_quantity, 5000) || null
  const inMl = /^(ml|cl|l)$/i.test(p.serving_quantity_unit ?? '') || /\d\s*(ml|cl|l)\b/i.test(p.serving_size ?? '') || (!p.serving_size && /^(ml|cl|l)$/i.test(p.product_quantity_unit ?? ''))
  return {
    name: name.slice(0, 300), brand: p.brands?.trim() || null, barcode: code, basis: inMl ? 'per_100ml' : 'per_100g',
    kcal: num(n['energy-kcal_100g'], 950) ?? (kj === null || 'energy-kcal_100g' in n ? null : round(kj / 4.184, 1)),
    protein_g: grams('proteins'), carbs_g: grams('carbohydrates'), fat_g: grams('fat'), sat_fat_g: grams('saturated-fat'), fiber_g: grams('fiber'),
    serving_name: p.serving_size?.trim() || null, serving_g: inMl ? null : size, serving_ml: inMl ? size : null,
    ingredients: p.ingredients_text?.trim() || null, source: 'open_food_facts', verification: 'database', source_url: `https://world.openfoodfacts.org/product/${code}`,
  }
}
