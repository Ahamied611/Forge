import { ChevronDown, Ellipsis, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { sessionVolume } from '../domain/strength.ts'
import { displayWeight, formatNumber } from '../domain/units.ts'
import { readySound } from '../services/device.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { ExerciseCard } from '../ui/ExerciseCard.tsx'
import { ExercisePicker } from '../ui/ExercisePicker.tsx'
import { Button, Confirm, Empty, Field, IconButton, Sheet, TextArea } from '../ui/kit.tsx'
import { RestBar } from '../ui/RestBar.tsx'

function Clock({ from }: { from: string }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(from)) / 1000)), two = (n: number) => String(n).padStart(2, '0')
  return <span className="num text-sm text-mute">{s >= 3600 && `${Math.floor(s / 3600)}:`}{two(Math.floor((s % 3600) / 60))}:{two(s % 60)}</span>
}

/** Keeps the screen on while training, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const on = async () => { if (!document.hidden) lock = await navigator.wakeLock?.request('screen').catch(() => undefined) }
    void on(); document.addEventListener('visibilitychange', on)
    return () => { document.removeEventListener('visibilitychange', on); void lock?.release().catch(() => {}) }
  }, [])
}

export function Workout({ workout }: { workout: Row<'workouts'> }) {
  const { db, prefs: { weight_unit: unit }, attempt, skipRest } = useForge()
  const go = useNavigate()
  const [open, setOpen] = useState<'add' | 'finish' | 'menu' | 'discard' | null>(null)
  const entries = useLive((d) => repo.exercisesOf(d, workout.id), [workout.id])
  const sets = useLive(async (d) => (await Promise.all((await repo.exercisesOf(d, workout.id)).map((e) => repo.setsOf(d, e.id)))).flat(), [workout.id]) ?? []
  useWakeLock()
  const done = sets.filter((s) => s.completed_at), left = sets.length - done.length
  const finish = async () => { if (await attempt(repo.finishWorkout(db, workout.id))) { skipRest(); go(`/workouts/${workout.id}`, { replace: true, state: { finished: true } }) } else setOpen(null) }
  return (
    <main className="mx-auto max-w-2xl" onPointerDown={readySound}>
      <header className="pt-safe sticky top-(--bar,0px) z-10 flex min-h-14 items-center gap-1 border-b border-line bg-bg px-2">
        <IconButton label="Minimize workout" onClick={() => go('/train')}><ChevronDown size={24} strokeWidth={1.5} /></IconButton>
        <div className="min-w-0 flex-1"><h1 className="truncate font-medium">{workout.name}</h1><Clock from={workout.started_at} /></div>
        <IconButton label="Workout options" onClick={() => setOpen('menu')}><Ellipsis size={20} strokeWidth={1.5} /></IconButton>
        <Button variant="primary" onClick={() => setOpen('finish')}>Finish</Button>
      </header>
      <div className="grid gap-3 px-2 py-3 pb-40">
        <p className="px-2 text-sm text-mute"><span className="num text-soft">{done.length}/{sets.length}</span> sets, <span className="num text-soft">{formatNumber(displayWeight(sessionVolume(sets), unit), 0)}</span> {unit} lifted</p>
        {entries?.length === 0 && <div className="px-2"><Empty>Add your first exercise. Last time's numbers are filled in as a guide.</Empty></div>}
        {entries?.map((e) => <ExerciseCard key={e.id} entry={e} live />)}
        <Button className="w-full" onClick={() => setOpen('add')}><Plus size={18} strokeWidth={1.5} />Add exercise</Button>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20"><div className="pb-safe mx-auto max-w-2xl bg-panel"><RestBar /></div></div>
      {open === 'add' && <ExercisePicker onClose={() => setOpen(null)} onPick={async (id) => { if (await attempt(repo.addExercise(db, workout.id, id))) setOpen(null) }} />}
      {open === 'finish' && <Confirm title="Finish?" action="Finish workout" onClose={() => setOpen(null)} onConfirm={finish}
        body={<p>{done.length} {done.length === 1 ? 'set is' : 'sets are'} completed.{left > 0 && ` ${left} unticked ${left === 1 ? 'set is' : 'sets are'} removed, because only ticked sets count as done.`}</p>} />}
      {open === 'discard' && <Confirm danger title="Discard this workout?" action="Discard" onClose={() => setOpen(null)} onConfirm={async () => { if (await attempt(repo.discardWorkout(db, workout.id))) { skipRest(); go('/train', { replace: true }) } }} body={<p>Every set in this workout is removed from your history.</p>} />}
      {open === 'menu' && <Sheet title="Workout" onClose={() => setOpen(null)}><div className="grid gap-4">
        <NameField workout={workout} /><TextArea label="Workout notes" value={workout.notes} onSave={(notes) => attempt(repo.patch(db, 'workouts', workout.id, { notes }))} />
        <Button variant="danger" onClick={() => setOpen('discard')}>Discard workout</Button></div></Sheet>}
    </main>
  )
}

export function NameField({ workout }: { workout: Row<'workouts'> }) {
  const { db, attempt } = useForge()
  const [name, setName] = useState(workout.name)
  return <Field label="Workout name" value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) void attempt(repo.patch(db, 'workouts', workout.id, { name: e.target.value.trim() })) }} />
}
