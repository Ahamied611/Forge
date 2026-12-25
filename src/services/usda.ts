import { searchNames } from '../domain/foodSearch.ts'
import type { FoodFacts } from '../domain/nutrition.ts'

/** A food with official values from USDA FoodData Central. */
export interface ReferenceFood extends FoodFacts {
  fdc_id: number; name: string; brand: null; barcode: null; serving_name: string | null
  source: 'usda'; verification: 'verified'; source_url: string
}
type Num = number | null
type Entry = [id: number, name: string, kcal: number, protein: number, carbs: number, fat: number, sat: Num, fiber: Num, serving: string | null, grams: Num]

let list: Promise<{ rows: Entry[]; names: string[] }> | null = null
/** The list ships with the app (scripts/usda-foods.py), so this also works offline. It is loaded on the first search. */
const load = (fetcher: typeof fetch) => (list ??= fetcher('/usda-foods.json').then(async (r) => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const rows = (await r.json()) as Entry[]
  return { rows, names: rows.map((x) => x[1]) }
}).catch((e) => { list = null; throw e }))

export async function searchVerified(query: string, fetcher: typeof fetch = fetch): Promise<ReferenceFood[]> {
  const { rows, names } = await load(fetcher)
  return searchNames(names, query).slice(0, 60).map((i) => {
    const [fdc_id, name, kcal, protein_g, carbs_g, fat_g, sat_fat_g, fiber_g, serving_name, serving_g] = rows[i]
    return { fdc_id, name, brand: null, barcode: null, basis: 'per_100g', kcal, protein_g, carbs_g, fat_g, sat_fat_g, fiber_g, serving_name, serving_g, serving_ml: null, source: 'usda', verification: 'verified', source_url: `https://fdc.nal.usda.gov/food-details/${fdc_id}/nutrients` }
  })
}
