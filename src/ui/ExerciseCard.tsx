import { Check, Copy, Ellipsis, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useInRouterContext } from 'react-router'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { now } from '../data/write.ts'
import { platesPerSide } from '../domain/plates.ts'
import type { LoadConvention, SetType } from '../domain/types.ts'
import { displayWeight, formatNumber, formatWeight, parseNumber, parseWeight } from '../domain/units.ts'
import { useForge, useLive } from './context.tsx'
import { Button, cx, IconButton, Segmented, Select, Sheet, TextArea } from './kit.tsx'

type SetRowData = Row<'workout_sets'>
type Entry = Row<'workout_exercises'>
const TYPES: [SetType, string, string][] = [['working', 'Working', ''], ['warmup', 'Warm-up', 'W'], ['drop', 'Drop', 'D'], ['backoff', 'Back-off', 'B'], ['failure', 'Failure', 'F'], ['custom', 'Custom', 'C']]
const LOAD_LABEL: Record<LoadConvention, string> = {
  barbell_total: 'Total, bar included', dumbbell_per_hand: 'Per dumbbell', dumbbell_combined: 'Total weight', machine_displayed: 'Weight on the stack',
  bodyweight: 'Body weight only', bodyweight_added: 'Added weight', bodyweight_assisted: 'Assistance (less is harder)',
}

function useField(saved: string) {
  const [text, setText] = useState(saved)
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setText(saved) }, [saved])
  /** Emptying a field counts only once it is left, so clearing it to retype never loses the saved value. */
  const bind = (clear?: () => void) => ({ onFocus: () => { focused.current = true }, onBlur: () => { focused.current = false; if (text.trim() === '' && saved !== '') { if (clear) clear(); else setText(saved) } } })
  return { text, setText, bind }
}

function SetRow({ set, n, prev, live, timed, onDone }: { set: SetRowData; n: number; prev?: SetRowData; live: boolean; timed: boolean; onDone: () => void }) {
  const { db, prefs: { weight_unit: unit }, attempt, toast } = useForge()
  const [menu, setMenu] = useState(false)
  const count = timed ? set.duration_seconds : set.reps
  const weight = useField(set.weight_kg === null ? '' : String(displayWeight(set.weight_kg, unit)))
  const reps = useField(count === null ? '' : String(count))
  const rir = useField(set.rir === null ? '' : String(set.rir))
  const whole = (t: string) => { const v = parseNumber(t, timed ? 86400 : 1000); return v !== null && Number.isInteger(v) ? v : null }
  const blank = (t: string) => t.trim() === ''
  const bad = { weight: !blank(weight.text) && parseWeight(weight.text, unit) === null, reps: !blank(reps.text) && whole(reps.text) === null, rir: !blank(rir.text) && parseNumber(rir.text, 20) === null }
  const bodyOnly = set.load_convention === 'bodyweight'
  const done = set.completed_at !== null
  const before = prev && (timed ? prev.duration_seconds : prev.reps)

  // Saved on every keystroke, so nothing typed is lost if the app closes.
  const save = (p: Partial<SetRowData>) => void attempt(repo.updateSet(db, set.id, p))
  const toggle = async () => {
    if (done) return save({ completed_at: null })
    if (bad.weight || bad.reps || bad.rir) return toast('Correct the highlighted value first')
    const value = whole(reps.text) ?? before ?? null
    if (value === null) return toast(timed ? 'Enter a time first' : 'Enter reps first')
    const ok = await attempt(repo.updateSet(db, set.id, { weight_kg: bodyOnly ? null : parseWeight(weight.text, unit) ?? prev?.weight_kg ?? null, [timed ? 'duration_seconds' : 'reps']: value, completed_at: now() }))
    if (ok) onDone()
  }
  const input = 'num h-11 w-full min-w-0 rounded-control border border-transparent bg-raised text-center text-[17px] aria-invalid:border-red disabled:opacity-40'
  const type = TYPES.find((t) => t[0] === set.set_type)!
  return (
    <li className={cx('grid items-center gap-1 rounded-control px-1 py-1 transition-colors', live ? 'grid-cols-[40px_minmax(57px,1.15fr)_minmax(43px,.9fr)_44px_44px] min-[375px]:grid-cols-[40px_minmax(62px,1fr)_minmax(57px,1.05fr)_minmax(43px,.85fr)_44px_44px]' : 'grid-cols-[40px_1fr_1fr_64px]', done && live && 'bg-raised/50')}>
      <button type="button" aria-label={`Set ${n} options, ${type[1]}`} onClick={() => setMenu(true)} className={cx('num h-11 rounded-control text-soft hover:bg-raised', set.set_type === 'warmup' && 'text-amber')}>{type[2] || n}</button>
      {live && <span data-testid="last-time" className="num truncate text-center text-xs [word-spacing:-5px] text-mute max-[374px]:hidden">{prev ? `${prev.weight_kg === null || prev.load_convention === 'bodyweight' ? 'BW' : formatNumber(displayWeight(prev.weight_kg, unit), 2)} x ${before ?? '?'}` : '-'}</span>}
      <input aria-label={`Set ${n} weight in ${unit}`} aria-invalid={bad.weight} className={input} inputMode="decimal" disabled={bodyOnly} placeholder={bodyOnly ? 'BW' : ''} value={bodyOnly ? '' : weight.text} {...weight.bind(() => save({ weight_kg: null }))}
        onChange={(e) => { const t = e.target.value; weight.setText(t); const v = parseWeight(t, unit); if (v !== null) save({ weight_kg: v }) }} />
      <input aria-label={timed ? `Set ${n} seconds` : `Set ${n} reps`} aria-invalid={bad.reps} className={input} inputMode="numeric" placeholder={before == null ? '' : String(before)} value={reps.text} {...reps.bind(done ? undefined : () => save({ [timed ? 'duration_seconds' : 'reps']: null }))}
        onChange={(e) => { const t = e.target.value; reps.setText(t); const v = whole(t); if (v !== null) save({ [timed ? 'duration_seconds' : 'reps']: v }) }} />
      <input aria-label={`Set ${n} reps in reserve`} aria-invalid={bad.rir} className={cx(input, 'bg-transparent !border-line')} inputMode="decimal" value={rir.text} {...rir.bind(() => save({ rir: null }))}
        onChange={(e) => { const t = e.target.value; rir.setText(t); const v = parseNumber(t, 20); if (v !== null) save({ rir: v }) }} />
      {live && <button type="button" aria-label={done ? `Undo set ${n}` : `Complete set ${n}`} onClick={toggle} className={cx('grid size-11 place-items-center rounded-control transition-colors', done ? 'pop bg-accent text-on-accent' : 'bg-raised text-mute hover:text-ink')}><Check size={20} strokeWidth={2} /></button>}
      {menu && <SetMenu set={set} n={n} onClose={() => setMenu(false)} />}
    </li>
  )
}

function SetMenu({ set, n, onClose }: { set: SetRowData; n: number; onClose: () => void }) {
  const { db, attempt } = useForge()
  const save = (p: Partial<SetRowData>) => attempt(repo.updateSet(db, set.id, p))
  return (
    <Sheet title={`Set ${n}`} onClose={onClose} footer={<div className="grid grid-cols-2 gap-3">
      <Button onClick={async () => { await attempt(repo.duplicateSet(db, set.id)); onClose() }}><Copy size={18} strokeWidth={1.5} />Duplicate</Button>
      <Button variant="danger" onClick={async () => { await attempt(repo.deleteSet(db, set.id)); onClose() }}><Trash2 size={18} strokeWidth={1.5} />Delete set</Button></div>}>
      <div className="grid gap-4">
        <div role="radiogroup" aria-label="Set type" className="grid grid-cols-3 gap-2">{TYPES.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={set.set_type === v} onClick={() => save({ set_type: v })} className={cx('min-h-11 rounded-control', set.set_type === v ? 'bg-accent text-on-accent' : 'bg-raised text-soft')}>{label}</button>))}</div>
        {set.set_type === 'custom' && <TextArea label="Custom type name" value={set.custom_label} onSave={(custom_label) => save({ custom_label })} />}
        {set.set_type === 'warmup' && <p className="text-sm text-mute">Warm-ups are left out of volume, records and recommendations.</p>}
        <Select label="RPE (effort out of 10, optional)" value={set.rpe === null ? '' : String(set.rpe)} onChange={(v) => save({ rpe: v ? Number(v) : null })} options={[['', 'Not set'], ...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v): [string, string] => [String(v), String(v)])]} />
        <TextArea label="Notes" value={set.notes} onSave={(notes) => save({ notes })} />
      </div>
    </Sheet>
  )
}

function ExerciseMenu({ entry, sets, onClose }: { entry: Entry; sets: SetRowData[]; onClose: () => void }) {
  const { db, attempt } = useForge()
  const save = (p: Partial<Entry>) => attempt(repo.patch(db, 'workout_exercises', entry.id, p))
  const body = sets.some((s) => s.load_convention.startsWith('bodyweight'))
  const act = (work: Promise<unknown>) => { void attempt(work); onClose() }
  return (
    <Sheet title={entry.exercise_name} onClose={onClose}>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3"><Button onClick={() => act(repo.moveExercise(db, entry.id, -1))}>Move up</Button><Button onClick={() => act(repo.moveExercise(db, entry.id, 1))}>Move down</Button></div>
        {body && <Segmented label="Load" value={sets.at(-1)!.load_convention} options={[['bodyweight', 'Body weight'], ['bodyweight_added', 'Added'], ['bodyweight_assisted', 'Assisted']]}
          onChange={(load_convention) => attempt(repo.write(db, sets.map((s) => ({ table: 'workout_sets', row: { ...s, load_convention, weight_kg: load_convention === 'bodyweight' ? null : s.weight_kg } }))))} />}
        <Select label="Rest between sets" value={String(entry.rest_seconds ?? 0)} onChange={(v) => attempt(Promise.all([save({ rest_seconds: Number(v) }), repo.updateExercise(db, entry.exercise_id, { rest_seconds: Number(v) })]))}
          options={[0, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300].map((s) => [String(s), s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'No timer'])} />
        <div><p className="mb-1.5 text-sm text-soft">Joint discomfort</p><Segmented label="Joint discomfort" value={entry.discomfort} options={[[0, 'None'], [1, 'Mild'], [2, 'Moderate'], [3, 'Severe']]} onChange={(discomfort) => save({ discomfort })} />
          {(entry.discomfort ?? 0) >= 2 && <p className="mt-2 text-sm text-amber">Stop this exercise if it hurts. FORGE will not suggest more load for it. See a qualified professional if it continues.</p>}</div>
        <div><p className="mb-1.5 text-sm text-soft">How hard was it?</p><Segmented label="Difficulty" value={entry.difficulty} options={[[1, 'Easy'], [2, 'Light'], [3, 'Right'], [4, 'Hard'], [5, 'Max']]} onChange={(difficulty) => save({ difficulty })} /></div>
        <TextArea label="Notes" value={entry.notes} onSave={(notes) => save({ notes })} />
        <Button variant="danger" onClick={() => act(repo.remove(db, 'workout_exercises', entry.id))}>Remove from workout</Button>
      </div>
    </Sheet>
  )
}

const PLATE_HEIGHT: Record<number, number> = { 45: 26, 35: 23, 25: 26, 20: 24, 15: 21, 10: 17, 5: 13, 2.5: 10, 1.25: 8 }
/** What to load on each side of the bar, drawn to scale. */
function Plates({ kg }: { kg: number }) {
  const { prefs: { weight_unit: unit } } = useForge()
  const p = platesPerSide(kg, unit)
  if (!p) return null
  const groups = [...new Set(p.plates)].map((x) => `${p.plates.filter((y) => y === x).length > 1 ? `${p.plates.filter((y) => y === x).length} x ` : ''}${x}`)
  return (
    <div className="flex h-8 items-center gap-3 px-1 text-sm text-mute">
      <div aria-hidden className="flex items-center"><span className="h-1 w-5 bg-line" />{p.plates.map((x, i) => <span key={i} className={cx('mr-px w-[5px] rounded-[2px]', i === 0 ? 'bg-soft' : 'bg-mute')} style={{ height: PLATE_HEIGHT[x] }} />)}<span className="h-1 w-3 bg-line" /></div>
      <span className="num truncate">{p.plates.length ? `${groups.join(' + ')} per side` : 'Empty bar'}{!p.exact && ', rounded down'}</span>
    </div>
  )
}

export function ExerciseCard({ entry, live = false }: { entry: Entry; live?: boolean }) {
  const { db, prefs: { weight_unit: unit }, attempt, startRest } = useForge()
  const [menu, setMenu] = useState(false)
  const inRouter = useInRouterContext()
  const sets = useLive((d) => repo.setsOf(d, entry.id), [entry.id]) ?? []
  const prev = useLive(async (d) => (live ? repo.previousPerformance(d, entry.exercise_id, entry.workout_id) : null), [entry.exercise_id, live])
  const timed = useLive(async (d) => (await d.exercises.get(entry.exercise_id))?.tracking === 'time', [entry.exercise_id]) ?? false
  const target = useLive(async (d) => (live ? (await repo.recommendationsFor(d, entry.exercise_id)).find((r) => r.status === 'accepted' && !r.outcome) : undefined), [entry.exercise_id, live])
  const used = new Map<string, number>()
  const next = sets.find((s) => !s.completed_at) ?? sets.at(-1)
  return (
    <section aria-label={entry.exercise_name} className="enter rounded-card bg-card p-3">
      <div className="flex items-center justify-between pl-1">
        <div className="min-w-0">
          {inRouter ? <Link to={`/exercises/${entry.exercise_id}`} className="flex min-h-10 items-center truncate text-[17px] font-medium">{entry.exercise_name}</Link> : <span className="text-[17px] font-medium">{entry.exercise_name}</span>}
          {sets[0] && <p className="-mt-1 text-sm text-mute">{LOAD_LABEL[sets[0].load_convention]}{entry.rep_min && entry.rep_max && !timed ? `, ${entry.rep_min} to ${entry.rep_max} reps` : ''}</p>}
        </div>
        <IconButton label={`${entry.exercise_name} options`} onClick={() => setMenu(true)}><Ellipsis size={20} strokeWidth={1.5} /></IconButton>
      </div>
      {target && <p className="mt-2 rounded-control bg-raised px-3 py-2 text-sm text-soft">Your target: <span className="num text-ink">{target.target_weight_kg === null ? 'body weight' : formatWeight(target.target_weight_kg, unit)} x {target.target_reps.join(', ')}</span></p>}
      {live && next?.load_convention === 'barbell_total' && next.weight_kg !== null && <div className="mt-2"><Plates kg={next.weight_kg} /></div>}
      {(entry.discomfort ?? 0) > 0 && <p className="mt-2 px-1 text-sm text-amber">Discomfort noted</p>}
      <div aria-hidden className={cx('mt-2 grid gap-1 px-1 text-center text-xs text-mute', live ? 'grid-cols-[40px_minmax(57px,1.15fr)_minmax(43px,.9fr)_44px_44px] min-[375px]:grid-cols-[40px_minmax(62px,1fr)_minmax(57px,1.05fr)_minmax(43px,.85fr)_44px_44px]' : 'grid-cols-[40px_1fr_1fr_64px]')}>
        <span>Set</span>{live && <span className="max-[374px]:hidden">Last time</span>}<span>{unit}</span><span>{timed ? 'Seconds' : 'Reps'}</span><span title="Reps in reserve">RIR</span>{live && <span />}
      </div>
      <ol className="mt-1 grid gap-0.5">{prev !== undefined && sets.map((s, i) => { // wait for last time's numbers: ticking a set can use them
        const kind = s.set_type === 'warmup' ? 'warmup' : 'work'
        const k = used.get(kind) ?? 0
        used.set(kind, k + 1)
        return <SetRow key={s.id} set={s} n={i + 1} prev={prev?.sets.filter((x) => (x.set_type === 'warmup') === (kind === 'warmup'))[k]} live={live} timed={timed} onDone={() => startRest(entry.rest_seconds ?? 0)} />
      })}</ol>
      <Button variant="quiet" className="mt-1 w-full" onClick={() => attempt(repo.addSet(db, entry.id, live ? {} : { completed_at: now(), reps: timed ? null : 0, duration_seconds: timed ? 0 : null }))}><Plus size={18} strokeWidth={1.5} />Add set</Button>
      {menu && <ExerciseMenu entry={entry} sets={sets} onClose={() => setMenu(false)} />}
    </section>
  )
}
