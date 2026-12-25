import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { displayWeight, parseNumber, parseWeight } from '../domain/units.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { ExercisePicker } from '../ui/ExercisePicker.tsx'
import { Button, Card, Confirm, cx, Empty, Field, IconButton, Select } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'

type Item = { key: string; exercise_id: string; name: string; sets: string; min: string; max: string; rest: string; weight: string; notes: string | null }

export function Routine() {
  const { id = 'new' } = useParams()
  const { prefs } = useForge()
  const data = useLive(async (d) => {
    const t = await d.workout_templates.get(id)
    const items = t ? await repo.templateExercises(d, t.id) : []
    const ex = await d.exercises.bulkGet(items.map((i) => i.exercise_id))
    const s = (n: number | null) => (n === null ? '' : String(n))
    return { t, programs: (await d.programs.toArray()).filter((p) => !p.deleted_at), items: items.map((i, k): Item => ({ key: i.id, exercise_id: i.exercise_id, name: ex[k]?.name ?? 'Exercise', sets: s(i.target_sets), min: s(i.rep_min), max: s(i.rep_max), rest: s(i.rest_seconds), weight: i.target_weight_kg === null ? '' : s(displayWeight(i.target_weight_kg, prefs.weight_unit)), notes: i.notes })) }
  }, [id, prefs.weight_unit])
  return data ? <Editor key={id} {...data} /> : null
}

function Editor({ t, programs, items: initial }: { t?: Row<'workout_templates'>; programs: Row<'programs'>[]; items: Item[] }) {
  const { db, prefs: { weight_unit: unit }, attempt } = useForge()
  const go = useNavigate()
  const [name, setName] = useState(t?.name ?? ''), [items, setItems] = useState(initial), [weekday, setWeekday] = useState(String(t?.weekday ?? ''))
  const [program, setProgram] = useState(programs.find((p) => p.id === t?.program_id)?.name ?? '')
  const [open, setOpen] = useState<'add' | 'delete' | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const int = (s: string, max: number) => { const n = parseNumber(s, max); return n !== null && Number.isInteger(n) ? n : null }
  const problem = (i: Item) => { const a = int(i.min, 100), b = int(i.max, 100); return !int(i.sets, 20) ? 'Sets must be 1 to 20' : !a || !b ? 'Enter both rep limits' : a > b ? 'The first rep number must not be above the second' : i.rest && int(i.rest, 3600) === null ? 'Rest is in seconds' : i.weight && parseWeight(i.weight, unit) === null ? 'Check the weight' : undefined }
  const summary = (i: Item) => [`${i.sets || '?'} ${i.sets === '1' ? 'set' : 'sets'}`, `${i.min || '?'} to ${i.max || '?'} reps`, i.rest && `${i.rest} s rest`, i.weight && `${i.weight} ${unit}`].filter(Boolean).join(', ')
  const set = (at: number, change: Partial<Item>) => setItems(items.map((i, k) => (k === at ? { ...i, ...change } : i)))
  const move = (at: number, by: number) => { const next = [...items]; [next[at], next[at + by]] = [next[at + by], next[at]]; setItems(next) }
  const ok = name.trim() && items.length > 0 && !items.some(problem)
  const save = () => attempt(repo.saveRoutine(db, { ...t, name: name.trim(), weekday: weekday === '' ? null : Number(weekday) }, program,
    items.map((i) => ({ exercise_id: i.exercise_id, target_sets: int(i.sets, 20)!, rep_min: int(i.min, 100), rep_max: int(i.max, 100), rest_seconds: i.rest ? int(i.rest, 3600) : null, target_weight_kg: i.weight ? parseWeight(i.weight, unit) : null, notes: i.notes }))).then(() => go('/train/routines', { replace: true })))
  const pick = async (id: string) => {
    const e = (await repo.listExercises(db)).find((x) => x.id === id)!
    setItems([...items, { key: crypto.randomUUID(), exercise_id: id, name: e.name, sets: String(e.target_sets ?? 3), min: String(e.rep_min ?? 8), max: String(e.rep_max ?? 12), rest: String(e.rest_seconds ?? 90), weight: '', notes: null }])
    setOpen(null)
  }
  return (
    <Page title={t ? 'Edit routine' : 'New routine'} back>
      <div className="mx-auto grid max-w-2xl gap-3">
        <Field label="Routine name" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <div><Field label="Program (optional)" list="programs" placeholder="Push pull legs" value={program} onChange={(e) => setProgram(e.target.value)} /><datalist id="programs">{programs.map((p) => <option key={p.id} value={p.name} />)}</datalist></div>
          <Select label="Usual day" value={weekday} onChange={setWeekday} options={[['', 'Any day'], ['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']]} />
        </div>
        {items.length === 0 && <Empty>Add the exercises in the order you do them.</Empty>}
        {items.map((i, k) => (
          <Card key={i.key} className="!py-1">
            <button type="button" aria-expanded={editing === i.key} onClick={() => setEditing(editing === i.key ? null : i.key)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium"><span className="sr-only">Edit </span>{i.name}</span> <span className="block text-sm text-mute">{summary(i)}</span></span>
              <ChevronDown size={18} strokeWidth={1.5} className={cx('shrink-0 text-mute transition-transform', editing === i.key && 'rotate-180')} />
            </button>
            {editing === i.key && <div className="pt-2">
              <div className="grid grid-cols-3 gap-2"><Field label="Sets" inputMode="numeric" value={i.sets} onChange={(e) => set(k, { sets: e.target.value })} /><Field label="Reps from" inputMode="numeric" value={i.min} onChange={(e) => set(k, { min: e.target.value })} /><Field label="Reps to" inputMode="numeric" value={i.max} onChange={(e) => set(k, { max: e.target.value })} /><Field label="Rest (s)" inputMode="numeric" value={i.rest} onChange={(e) => set(k, { rest: e.target.value })} /><Field className="col-span-2" label={`Fixed weight (${unit}, optional)`} inputMode="decimal" value={i.weight} onChange={(e) => set(k, { weight: e.target.value })} /></div>
              <div className="-mx-3 mt-1 flex items-center"><IconButton label={`Move ${i.name} up`} disabled={k === 0} onClick={() => move(k, -1)}><ArrowUp size={18} strokeWidth={1.5} /></IconButton><IconButton label={`Move ${i.name} down`} disabled={k === items.length - 1} onClick={() => move(k, 1)}><ArrowDown size={18} strokeWidth={1.5} /></IconButton><IconButton className="ml-auto" label={`Remove ${i.name}`} onClick={() => setItems(items.filter((x) => x.key !== i.key))}><Trash2 size={18} strokeWidth={1.5} /></IconButton></div>
            </div>}
            {problem(i) && <p className="pb-3 text-sm text-red">{problem(i)}</p>}
          </Card>))}
        <Button onClick={() => setOpen('add')}><Plus size={18} strokeWidth={1.5} />Add exercise</Button>
        <Button variant="primary" disabled={!ok} onClick={save}>Save routine</Button>
        {t && <Button variant="danger" onClick={() => setOpen('delete')}>Delete routine</Button>}
      </div>
      {open === 'add' && <ExercisePicker onClose={() => setOpen(null)} onPick={(id) => attempt(pick(id))} />}
      {open === 'delete' && <Confirm danger title="Delete this routine?" action="Delete" onClose={() => setOpen(null)} onConfirm={async () => { if (await attempt(repo.remove(db, 'workout_templates', t!.id))) go('/train/routines', { replace: true }) }} body={<p>Workouts you did with it stay in your history.</p>} />}
    </Page>
  )
}
