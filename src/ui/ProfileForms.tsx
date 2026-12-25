import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import * as repo from '../data/repo.ts'
import { localDate } from '../domain/dates.ts'
import { estimateTargets, type Activity, type Objective } from '../domain/nutrition.ts'
import { displayLength, displayWeight, flOzToMl, formatNumber, inToCm, mlToFlOz, parseNumber, parseWeight, round } from '../domain/units.ts'
import { useForge, useLive } from './context.tsx'
import { Button, Field, Segmented, Select } from './kit.tsx'

type Values = Record<string, string>
/** Loads what is saved first, so opening the form can never blank it. */
export function PersonForm(p: { submit: string; onSaved: () => void }) {
  const { prefs } = useForge()
  const saved = useLive(async (d) => ({ person: await repo.profile(d), weight: await repo.latestBody(d, 'weight'), goal: await repo.goal(d, 'body_weight') }))
  return saved ? <Person key={prefs.weight_unit + prefs.length_unit} saved={saved} {...p} /> : null
}
function Person({ saved: { person, weight, goal }, submit, onSaved }: { saved: { person?: Awaited<ReturnType<typeof repo.profile>>; weight?: Awaited<ReturnType<typeof repo.latestBody>>; goal?: Awaited<ReturnType<typeof repo.goal>> }; submit: string; onSaved: () => void }) {
  const { db, prefs, attempt } = useForge()
  const { weight_unit: wu, length_unit: lu } = prefs
  const tall = person?.height_cm ? displayLength(person.height_cm, lu) : null
  const [v, setV] = useState<Values>(() => ({
    display_name: person?.display_name ?? '', birth_year: String(person?.birth_year ?? ''), sex: person?.sex ?? '', feet: tall && lu === 'in' ? String(Math.floor(Math.round(tall) / 12)) : '', inches: tall && lu === 'in' ? String(Math.round(tall) % 12) : '', cm: tall && lu === 'cm' ? String(tall) : '',
    weight: weight ? String(displayWeight(weight.value, wu)) : '', target: goal ? String(displayWeight(goal.target_value, wu)) : '', objective: person?.objective ?? '', activity_level: person?.activity_level ?? '', training_days: String(person?.training_days ?? ''),
    experience: person?.experience ?? '', available_equipment: person?.available_equipment.join(', ') ?? '', limitations: person?.limitations ?? '', nutrition_preferences: person?.nutrition_preferences ?? '', preferred_routine: person?.preferred_routine ?? '', current_exercises: person?.current_exercises ?? '',
  }))
  const text = (k: string) => ({ value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) })
  const pick = (k: string) => ({ value: v[k], onChange: (x: string) => setV({ ...v, [k]: x }) })
  const year = new Date().getFullYear()
  const n = (k: string, min: number, max: number) => { if (!v[k].trim()) return null; const x = parseNumber(v[k], max); return x !== null && x >= min ? x : undefined }
  const born = n('birth_year', year - 110, year - 5), feet = n('feet', 3, 7), inches = n('inches', 0, 11.9), cm = n('cm', 100, 250)
  const kg = (k: string) => { if (!v[k].trim()) return null; const x = parseWeight(v[k], wu); return x !== null && x >= 20 && x <= 400 ? x : undefined }
  const now = kg('weight'), target = kg('target')
  const bad = [born, feet, inches, cm, now, target].includes(undefined)
  const height = lu === 'cm' ? cm : feet ? round(inToCm(feet * 12 + (inches ?? 0)), 2) : null
  const orNull = (k: string) => (v[k].trim() || null) as any
  const save = async () => {
    const ok = await attempt((async () => {
      await repo.saveProfile(db, {
        display_name: orNull('display_name'), birth_year: born, sex: orNull('sex'), height_cm: height, objective: orNull('objective'), activity_level: orNull('activity_level'), training_days: v.training_days === '' ? null : Number(v.training_days),
        experience: orNull('experience'), available_equipment: v.available_equipment.split(',').map((s) => s.trim()).filter(Boolean), limitations: orNull('limitations'), nutrition_preferences: orNull('nutrition_preferences'), preferred_routine: orNull('preferred_routine'), current_exercises: orNull('current_exercises'),
      })
      if (now && (!weight || Math.abs(now - weight.value) > 0.01)) await repo.logBody(db, { kind: 'weight', value: now, date: localDate() })
      if (target && target !== goal?.target_value) await repo.saveGoal(db, 'body_weight', { target_value: target, start_value: now ?? weight?.value ?? null })
    })())
    if (ok) onSaved()
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!bad) void save() }}>
      <div className="grid grid-cols-2 gap-3">
        <Segmented label="Weight unit" value={wu} options={[['lb', 'lb'], ['kg', 'kg']]} onChange={(weight_unit) => attempt(repo.savePreferences(db, { weight_unit }))} />
        <Segmented label="Length unit" value={lu} options={[['in', 'ft, in'], ['cm', 'cm']]} onChange={(length_unit) => attempt(repo.savePreferences(db, { length_unit }))} />
      </div>
      <Field label="First name" autoComplete="given-name" {...text('display_name')} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Year of birth" inputMode="numeric" error={born === undefined ? 'Use four digits' : undefined} {...text('birth_year')} />
        <Select label="Sex" {...pick('sex')} options={[['', 'Not given'], ['male', 'Male'], ['female', 'Female']]} />
        {lu === 'in' ? <div className="grid grid-cols-2 gap-2"><Field label="Height (ft)" inputMode="numeric" error={feet === undefined ? '3 to 7' : undefined} {...text('feet')} /><Field label="(in)" inputMode="decimal" error={inches === undefined ? '0 to 11' : undefined} {...text('inches')} /></div>
          : <Field label="Height (cm)" inputMode="decimal" error={cm === undefined ? '100 to 250' : undefined} {...text('cm')} />}
        <Field label={`Current weight (${wu})`} inputMode="decimal" error={now === undefined ? 'Check this weight' : undefined} {...text('weight')} />
        <Field label={`Goal weight (${wu})`} inputMode="decimal" error={target === undefined ? 'Check this weight' : undefined} {...text('target')} />
        <Select label="Training days a week" {...pick('training_days')} options={[['', 'Not given'], ...Array.from({ length: 8 }, (_, i): [string, string] => [String(i), String(i)])]} />
      </div>
      <Select label="Main goal" {...pick('objective')} options={[['', 'Not chosen'], ['fat_loss', 'Lose fat'], ['muscle_gain', 'Gain muscle'], ['recomposition', 'Recomposition'], ['maintenance', 'Maintain']]} />
      <Select label="Activity outside training" {...pick('activity_level')} options={[['', 'Not given'], ['sedentary', 'Mostly sitting'], ['light', 'Lightly active'], ['moderate', 'On my feet a lot'], ['active', 'Physical work']]} />
      <details className="group rounded-card bg-raised/50 px-4"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between">More about you<ChevronDown size={18} strokeWidth={1.5} className="text-mute transition-transform group-open:rotate-180" /></summary><div className="grid gap-4 pb-4">
      <Select label="Training experience" {...pick('experience')} options={[['', 'Not given'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']]} />
      <Field label="Equipment you can use" hint="Separate with commas" {...text('available_equipment')} />
      <Field label="Exercises you do now" {...text('current_exercises')} />
      <Field label="Preferred routine" {...text('preferred_routine')} />
      <Field label="Injuries or limits" hint="Kept as a note for you. FORGE does not diagnose or treat injuries." {...text('limitations')} />
      <Field label="Food preferences" {...text('nutrition_preferences')} />
      </div></details>
      <Button type="submit" variant="primary" disabled={bad}>{submit}</Button>
    </form>
  )
}

export function GoalsForm(p: { date: string; submit: string; onSaved: () => void }) {
  const data = useLive(async (d) => ({ goals: await repo.goalsOn(d, p.date), person: await repo.profile(d), weight: await repo.latestBody(d, 'weight'), target: await repo.goal(d, 'body_weight') }), [p.date])
  if (!data) return null
  const { person, weight, target } = data
  const estimate = person?.birth_year && person.height_cm && weight ? estimateTargets({
    sex: person.sex, age: new Date().getFullYear() - person.birth_year, heightCm: person.height_cm, weightKg: weight.value, goalWeightKg: target?.target_value ?? null,
    activity: (person.activity_level ?? 'sedentary') as Activity, trainingDays: person.training_days ?? 0, objective: (person.objective ?? 'maintenance') as Objective,
  }) : null
  return <Goals key={data.goals?.id} goals={data.goals} estimate={estimate} {...p} />
}
function Goals({ goals, estimate, date, submit, onSaved }: { goals?: Awaited<ReturnType<typeof repo.goalsOn>>; estimate: ReturnType<typeof estimateTargets>; date: string; submit: string; onSaved: () => void }) {
  const { db, prefs, attempt } = useForge()
  const oz = prefs.length_unit === 'in'
  const s = (n?: number | null) => (n == null ? '' : String(Math.round(n)))
  const from = goals ?? estimate
  const [v, setV] = useState<Values>({ kcal: s(from?.kcal), protein_g: s(from?.protein_g), carbs_g: s(from?.carbs_g), fat_g: s(from?.fat_g), fiber_g: s(goals?.fiber_g), water: s(goals ? (oz ? mlToFlOz(goals.water_ml) : goals.water_ml) : null) })
  const num = (k: string) => parseNumber(v[k], 20000)
  const required = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'water']
  const empty = required.every((k) => !v[k].trim()), ready = required.every((k) => num(k) !== null) && (!v.fiber_g || num('fiber_g') !== null)
  const same = estimate && ['kcal', 'protein_g', 'carbs_g', 'fat_g'].every((k) => num(k) === Math.round(estimate[k as 'kcal']))
  const energy = ready ? num('protein_g')! * 4 + num('carbs_g')! * 4 + num('fat_g')! * 9 : null
  const f = (k: string, label: string) => <Field label={label} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} error={v[k].trim() && num(k) === null ? 'Check this number' : undefined} />
  const save = async () => {
    if (empty && submit.startsWith('Start')) return onSaved()
    const ok = await attempt(repo.saveNutritionGoals(db, { effective_from: date, source: same ? 'estimated' : 'manual', kcal: num('kcal')!, protein_g: num('protein_g')!, carbs_g: num('carbs_g')!, fat_g: num('fat_g')!, fiber_g: num('fiber_g'), water_ml: Math.round(oz ? flOzToMl(num('water')!) : num('water')!) }))
    if (ok) onSaved()
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
      {estimate ? (
        <div className="rounded-control bg-raised p-3 text-sm text-soft">
          <p>Estimate: <span className="num text-ink">{formatNumber(estimate.kcal, 0)}</span> kcal a day, from about <span className="num">{formatNumber(estimate.tdee, 0)}</span> kcal used.</p>
          <ul className="mt-2 grid gap-1 text-mute">{estimate.assumptions.map((a) => <li key={a}>{a}</li>)}<li>For healthy adults. Not medical advice.</li></ul>
          {!same && <Button className="mt-3 bg-line" onClick={() => setV({ ...v, kcal: s(estimate.kcal), protein_g: s(estimate.protein_g), carbs_g: s(estimate.carbs_g), fat_g: s(estimate.fat_g) })}>Use the estimate</Button>}
        </div>
      ) : <p className="rounded-control bg-raised p-3 text-sm text-soft">There is no estimate because year of birth, height or weight is missing. You can type your own targets.</p>}
      <div className="grid grid-cols-2 gap-3">{f('kcal', 'Energy (kcal)')}{f('protein_g', 'Protein target (g)')}{f('carbs_g', 'Carbs target (g)')}{f('fat_g', 'Fat target (g)')}{f('fiber_g', 'Fiber target (g)')}{f('water', `Water target (${oz ? 'fl oz' : 'ml'})`)}</div>
      {energy !== null && num('kcal')! > 0 && Math.abs(energy - num('kcal')!) > num('kcal')! * 0.08 && <p className="text-sm text-amber">These macros add up to {formatNumber(energy, 0)} kcal, which does not match the energy target.</p>}
      <Button type="submit" variant="primary" disabled={!ready && !(empty && submit.startsWith('Start'))}>{submit}</Button>
    </form>
  )
}
