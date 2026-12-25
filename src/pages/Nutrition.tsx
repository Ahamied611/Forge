import { ChevronLeft, ChevronRight, Copy, Plus, ScanBarcode } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import { MEALS, type Meal } from '../data/schema.ts'
import { addDays, formatDate, localDate } from '../domain/dates.ts'
import { NUTRIENTS, sumNutrition } from '../domain/nutrition.ts'
import { flOzToMl, formatNumber, mlToFlOz, parseNumber } from '../domain/units.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { BarsChart } from '../ui/charts.tsx'
import { Bar, Button, Card, cx, Field, IconButton, Ring, Select, Sheet } from '../ui/kit.tsx'
import { StepsLine, useStepEnergy } from '../ui/Health.tsx'
import { FoodSheet, MEAL_NAMES, NUTRIENT_NAMES, Quality } from '../ui/FoodSheet.tsx'
import { Page } from '../ui/Page.tsx'

/** The meal most likely being logged now. Always editable before saving. */
const mealNow = (h = new Date().getHours()): Meal => (h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 22 ? 'dinner' : 'snacks')

export function Nutrition() {
  const { db, prefs, attempt } = useForge()
  const oz = prefs.length_unit === 'in', today = localDate()
  const [date, setDate] = useState(today)
  const [adding, setAdding] = useState<{ meal: Meal; scan?: boolean } | null>(null)
  const [editing, setEditing] = useState<repo.DiaryEntry | null>(null)
  const [copying, setCopying] = useState<Meal | null>(null)
  const [waterOpen, setWaterOpen] = useState(false)
  const day = useLive(async (d) => ({ date, entries: await repo.diary(d, date), goals: await repo.goalsOn(d, date), water: await repo.waterOn(d, date) }), [date])
  const recent = useLive(async (d) => (await d.diary_entries.where('local_date').above(addDays(today, -14)).toArray()).filter((e) => !e.deleted_at), [today])
  const walk = useStepEnergy(date, day?.goals)
  if (!day || day.date !== date) return null
  const total = sumNutrition(day.entries), goals = day.goals
  const ml = day.water.reduce((a, w) => a + w.ml, 0)
  const show = (x: number) => (oz ? Math.round(mlToFlOz(x)) : x)
  const missing = total.incomplete.filter((n) => n !== 'sat_fat_g' && n !== 'fiber_g')
  const kcalTarget = goals ? goals.kcal + (walk?.extra ?? 0) : null, left = kcalTarget === null ? null : kcalTarget - total.kcal
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => ({ date: d, value: (recent ?? []).filter((e) => e.local_date === d).reduce((a, e) => a + (e.kcal ?? 0), 0) }))
  return (
    <Page title="Nutrition" action={<IconButton label="Scan barcode" onClick={() => setAdding({ meal: mealNow(), scan: true })}><ScanBarcode size={22} strokeWidth={1.5} /></IconButton>}>
      <div className="mb-3 flex items-center justify-between">
        <IconButton label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={20} strokeWidth={1.5} /></IconButton>
        <button type="button" className="min-h-11 rounded-control px-3" onClick={() => setDate(today)}>{date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}</button>
        <IconButton label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={20} strokeWidth={1.5} /></IconButton>
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr] lg:items-start">
        <div className="grid gap-3">
          <Card>
            <div className="flex items-center gap-5">
              <Ring value={total.kcal} max={kcalTarget} size={128} label={kcalTarget !== null ? `${formatNumber(total.kcal, 0)} of ${formatNumber(kcalTarget, 0)} kcal eaten` : `${formatNumber(total.kcal, 0)} kcal eaten`}><div className="num text-[26px] leading-none" data-testid="kcal-eaten">{formatNumber(total.kcal, 0)}</div><div className="mt-1 text-sm text-mute">{kcalTarget !== null ? `of ${formatNumber(kcalTarget, 0)}` : 'kcal'}</div></Ring>
              <dl className="grid flex-1 gap-2.5">{(['protein_g', 'carbs_g', 'fat_g'] as const).map((k) => (
                <div key={k}><div className="mb-1 flex items-baseline justify-between"><dt className="text-sm text-soft">{NUTRIENT_NAMES[k]}</dt><dd className="num text-sm whitespace-nowrap"><span data-testid={k === 'protein_g' ? 'protein-eaten' : undefined}>{formatNumber(total[k], 0)}</span>{goals ? <span className="text-mute">/{formatNumber(goals[k], 0)}<span className="max-[374px]:hidden"> g</span></span> : ' g'}</dd></div><Bar value={total[k]} max={goals?.[k] ?? 0} tone={k === 'protein_g' ? 'accent' : 'mute'} /></div>))}</dl>
            </div>
            {left === null && <Link to="/settings" className="mt-3 flex min-h-10 items-center text-sm text-soft underline underline-offset-4">Set your daily targets</Link>}
            <p className={cx('text-sm text-soft', left !== null && 'mt-4')}>{left === null ? 'Fiber' : left >= 0 ? `${formatNumber(left, 0)} kcal left, fiber` : `${formatNumber(-left, 0)} kcal over target, fiber`} {formatNumber(total.fiber_g, 0)} g, saturated fat {formatNumber(total.sat_fat_g, 0)} g</p>
            <StepsLine walk={walk} />
            {missing.length > 0 && <p className="mt-2 text-sm text-amber">Some foods do not state {missing.map((n) => NUTRIENT_NAMES[n].toLowerCase()).join(', ')}, so the real total is higher.</p>}
          </Card>
          <Card title="Water" action={<button type="button" className="min-h-10 rounded-control px-2 text-sm text-soft hover:text-ink" onClick={() => setWaterOpen(true)}>Other amount</button>}>
            <div className="flex items-baseline gap-1.5"><span className="num text-2xl" data-testid="water">{formatNumber(show(ml), 0)}</span><span className="text-sm text-mute">{goals ? `of ${formatNumber(show(goals.water_ml), 0)} ` : ''}{oz ? 'fl oz' : 'ml'}</span></div>
            <div className="mt-3"><Bar value={ml} max={goals?.water_ml ?? 0} tone="blue" /></div>
            <div className="mt-3 grid grid-cols-2 gap-2">{(oz ? [8, 16] : [250, 500]).map((a) => <Button key={a} onClick={() => attempt(repo.addWater(db, oz ? flOzToMl(a) : a, date))}>Add {a} {oz ? 'fl oz' : 'ml'}</Button>)}</div>
          </Card>
        </div>
        <div className="grid gap-3">
          {MEALS.map((meal) => {
            const entries = day.entries.filter((e) => e.meal === meal), sum = sumNutrition(entries)
            return (
              <Card key={meal} title={<>{MEAL_NAMES[meal]}{entries.length > 0 && <span className="ml-2 text-sm font-normal text-mute"><span className="num">{formatNumber(sum.kcal, 0)}</span> kcal</span>}</>}
                action={<div className="-mr-2 flex">{entries.length > 0 && <IconButton label={`Copy ${MEAL_NAMES[meal]}`} onClick={() => setCopying(meal)}><Copy size={18} strokeWidth={1.5} /></IconButton>}<IconButton label={`Add to ${MEAL_NAMES[meal]}`} onClick={() => setAdding({ meal })}><Plus size={20} strokeWidth={1.5} /></IconButton></div>}>
                {entries.length === 0 ? <p className="text-sm text-mute">Nothing logged</p> : <ul className="-mb-2">{entries.map((e) => (
                  <li key={e.id} className="border-t border-line first:border-0"><button type="button" onClick={() => setEditing(e)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left"><span className="min-w-0 flex-1"><span className="block truncate">{e.name}</span><span className="block truncate text-sm text-mute">{amount(e)}{e.verification === 'estimated' ? ', estimate' : ''}</span></span><span className="num shrink-0">{e.kcal === null ? '?' : formatNumber(e.kcal, 0)}</span></button></li>))}</ul>}
              </Card>
            )
          })}
          <Card title="Last 14 days">{recent?.length ? <BarsChart data={days} unit="kcal" label="Energy logged per day" /> : <p className="text-sm text-mute">Nothing logged in the last 14 days.</p>}</Card>
        </div>
      </div>
      {adding && <FoodSheet meal={adding.meal} date={date} scan={adding.scan} onClose={() => setAdding(null)} />}
      {editing && <EntrySheet entry={editing} onClose={() => setEditing(null)} />}
      {copying && <CopySheet meal={copying} date={date} onClose={() => setCopying(null)} />}
      {waterOpen && <WaterSheet date={date} entries={day.water} onClose={() => setWaterOpen(false)} />}
    </Page>
  )
}

const amount = (e: repo.DiaryEntry) => `${formatNumber(e.quantity, 2)} ${e.unit === 'serving' ? (e.quantity === 1 ? 'serving' : 'servings') : e.unit}${e.brand ? `, ${e.brand}` : ''}`

function EntrySheet({ entry, onClose }: { entry: repo.DiaryEntry; onClose: () => void }) {
  const { db, attempt } = useForge()
  const [text, setText] = useState(String(entry.quantity))
  const [meal, setMeal] = useState<Meal>(entry.meal)
  const q = parseNumber(text)
  const k = q ? q / entry.quantity : 0
  return (
    <Sheet title={entry.name} onClose={onClose} footer={<div className="grid grid-cols-2 gap-3"><Button variant="danger" onClick={async () => { if (await attempt(repo.remove(db, 'diary_entries', entry.id))) onClose() }}>Delete</Button><Button variant="primary" disabled={!q} onClick={async () => { if (await attempt(repo.updateDiaryQuantity(db, entry.id, q!, meal))) onClose() }}>Save</Button></div>}>
      <div className="grid gap-4">
        <Quality source={entry.source} verification={entry.verification} />
        <Field label={`Amount (${entry.unit === 'serving' ? 'servings' : entry.unit})`} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} error={text.trim() && !q ? 'Enter an amount above zero' : undefined} />
        <Select label="Meal" value={meal} onChange={(m) => setMeal(m as Meal)} options={MEALS.map((m) => [m, MEAL_NAMES[m]])} />
        <dl className="grid gap-2">{NUTRIENTS.map((n) => <div key={n} className="flex justify-between"><dt className="text-soft">{NUTRIENT_NAMES[n]}</dt><dd className="num">{entry[n] === null ? <span className="text-mute">Not stated</span> : `${formatNumber(entry[n]! * k, n === 'kcal' ? 0 : 1)} ${n === 'kcal' ? 'kcal' : 'g'}`}</dd></div>)}</dl>
      </div>
    </Sheet>
  )
}

function CopySheet({ meal, date, onClose }: { meal: Meal; date: string; onClose: () => void }) {
  const { db, attempt, toast } = useForge()
  const [to, setTo] = useState(date === localDate() ? addDays(date, 1) : localDate())
  const [toMeal, setToMeal] = useState<Meal>(meal)
  return (
    <Sheet title={`Copy ${MEAL_NAMES[meal].toLowerCase()}`} onClose={onClose} footer={<Button variant="primary" className="w-full" disabled={!to} onClick={async () => { if (await attempt(repo.copyMeal(db, date, meal, to, toMeal))) { toast(`Copied to ${formatDate(to)}`); onClose() } }}>Copy meal</Button>}>
      <div className="grid gap-4"><Field label="To date" type="date" value={to} onChange={(e) => setTo(e.target.value)} /><Select label="To meal" value={toMeal} onChange={(m) => setToMeal(m as Meal)} options={MEALS.map((m) => [m, MEAL_NAMES[m]])} /></div>
    </Sheet>
  )
}

function WaterSheet({ date, entries, onClose }: { date: string; entries: Awaited<ReturnType<typeof repo.waterOn>>; onClose: () => void }) {
  const { db, prefs, attempt } = useForge()
  const oz = prefs.length_unit === 'in'
  const [text, setText] = useState('')
  const v = parseNumber(text, oz ? 330 : 10000)
  return (
    <Sheet title="Water" onClose={onClose}>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (v) { void attempt(repo.addWater(db, oz ? flOzToMl(v) : v, date)); setText('') } }}>
        <Field label={`Drink size (${oz ? 'fl oz' : 'ml'})`} className="flex-1" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} /><Button type="submit" variant="primary" className="h-12" disabled={!v}>Log drink</Button>
      </form>
      <ul className="mt-4">{entries.map((w) => <li key={w.id} className="flex min-h-12 items-center justify-between border-t border-line"><span className="num">{formatNumber(oz ? mlToFlOz(w.ml) : w.ml, 1)} {oz ? 'fl oz' : 'ml'}</span><span className="flex items-center gap-2 text-sm text-mute">{new Date(w.logged_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}<Button variant="quiet" onClick={() => attempt(repo.remove(db, 'water_entries', w.id))}>Remove</Button></span></li>)}</ul>
    </Sheet>
  )
}
