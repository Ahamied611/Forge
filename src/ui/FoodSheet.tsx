import { BadgeCheck, Camera, ChefHat, Plus, ScanBarcode, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import * as repo from '../data/repo.ts'
import { MEALS, type Draft, type Meal, type Row } from '../data/schema.ts'
import { NUTRIENTS, scaleFood, unitsFor, type FoodFacts, type FoodUnit, type Nutrient, type ProductFood } from '../domain/nutrition.ts'
import { formatNumber, parseNumber } from '../domain/units.ts'
import { NATIVE } from '../services/device.ts'
import { readLabelPhoto } from '../services/label.ts'
import { lookupBarcode, searchAsTyped, type Lookup } from '../services/products.ts'
import { searchVerified, type ReferenceFood } from '../services/usda.ts'
import { PREVIEW } from '../services/session.ts'
import { useForge, useLive } from './context.tsx'
import { Button, Card, Empty, Field, IconButton, Segmented, Select, Sheet, Tag } from './kit.tsx'
import { LabelCamera } from './LabelCamera.tsx'
import { Scanner } from './Scanner.tsx'

export const MEAL_NAMES: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' }
export const NUTRIENT_NAMES: Record<Nutrient, string> = { kcal: 'Energy', protein_g: 'Protein', carbs_g: 'Carbs', fat_g: 'Fat', sat_fat_g: 'Saturated fat', fiber_g: 'Fiber' }
const BASIS = { per_100g: 'per 100 g', per_100ml: 'per 100 ml', per_serving: 'per serving' }
const UNIT_NAMES: Record<FoodUnit, string> = { g: 'g', ml: 'ml', serving: 'Servings' }

/** The one mark for official values. Nothing crowd-sourced or typed in by hand gets it. */
export const Verified = () => <span className="inline-flex items-center gap-1 text-sm text-accent-ink"><BadgeCheck size={16} strokeWidth={1.75} aria-hidden />Verified</span>

/** Where the numbers come from, so database values, own entries and estimates are never confused. */
export function Quality({ source, verification }: Pick<repo.Food, 'source' | 'verification'>) {
  if (verification === 'verified') return <Verified />
  if (verification === 'estimated') return <Tag tone="amber">Estimate</Tag>
  if (source === 'usda') return <Tag>Corrected by you</Tag>
  if (source === 'open_food_facts') return verification === 'database' ? <Tag tone="amber">Not verified</Tag> : <Tag>Corrected by you</Tag>
  return <Tag>{source === 'recipe' ? 'Your recipe' : 'Entered by you'}</Tag>
}

type View = { at: 'list' } | { at: 'scan' } | { at: 'missed'; lookup: Exclude<Lookup, { status: 'found' }> } | { at: 'label'; barcode?: string } | { at: 'form'; food?: repo.Food; barcode?: string; photo?: Blob } | { at: 'food'; id: string } | { at: 'recipe'; id: string } | { at: 'recipe-form'; recipe?: Row<'recipes'> }

export function FoodSheet({ meal: initial, date, scan, onClose }: { meal: Meal; date: string; scan?: boolean; onClose: () => void }) {
  const { db, attempt, toast } = useForge()
  const [view, setView] = useState<View>(scan ? { at: 'scan' } : { at: 'list' })
  const [meal, setMeal] = useState(initial)
  const [busy, setBusy] = useState(false)
  const look = async (code: string) => {
    if (busy) return
    setBusy(true)
    const r = await lookupBarcode(db, code).finally(() => setBusy(false))
    setView(r.status === 'found' ? { at: 'food', id: r.food.id } : { at: 'missed', lookup: r })
  }
  // Search results leave out serving sizes, so the full product is fetched. Without a connection, the result itself still works.
  const pick = async (p: ProductFood) => {
    if (busy) return
    setBusy(true)
    const r = await lookupBarcode(db, p.barcode!).finally(() => setBusy(false))
    await attempt((r.status === 'found' ? Promise.resolve(r.food) : repo.saveFood(db, { ...p, fetched_at: new Date().toISOString() })).then((f) => setView({ at: 'food', id: f.id })))
  }
  const title = { list: `Add to ${MEAL_NAMES[meal].toLowerCase()}`, scan: 'Scan a product', missed: 'Product not found', label: 'Photo of the label', form: 'food' in view && view.food ? 'Correct food' : 'New food', food: 'Log food', recipe: 'Log recipe', 'recipe-form': 'Recipe' }[view.at]
  // The iOS app can read a label, so a new food starts with its camera. The web app starts with the empty form.
  const create = (barcode?: string) => setView({ at: NATIVE ? 'label' : 'form', barcode })
  const logged = () => { toast(`Added to ${MEAL_NAMES[meal].toLowerCase()}`); onClose() }
  return (
    <Sheet title={title} onClose={onClose}>
      {view.at === 'list' && <FoodList onOpen={setView} onCreate={() => create()} onProduct={pick} onVerified={(f) => attempt(repo.saveReferenceFood(db, f).then((x) => setView({ at: 'food', id: x.id })))} />}
      {view.at === 'scan' && (busy ? <p role="status" className="py-10 text-center text-soft">Looking up the product</p> : <Scanner onCode={look} />)}
      {view.at === 'missed' && (
        <div className="grid gap-4">
          <p className="text-soft">{view.lookup.status === 'unavailable' ? <>Open Food Facts could not be reached for <span className="num">{view.lookup.barcode}</span>. {PREVIEW ? 'This design preview cannot contact it; the installed app can. You can enter the label yourself.' : 'Check your connection and try again, or enter the label yourself.'}</> : view.lookup.status === 'invalid' ? 'That is not a valid product barcode.' : <><span className="num">{view.lookup.barcode}</span> is not in Open Food Facts. You can enter the values from the label.</>}</p>
          <div className="grid grid-cols-2 gap-3"><Button onClick={() => (view.lookup.status === 'unavailable' ? look(view.lookup.barcode) : setView({ at: 'scan' }))}>Try again</Button><Button variant="primary" onClick={() => create(view.lookup.barcode)}>Enter it yourself</Button></div>
        </div>
      )}
      {view.at === 'label' && <LabelCamera onPhoto={(photo) => setView({ at: 'form', barcode: view.barcode, photo })} onSkip={() => setView({ at: 'form', barcode: view.barcode })} />}
      {view.at === 'form' && <FoodForm food={view.food} barcode={view.barcode} photo={view.photo} onSaved={(id) => setView({ at: 'food', id })} />}
      {view.at === 'food' && <LogFood id={view.id} meal={meal} setMeal={setMeal} date={date} onEdit={(food) => setView({ at: 'form', food })} onLogged={logged} />}
      {view.at === 'recipe' && <LogRecipe id={view.id} meal={meal} setMeal={setMeal} date={date} onEdit={(recipe) => setView({ at: 'recipe-form', recipe })} onLogged={logged} />}
      {view.at === 'recipe-form' && <RecipeForm recipe={view.recipe} onSaved={(id) => setView({ at: 'recipe', id })} />}
    </Sheet>
  )
}

const FEW = 6
function FoodList({ onOpen, onCreate, onProduct, onVerified }: { onOpen: (v: View) => void; onCreate: () => void; onProduct: (p: ProductFood) => void; onVerified: (f: ReferenceFood) => void }) {
  const { db, attempt } = useForge()
  const [q, setQ] = useState('')
  const [online, setOnline] = useState<ProductFood[] | 'busy' | 'unavailable' | null>(null)
  const foods = useLive((d) => repo.listFoods(d)) ?? []
  const recent = useLive((d) => repo.recentFoods(d)) ?? []
  const recipes = useLive(async (d) => (await d.recipes.toArray()).filter((r) => !r.deleted_at)) ?? []
  const text = q.trim().toLowerCase(), hit = (s: string | null) => !!s?.toLowerCase().includes(text)
  const mine = text ? foods.filter((f) => hit(f.name) || hit(f.brand)) : [...new Map([...foods.filter((f) => f.is_favorite), ...recent].map((f) => [f.id, f])).values()]
  const [official, setOfficial] = useState<{ for: string; foods: ReferenceFood[] } | null>(null), [all, setAll] = useState<string | null>(null)
  useEffect(() => {
    if (text.length < 2) return setOfficial(null)
    let current = true
    searchVerified(text).then((foods) => { if (current) setOfficial({ for: text, foods }) }, (e) => { console.warn('The USDA list could not be read', e); if (current) setOfficial(null) })
    return () => { current = false }
  }, [text])
  const [tries, setTries] = useState(0), searchable = text.length >= 3
  useEffect(() => {
    if (!searchable) return setOnline(null)
    const typing = new AbortController()
    setOnline('busy')
    void searchAsTyped(text, typing.signal).then((r) => { if (r && !typing.signal.aborted) setOnline(r.status === 'ok' ? r.foods : 'unavailable') })
    return () => typing.abort()
  }, [text, searchable, tries])
  const line = 'flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left'
  const energy = (f: { kcal: number | null; basis: keyof typeof BASIS }) => <span className="shrink-0 text-right"><span className="num block">{f.kcal === null ? '?' : formatNumber(f.kcal, 0)}</span><span className="block text-xs text-mute">{BASIS[f.basis]}</span></span>
  return (
    <>
      <form className="sticky top-0 z-10 bg-panel pb-3" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur() }}>
        <input type="search" enterKeyHint="search" placeholder="Search foods" aria-label="Search foods" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 w-full rounded-control border border-line bg-card px-3" />
      </form>
      <div className="grid grid-cols-3 gap-2">
        <Button className="!px-1 text-sm" onClick={() => onOpen({ at: 'scan' })}><ScanBarcode size={18} strokeWidth={1.5} />Scan</Button>
        <Button className="!px-1 text-sm" onClick={onCreate}><Plus size={18} strokeWidth={1.5} />Create food</Button>
        <Button className="!px-1 text-sm" onClick={() => onOpen({ at: 'recipe-form' })}><ChefHat size={18} strokeWidth={1.5} />Recipe</Button>
      </div>
      <h3 className="mt-5 mb-1 text-sm text-mute">{text ? 'Your foods' : 'Favorites and recent'}</h3>
      {recipes.filter((r) => !text || hit(r.name)).map((r) => <button key={r.id} type="button" className={line} onClick={() => onOpen({ at: 'recipe', id: r.id })}><span className="flex-1">{r.name}</span><span className="text-sm text-mute">Recipe</span></button>)}
      {mine.map((f) => (
        <div key={f.id} className="flex items-center border-t border-line first:border-0">
          <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={() => onOpen({ at: 'food', id: f.id })}><span className="min-w-0 flex-1"><span className="block truncate">{f.name}</span><span className="block truncate text-sm text-mute">{f.brand ?? (f.source === 'open_food_facts' ? 'Open Food Facts' : f.source === 'usda' ? 'USDA' : 'Your food')}</span><Quality {...f} /></span>{energy(f)}</button>
          <IconButton label={f.is_favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={f.is_favorite} onClick={() => attempt(repo.patch(db, 'foods', f.id, { is_favorite: !f.is_favorite }))}><Star size={18} strokeWidth={1.5} className={f.is_favorite ? 'fill-accent-ink text-accent-ink' : ''} /></IconButton>
        </div>))}
      {mine.length === 0 && <Empty>{text ? 'None of your saved foods match.' : 'Foods you log show up here for one-tap logging.'}</Empty>}
      {official && official.foods.length > 0 && <><h3 className="mt-5 mb-1 text-sm text-mute">Verified by the USDA</h3>
        {(all === text ? official.foods : official.foods.slice(0, FEW)).map((f) => <button key={f.fdc_id} type="button" className={line} onClick={() => onVerified(f)}><span className="min-w-0 flex-1"><span className="line-clamp-2">{f.name}</span><Verified /></span>{energy(f)}</button>)}
        {all !== text && official.foods.length > FEW && <Button className="mt-1 w-full" onClick={() => setAll(text)}>Show {official.foods.length - FEW} more verified foods</Button>}</>}
      {online === 'busy' && <p role="status" className="py-4 text-soft">Searching Open Food Facts</p>}
      {online === 'unavailable' && <p className="py-4 text-amber">{PREVIEW ? 'This design preview cannot contact Open Food Facts; the installed app can.' : 'Open Food Facts could not be reached.'} Your own foods still work. {!PREVIEW && <button type="button" className="min-h-11 px-1 underline underline-offset-4" onClick={() => setTries(tries + 1)}>Try again</button>}</p>}
      {Array.isArray(online) && <><h3 className="mt-5 mb-1 text-sm text-mute">Open Food Facts</h3><p className="mb-2 text-sm text-soft">Brand products typed in by volunteers. Compare them with the label.</p>{online.length === 0 && <Empty>No products matched.</Empty>}{online.map((p) => <button key={p.barcode} type="button" className={line} onClick={() => onProduct(p)}><span className="min-w-0 flex-1"><span className="block truncate">{p.name}</span><span className="block truncate text-sm text-mute">{p.brand ?? 'No brand stated'}</span><Quality {...p} /></span>{energy(p)}</button>)}</>}
    </>
  )
}

const LABELS: Record<Nutrient, string> = { kcal: 'Calories', protein_g: 'Protein (g)', carbs_g: 'Carbs (g)', fat_g: 'Fat (g)', sat_fat_g: 'Saturated fat (g)', fiber_g: 'Fiber (g)' }
function FoodForm({ food, barcode, photo, onSaved }: { food?: repo.Food; barcode?: string; photo?: Blob; onSaved: (id: string) => void }) {
  const { db, attempt } = useForge()
  const [v, setV] = useState<Record<string, string>>({ name: food?.name ?? '', brand: food?.brand ?? '', barcode: food?.barcode ?? barcode ?? '', serving_name: food?.serving_name ?? '', serving: String(food?.serving_g ?? food?.serving_ml ?? ''), ...Object.fromEntries(NUTRIENTS.map((n) => [n, String(food?.[n] ?? '')])) })
  const [basis, setBasis] = useState(food?.basis ?? 'per_100g')
  const [estimated, setEstimated] = useState(food?.verification === 'estimated')
  const [servingIn, setServingIn] = useState<'g' | 'ml'>(food?.serving_ml && !food.serving_g ? 'ml' : 'g')
  const [label, setLabel] = useState<'reading' | 'failed' | 'none' | { missing: Nutrient[] }>()
  const readPhoto = async (photo?: Blob) => {
    if (!photo) return
    setLabel('reading')
    try {
      const r = await readLabelPhoto(photo)
      if (!r) return setLabel('none')
      // Every value is replaced, so numbers from the photo never mix with older ones on another basis.
      setV((now) => ({ ...now, serving: String(r.serving ?? ''), serving_name: r.serving_name ?? '', ...Object.fromEntries(NUTRIENTS.map((n) => [n, String(r[n] ?? '')])) }))
      setBasis(r.basis); setServingIn(r.unit); setEstimated(false)
      setLabel({ missing: NUTRIENTS.filter((n) => r[n] === null) })
    } catch (e) { console.warn('The label could not be read', e); setLabel('failed') }
  }
  useEffect(() => { void readPhoto(photo) }, [photo])
  const num = (k: string, max = 9999) => (v[k].trim() ? parseNumber(v[k], max) : null)
  const bad = (k: string, max?: number) => !!v[k].trim() && num(k, max) === null
  const bind = (k: string) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) })
  const code = v.barcode.trim(), codeBad = !!code && !/^\d{8,14}$/.test(code)
  const kcal = num('kcal'), fromMacros = (num('protein_g') ?? 0) * 4 + (num('carbs_g') ?? 0) * 4 + (num('fat_g') ?? 0) * 9
  const off = kcal !== null && ['protein_g', 'carbs_g', 'fat_g'].every((k) => num(k) !== null) && Math.abs(fromMacros - kcal) > Math.max(40, kcal * 0.25)
  const ok = v.name.trim() && kcal !== null && !NUTRIENTS.some((n) => bad(n, n === 'kcal' ? 9999 : 1000)) && !bad('serving') && !codeBad
  const servingUnit = basis === 'per_100ml' ? 'ml' : basis === 'per_100g' ? 'g' : servingIn
  const save = () => attempt((async () => {
    const size = num('serving') || null, liquid = servingUnit === 'ml'
    const row: Draft<'foods'> = { name: v.name.trim(), brand: v.brand.trim() || null, barcode: code || null, basis, serving_name: v.serving_name.trim() || null, serving_g: liquid ? null : size, serving_ml: liquid ? size : null, ...Object.fromEntries(NUTRIENTS.map((n) => [n, num(n)])) }
    const saved = food ? await repo.correctFood(db, food.id, row) : await repo.saveFood(db, { ...row, source: estimated ? 'estimated' : 'manual', verification: estimated ? 'estimated' : 'manual' })
    onSaved(saved.id)
  })())
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ok) void save() }}>
      {NATIVE && <div className="grid gap-2">
        <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control bg-raised px-4 focus-within:outline-2 focus-within:outline-accent-ink"><Camera size={18} strokeWidth={1.5} aria-hidden />{label ? 'Use another photo' : 'Photo of the nutrition label'}
          <input type="file" data-dense accept="image/*" className="sr-only" disabled={label === 'reading'} onChange={(e) => { void readPhoto(e.target.files?.[0]); e.target.value = '' }} /></label>
        <p role="status" className={`text-sm ${typeof label === 'object' || label === 'none' || label === 'failed' ? 'text-amber' : 'text-mute'}`}>{!label ? 'Fills in the numbers below. The photo stays on your phone and is not saved.'
          : label === 'reading' ? 'Reading the label' : label === 'failed' ? 'That photo could not be read. Try again, or type the values in.' : label === 'none' ? 'No nutrition label was found in that photo. Hold the phone straight above the label, fill the frame with it, and try again.'
          : `Compare every number with the label before you save.${label.missing.length ? ` Not found: ${label.missing.map((n) => NUTRIENT_NAMES[n]).join(', ')}.` : ''}`}</p>
      </div>}
      <Field label="Name" {...bind('name')} />
      <Segmented label="Values are" value={basis} onChange={setBasis} options={[['per_100g', 'Per 100 g'], ['per_100ml', 'Per 100 ml'], ['per_serving', 'Per serving']]} />
      <div className="grid grid-cols-2 gap-3">{NUTRIENTS.map((n) => <Field key={n} label={LABELS[n]} inputMode="decimal" error={bad(n, n === 'kcal' ? 9999 : 1000) ? 'Check this number' : undefined} {...bind(n)} />)}</div>
      {off && <p className="text-sm text-amber">The macros add up to about {formatNumber(fromMacros, 0)} kcal. Check the label if that looks wrong.</p>}
      {basis === 'per_serving' && <Segmented label="Serving measured in" value={servingIn} onChange={setServingIn} options={[['g', 'Grams'], ['ml', 'Milliliters']]} />}
      <div className="grid grid-cols-2 gap-3"><Field label={`One serving (${servingUnit})`} inputMode="decimal" error={bad('serving') ? 'Check this number' : undefined} {...bind('serving')} /><Field label="Serving called" placeholder="1 cup" {...bind('serving_name')} /><Field label="Brand" {...bind('brand')} /><Field label="Barcode" inputMode="numeric" error={codeBad ? '8 to 14 digits' : undefined} {...bind('barcode')} /></div>
      {!food && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-accent" data-dense checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />These values are my estimate</label>}
      <p className="text-sm text-mute">Leave a value empty if the label does not state it. Empty is not counted as zero.</p>
      <Button type="submit" variant="primary" disabled={!ok}>Save food</Button>
    </form>
  )
}

const Preview = ({ values }: { values: Record<Nutrient, number | null> | null }) => (
  <div className="grid grid-cols-4 gap-2 rounded-control bg-raised p-3 text-center">{(['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).map((n) => <div key={n}><div className="num text-lg" data-testid={n === 'kcal' ? 'preview-kcal' : undefined}>{!values ? '-' : values[n] === null ? '?' : formatNumber(values[n]!, 0)}</div><div className="text-xs text-mute">{n === 'kcal' ? 'kcal' : NUTRIENT_NAMES[n]}</div></div>)}</div>
)
const MealSelect = ({ meal, setMeal }: { meal: Meal; setMeal: (m: Meal) => void }) => <Select label="Meal" value={meal} onChange={(m) => setMeal(m as Meal)} options={MEALS.map((m) => [m, MEAL_NAMES[m]])} />

const SOURCE_NOTE: Partial<Record<repo.Food['verification'], string>> = { verified: 'Official USDA values', database: 'Open Food Facts, entered by volunteers' }
interface LogProps<T> { id: string; meal: Meal; setMeal: (m: Meal) => void; date: string; onEdit: (x: T) => void; onLogged: () => void }
function LogFood(p: LogProps<repo.Food>) {
  const food = useLive((d) => d.foods.get(p.id), [p.id])
  return food ? <LogFoodForm key={food.updated_at} food={food} {...p} /> : null
}
function LogFoodForm({ food, meal, setMeal, date, onEdit, onLogged }: LogProps<repo.Food> & { food: repo.Food }) {
  const { db, attempt } = useForge()
  const units = unitsFor(food as FoodFacts)
  const [unit, setUnit] = useState<FoodUnit>(units[0] ?? 'serving')
  const [text, setText] = useState(units[0] === 'serving' ? '1' : '100')
  const [entryId] = useState(() => crypto.randomUUID()) // a double tap logs once
  const [busy, setBusy] = useState(false)
  const q = parseNumber(text), values = q ? scaleFood(food as FoodFacts, q, unit) : null
  const unstated = NUTRIENTS.filter((n) => food[n] === null)
  const log = async () => { setBusy(true); const ok = await attempt(repo.logFood(db, { id: entryId, foodId: food.id, quantity: q!, unit, meal, date })); setBusy(false); if (ok) onLogged() }
  return (
    <div className="grid gap-4">
      <div><h3 className="text-xl font-medium">{food.name}</h3>{food.brand && <p className="text-soft">{food.brand}</p>}<div className="mt-1 flex items-center justify-between"><span className="grid"><Quality {...food} />{SOURCE_NOTE[food.verification] && <span className="text-sm text-mute">{SOURCE_NOTE[food.verification]}</span>}</span><button type="button" className="min-h-11 shrink-0 px-2 text-sm text-soft underline underline-offset-4" onClick={() => onEdit(food)}>Correct values</button></div></div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} error={text.trim() && !values ? 'Enter an amount above zero' : undefined} />
        <Select label="Unit" value={unit} onChange={(u) => { setUnit(u as FoodUnit); setText(u === 'serving' ? '1' : '100') }} options={units.map((u) => [u, u === 'serving' && (food.serving_name || food.serving_g || food.serving_ml) ? `${UNIT_NAMES[u]} (${food.serving_name ?? `${food.serving_g ?? food.serving_ml} ${food.serving_g ? 'g' : 'ml'}`})` : UNIT_NAMES[u]])} />
      </div>
      <MealSelect meal={meal} setMeal={setMeal} />
      <Preview values={values} />
      {unstated.length > 0 && <p className="text-sm text-amber">Not stated: {unstated.map((n) => NUTRIENT_NAMES[n]).join(', ')}. These are left out of your totals.</p>}
      {food.ingredients && <details className="text-sm text-soft"><summary className="flex min-h-11 cursor-pointer items-center">Ingredients</summary>{food.ingredients}</details>}
      <Button variant="primary" disabled={!values || busy} onClick={log}>Add to diary</Button>
    </div>
  )
}

function LogRecipe({ id, meal, setMeal, date, onEdit, onLogged }: LogProps<Row<'recipes'>>) {
  const { db, attempt } = useForge()
  const data = useLive(async (d) => { const recipe = (await d.recipes.get(id))!; return { recipe, per: await repo.recipeNutrition(d, recipe) } }, [id])
  const [text, setText] = useState('1')
  const [entryId] = useState(() => crypto.randomUUID())
  if (!data) return null
  const q = parseNumber(text), values = q && data.per ? Object.fromEntries(NUTRIENTS.map((n) => [n, data.per![n] === null ? null : data.per![n]! * q])) as Record<Nutrient, number | null> : null
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-xl font-medium">{data.recipe.name}</h3><Button variant="quiet" onClick={() => onEdit(data.recipe)}>Edit recipe</Button></div>
      <Field label="Servings eaten" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      <MealSelect meal={meal} setMeal={setMeal} /><Preview values={values} />
      <Button variant="primary" disabled={!values} onClick={async () => { if (await attempt(repo.logRecipe(db, { id: entryId, recipeId: id, servings: q!, meal, date }))) onLogged() }}>Add to diary</Button>
    </div>
  )
}

type Item = { food_id: string; name: string; quantity: string; unit: FoodUnit }
function RecipeForm(p: { recipe?: Row<'recipes'>; onSaved: (id: string) => void }) {
  const items = useLive(async (d): Promise<Item[]> => {
    if (!p.recipe) return []
    const rows = (await d.recipe_ingredients.where('recipe_id').equals(p.recipe.id).toArray()).filter((i) => !i.deleted_at).sort((a, b) => a.position - b.position)
    const foods = await d.foods.bulkGet(rows.map((r) => r.food_id))
    return rows.map((r, i) => ({ food_id: r.food_id, name: foods[i]?.name ?? 'Deleted food', quantity: String(r.quantity), unit: r.unit }))
  }, [p.recipe?.id])
  return items ? <RecipeEditor items={items} {...p} /> : null
}
function RecipeEditor({ recipe, items: initial, onSaved }: { recipe?: Row<'recipes'>; items: Item[]; onSaved: (id: string) => void }) {
  const { db, attempt } = useForge()
  const [name, setName] = useState(recipe?.name ?? ''), [servings, setServings] = useState(String(recipe?.servings ?? 1)), [items, setItems] = useState(initial)
  const foods = useLive((d) => repo.listFoods(d)) ?? []
  const n = parseNumber(servings, 999)
  const ok = name.trim() && n && items.length && items.every((i) => parseNumber(i.quantity))
  const set = (at: number, change: Partial<Item>) => setItems(items.map((i, k) => (k === at ? { ...i, ...change } : i)))
  return (
    <div className="grid gap-4">
      <Field label="Recipe name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="Makes (servings)" inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
      {items.map((i, k) => { const f = foods.find((x) => x.id === i.food_id); return (
        <Card key={k} className="!bg-raised"><div className="flex items-center justify-between"><span className="truncate">{i.name}</span><Button variant="quiet" onClick={() => setItems(items.filter((_, x) => x !== k))}>Remove</Button></div>
          <div className="mt-2 grid grid-cols-2 gap-3"><Field label="Quantity" inputMode="decimal" value={i.quantity} onChange={(e) => set(k, { quantity: e.target.value })} /><Select label="Unit" value={i.unit} onChange={(u) => set(k, { unit: u as FoodUnit })} options={(f ? unitsFor(f as FoodFacts) : [i.unit]).map((u) => [u, UNIT_NAMES[u]])} /></div></Card>) })}
      {foods.length ? <Select label="Ingredient to include" value="" onChange={(id) => { const f = foods.find((x) => x.id === id); if (f) { const u = unitsFor(f as FoodFacts)[0]; setItems([...items, { food_id: f.id, name: f.name, quantity: u === 'serving' ? '1' : '100', unit: u }]) } }} options={[['', 'Choose one of your foods'], ...foods.map((f): [string, string] => [f.id, f.name])]} />
        : <Empty>Create or scan the ingredients first, then combine them here.</Empty>}
      <Button variant="primary" disabled={!ok} onClick={() => attempt(repo.saveRecipe(db, { ...recipe, name: name.trim(), servings: n! }, items.map((i) => ({ food_id: i.food_id, quantity: parseNumber(i.quantity)!, unit: i.unit }))).then((r) => onSaved(r.id)))}>Save recipe</Button>
    </div>
  )
}
