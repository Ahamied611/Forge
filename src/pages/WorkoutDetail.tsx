import { Ellipsis, Plus } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import * as repo from '../data/repo.ts'
import { formatDate, localDate } from '../domain/dates.ts'
import { findRecordEvents, sessionVolume } from '../domain/strength.ts'
import { displayWeight, formatNumber } from '../domain/units.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { ExerciseCard } from '../ui/ExerciseCard.tsx'
import { ExercisePicker } from '../ui/ExercisePicker.tsx'
import { Button, Card, Confirm, Empty, Field, IconButton, Sheet, Stat, TextArea } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { recordText, recordTitle } from '../ui/records.ts'
import { useStart } from '../ui/useStart.ts'
import { minutes } from './Train.tsx'
import { NameField } from './Workout.tsx'

export function WorkoutDetail() {
  const { id = '' } = useParams()
  const { db, prefs: { weight_unit: unit }, attempt, toast } = useForge()
  const go = useNavigate(), start = useStart()
  const finished = !!useLocation().state?.finished
  const [open, setOpen] = useState<'menu' | 'delete' | 'template' | 'add' | null>(null)
  const [name, setName] = useState('')
  const data = useLive(async (d) => {
    const w = await d.workouts.get(id)
    if (!w || w.deleted_at || w.status !== 'completed') return null
    const history = await repo.exposures(d)
    return { w, entries: await repo.exercisesOf(d, id), mine: history.filter((e) => e.workoutId === id), records: findRecordEvents(history).filter((r) => r.workoutId === id) }
  }, [id])
  if (data === undefined) return null
  if (data === null) return <Page title="Workout" back><Empty>This workout does not exist any more.</Empty></Page>
  const { w, entries, mine, records } = data
  const sets = mine.flatMap((e) => e.sets).filter((s) => s.set_type !== 'warmup')
  const add = async (exercise: string) => {
    // Only what the user types counts as done, so the suggested sets are replaced by one blank row to fill in.
    const ok = await attempt((async () => {
      const e = await repo.addExercise(db, w.id, exercise)
      for (const s of await repo.setsOf(db, e.id)) await repo.deleteSet(db, s.id)
      const timed = (await db.exercises.get(exercise))!.tracking === 'time'
      await repo.addSet(db, e.id, { weight_kg: null, completed_at: w.ended_at ?? w.started_at, ...(timed ? { duration_seconds: 0 } : { reps: 0 }) })
    })())
    if (ok) setOpen(null)
  }
  return (
    <Page title={finished ? 'Workout complete' : w.name} back={!finished} action={<IconButton label="Workout options" onClick={() => setOpen('menu')}><Ellipsis size={20} strokeWidth={1.5} /></IconButton>}>
      <p className="mb-3 text-soft">{finished && `${w.name}, `}{formatDate(w.local_date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
      <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr] lg:items-start">
        <div className="grid gap-3">
          <Card><div className="grid grid-cols-3 gap-3"><Stat label="Time" value={minutes(w) ?? '-'} unit="min" /><Stat label="Sets" value={sets.length} /><Stat label={`Volume (${unit})`} value={formatNumber(displayWeight(mine.reduce((a, e) => a + sessionVolume(e.sets), 0), unit), 0)} /></div></Card>
          {records.length > 0 && <Card title={records.length === 1 ? 'New record' : `${records.length} new records`}><ul className="grid gap-3">{records.map((r) => <li key={r.kind + r.exerciseId + r.weightKg} className="enter flex items-baseline justify-between gap-3"><span className="min-w-0"><span className="block">{recordTitle(r)}</span><span className="text-sm text-mute">{r.exerciseName}</span></span><span className="num shrink-0">{recordText(r, unit)}</span></li>)}</ul></Card>}
          {finished && <Button variant="primary" onClick={() => go('/train', { replace: true })}>Done</Button>}
          {w.notes && <Card title="Notes"><p className="whitespace-pre-wrap text-soft">{w.notes}</p></Card>}
        </div>
        <div className="grid gap-3"><p className="px-1 text-sm text-mute">Correct any value here. Records and recommendations are worked out again from what you save.</p>{entries.map((e) => <ExerciseCard key={e.id} entry={e} />)}<Button onClick={() => setOpen('add')}><Plus size={18} strokeWidth={1.5} />Add a missed exercise</Button></div>
      </div>
      {open === 'add' && <ExercisePicker onClose={() => setOpen(null)} onPick={add} />}
      {open === 'menu' && <Sheet title="Workout options" onClose={() => setOpen(null)}><div className="grid gap-4">
        <NameField workout={w} />
        <Field label="Date" type="date" max={localDate()} value={w.local_date} onChange={(e) => {
          const date = e.target.value
          if (!date || date > localDate()) return
          const shift = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${w.local_date}T00:00:00Z`)))
          const move = (t: string) => new Date(Date.parse(t) + shift).toISOString()
          void attempt(repo.patch(db, 'workouts', w.id, { local_date: date, started_at: move(w.started_at), ended_at: w.ended_at && move(w.ended_at) }))
        }} />
        <TextArea label="Notes" value={w.notes} onSave={(notes) => attempt(repo.patch(db, 'workouts', w.id, { notes }))} />
        <div className="grid grid-cols-2 gap-3"><Button onClick={() => start({ repeatId: w.id })}>Repeat</Button><Button onClick={() => { setName(w.name); setOpen('template') }}>Save as routine</Button></div>
        <Button variant="danger" onClick={() => setOpen('delete')}>Delete workout</Button></div></Sheet>}
      {open === 'template' && <Sheet title="Save as routine" onClose={() => setOpen(null)} footer={<Button variant="primary" className="w-full" disabled={!name.trim()} onClick={async () => { if (await attempt(repo.saveAsTemplate(db, w.id, name))) { toast('Routine saved'); setOpen(null) } }}>Save routine</Button>}><Field label="Routine name" value={name} onChange={(e) => setName(e.target.value)} /></Sheet>}
      {open === 'delete' && <Confirm danger title="Delete this workout?" action="Delete" onClose={() => setOpen(null)} onConfirm={async () => { if (await attempt(repo.remove(db, 'workouts', w.id))) go('/train', { replace: true }) }} body={<p>Its sets leave your history, records and recommendations.</p>} />}
    </Page>
  )
}
