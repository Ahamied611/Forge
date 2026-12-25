import { CalendarDays, ChevronRight, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import * as repo from '../data/repo.ts'
import type { ForgeDB } from '../data/db.ts'
import { addDays, formatDate, localDate, weekStart } from '../domain/dates.ts'
import { useLive } from '../ui/context.tsx'
import { Button, Card, cx, Empty, IconButton, Sheet } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { useStart } from '../ui/useStart.ts'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const PAGE = 30
export const minutes = (w: { started_at: string; ended_at: string | null }) => (w.ended_at ? Math.max(1, Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 60000)) : null)

async function routines(d: ForgeDB) {
  const live = <T extends { deleted_at: string | null }>(r: T[]) => r.filter((x) => !x.deleted_at)
  const templates = live(await d.workout_templates.toArray()).sort((a, b) => a.position - b.position)
  const list = await Promise.all(templates.map(async (t) => {
    const items = await repo.templateExercises(d, t.id), ex = await d.exercises.bulkGet(items.map((i) => i.exercise_id))
    return { ...t, lines: items.map((i, n) => ({ id: i.id, sets: i.target_sets, name: ex[n]?.name ?? '' })) }
  }))
  const programs = live(await d.programs.toArray())
  return [...programs.map((p) => ({ name: p.name, list: list.filter((t) => t.program_id === p.id) })), { name: programs.length ? 'Other routines' : 'Routines', list: list.filter((t) => !programs.some((p) => p.id === t.program_id)) }].filter((g) => g.list.length)
}

function TrainPage({ children }: { children: ReactNode }) {
  const go = useNavigate(), start = useStart()
  const [open, setOpen] = useState<'start' | 'calendar' | null>(null)
  const data = useLive(async (d) => ({ groups: await routines(d), active: await repo.activeWorkout(d), dates: new Set((await repo.completedWorkouts(d)).map((w) => w.local_date)) }))
  const tab = ({ isActive }: { isActive: boolean }) => cx('grid min-h-10 flex-1 place-items-center rounded-[6px] px-2 text-sm transition-colors', isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink')
  return (
    <Page title="Train" action={<>
      <IconButton label="Calendar" onClick={() => setOpen('calendar')}><CalendarDays size={20} strokeWidth={1.5} /></IconButton>
      <IconButton label="Start a workout" onClick={() => (data?.active ? go('/workout') : setOpen('start'))}><Plus size={24} strokeWidth={2} /></IconButton></>}>
      <div className="max-w-2xl">
        <nav aria-label="Train" className="mb-5 flex rounded-control bg-panel p-1"><NavLink to="/train" end className={tab}>Log</NavLink><NavLink to="/train/routines" className={tab}>Routines</NavLink></nav>
        {children}
      </div>
      {open === 'calendar' && data && <Sheet title="Last 5 weeks" onClose={() => setOpen(null)}><Calendar today={localDate()} dates={data.dates} /></Sheet>}
      {open === 'start' && data && <Sheet title="Start a workout" onClose={() => setOpen(null)}>
        <ul>{data.groups.flatMap((g) => g.list).map((t) => <li key={t.id} className="border-b border-line"><button type="button" className="flex min-h-14 w-full items-center gap-3 text-left" onClick={() => start({ templateId: t.id })}><span className="min-w-0 flex-1 truncate text-lg">{t.name}</span><ChevronRight size={18} strokeWidth={1.5} className="text-mute" /></button></li>)}</ul>
        <Button className="mt-4 w-full" onClick={() => start({ name: 'Workout' })}>Empty workout</Button></Sheet>}
    </Page>
  )
}

const Lines = ({ list }: { list: { id: string; sets: number | null; name: string }[] }) => <>{list.map((l) => <span key={l.id} className="block truncate leading-6 text-soft">{l.sets ? <><span className="num">{l.sets}</span>x </> : ''}{l.name}</span>)}</>

export function Train() {
  const [count, setCount] = useState(PAGE)
  const data = useLive(async (d) => {
    const lines = new Map<string, { id: string; sets: number; name: string }[]>()
    for (const e of await repo.exposures(d)) {
      const sets = e.sets.filter((s) => s.set_type !== 'warmup').length
      if (sets) lines.set(e.workoutId, [...(lines.get(e.workoutId) ?? []), { id: e.workoutExerciseId, sets, name: e.exerciseName }])
    }
    return { done: await repo.completedWorkouts(d), lines }
  })
  const months = new Map<string, NonNullable<typeof data>['done']>()
  for (const w of data?.done.slice(0, count) ?? []) months.set(w.local_date.slice(0, 7), [...(months.get(w.local_date.slice(0, 7)) ?? []), w])
  return (
    <TrainPage>{data && <>
      {data.done.length === 0 && <Card><Empty>Your finished workouts are listed here, newest first. Tap the plus to start one.</Empty></Card>}
      <div className="grid gap-7">{[...months].map(([month, list]) => {
        const title = formatDate(`${month}-01`, { month: 'long', year: 'numeric' }), total = data.done.filter((w) => w.local_date.startsWith(month)).length
        return (
          <section key={month} aria-label={title}>
            <div className="mb-2 flex items-baseline justify-between px-4 text-soft"><h2 className="font-medium">{title}</h2><span>{total} {total === 1 ? 'workout' : 'workouts'}</span></div>
            <ul className="rounded-card bg-card px-4">{list.map((w) => (
              <li key={w.id} className="border-t border-line first:border-0"><Link to={`/workouts/${w.id}`} className="flex gap-4 py-4">
                <span className="h-fit w-12 shrink-0 overflow-hidden rounded-control bg-raised text-center"><span className="block bg-line py-0.5 text-xs text-soft">{formatDate(w.local_date, { weekday: 'short' })}</span><span className="num block py-1 text-lg font-medium">{Number(w.local_date.slice(8))}</span></span>
                <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><span className="truncate text-lg font-medium">{w.name}</span>{minutes(w) && <span className="shrink-0 text-sm text-mute"><span className="num">{minutes(w)}</span> min</span>}</span><Lines list={data.lines.get(w.id) ?? []} /></span>
              </Link></li>))}</ul>
          </section>)
      })}</div>
      {data.done.length > count && <Button className="mt-5 w-full" onClick={() => setCount(count + PAGE)}>Show older workouts</Button>}
    </>}</TrainPage>
  )
}

export function Routines() {
  const go = useNavigate(), start = useStart()
  const data = useLive(async (d) => ({ groups: await routines(d), active: await repo.activeWorkout(d) }))
  return (
    <TrainPage>{data && <>
      {data.groups.length === 0 && <Card><Empty>A routine holds your exercises, sets, rep ranges and rest times, ready to start.</Empty></Card>}
      <div className="grid gap-7">{data.groups.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h2 className="mb-2 px-4 font-medium text-soft">{g.name}</h2>
          <ul className="rounded-card bg-card px-4">{g.list.map((t) => (
            <li key={t.id} className="flex items-start gap-3 border-t border-line py-4 first:border-0">
              <Link to={`/routines/${t.id}`} aria-label={`Edit ${t.name}`} className="min-h-11 min-w-0 flex-1"><span className="block truncate text-lg font-medium">{t.name}</span>{t.weekday !== null && <span className="block text-sm text-mute">{DAYS[t.weekday]}</span>}<Lines list={t.lines} /></Link>
              <Button aria-label={`Start ${t.name}`} disabled={!!data.active} onClick={() => start({ templateId: t.id })}>Start</Button>
            </li>))}</ul>
        </section>))}</div>
      <div className="mt-5 grid grid-cols-2 gap-3"><Button onClick={() => go('/routines/new')}>New routine</Button><Button onClick={() => go('/exercises')}>Exercises</Button></div>
    </>}</TrainPage>
  )
}

function Calendar({ today, dates }: { today: string; dates: Set<string> }) {
  const from = addDays(weekStart(today), -28)
  return (
    <ol className="grid grid-cols-7 gap-1 text-center">{Array.from({ length: 35 }, (_, i) => addDays(from, i)).map((d) => (
      <li key={d} aria-label={`${formatDate(d)}${dates.has(d) ? ', trained' : ''}`} className={cx('num grid h-9 place-items-center rounded-[6px] text-sm', dates.has(d) ? 'bg-accent text-on-accent' : d === today ? 'bg-raised text-ink' : d > today ? 'text-mute/50' : 'text-mute')}>{Number(d.slice(8))}</li>))}</ol>
  )
}
