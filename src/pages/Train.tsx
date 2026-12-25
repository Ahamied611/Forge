import { BookOpen, Pencil, Play, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import * as repo from '../data/repo.ts'
import { addDays, formatDate, localDate, weekStart } from '../domain/dates.ts'
import { sessionVolume } from '../domain/strength.ts'
import { displayWeight, formatNumber } from '../domain/units.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { Button, Card, cx, Empty, IconButton } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { useStart } from '../ui/useStart.ts'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const minutes = (w: { started_at: string; ended_at: string | null }) => (w.ended_at ? Math.max(1, Math.round((Date.parse(w.ended_at) - Date.parse(w.started_at)) / 60000)) : null)

export function Train() {
  const { prefs: { weight_unit: unit } } = useForge()
  const go = useNavigate(), start = useStart()
  const today = localDate()
  const data = useLive(async (d) => {
    const live = <T extends { deleted_at: string | null }>(r: T[]) => r.filter((x) => !x.deleted_at)
    const templates = live(await d.workout_templates.toArray()).sort((a, b) => a.position - b.position)
    const lists = await Promise.all(templates.map(async (t) => { const items = await repo.templateExercises(d, t.id); const ex = await d.exercises.bulkGet(items.map((i) => i.exercise_id)); return ex.map((e) => e?.name ?? '') }))
    return { templates: templates.map((t, i) => ({ ...t, names: lists[i] })), programs: live(await d.programs.toArray()), done: await repo.completedWorkouts(d), history: await repo.exposures(d), active: await repo.activeWorkout(d) }
  })
  if (!data) return null
  const { templates, programs, done, history, active } = data
  const groups = [...programs.map((p) => ({ name: p.name, list: templates.filter((t) => t.program_id === p.id) })), { name: programs.length ? 'Other routines' : 'Routines', list: templates.filter((t) => !programs.some((p) => p.id === t.program_id)) }].filter((g) => g.list.length)
  const summary = (id: string) => { const e = history.filter((h) => h.workoutId === id); return { sets: e.reduce((a, x) => a + x.sets.filter((s) => s.set_type !== 'warmup').length, 0), volume: e.reduce((a, x) => a + sessionVolume(x.sets), 0) } }
  return (
    <Page title="Train">
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div className="grid gap-3">
          {active ? <Button variant="primary" className="w-full" onClick={() => go('/workout')}><Play size={18} strokeWidth={1.5} />Resume {active.name}</Button>
            : <Button variant={templates.length ? 'secondary' : 'primary'} className="w-full" onClick={() => start({ name: 'Workout' })}>Start empty workout</Button>}
          {groups.map((g) => (
            <Card key={g.name} title={g.name}>
              <ul className="-mt-2">{g.list.map((t) => (
                <li key={t.id} className="flex items-center gap-1 border-t border-line py-2 first:border-0">
                  <div className="min-w-0 flex-1"><p className="truncate">{t.name}{t.weekday !== null && <span className="text-sm text-mute">, {DAYS[t.weekday]}</span>}</p><p className="truncate text-sm text-mute">{t.names.join(', ')}</p></div>
                  <IconButton label={`Edit ${t.name}`} onClick={() => go(`/routines/${t.id}`)}><Pencil size={18} strokeWidth={1.5} /></IconButton>
                  <Button aria-label={`Start ${t.name}`} disabled={!!active} onClick={() => start({ templateId: t.id })}>Start</Button>
                </li>))}</ul>
            </Card>))}
          {templates.length === 0 && <Card title="Routines"><Empty>A routine holds your exercises, sets, rep ranges and rest times, ready to start.</Empty></Card>}
          <div className="grid grid-cols-2 gap-3"><Button onClick={() => go('/routines/new')}><Plus size={18} strokeWidth={1.5} />New routine</Button><Button onClick={() => go('/exercises')}><BookOpen size={18} strokeWidth={1.5} />Exercises</Button></div>
        </div>
        <div className="grid gap-3">
          <Card title="Last 5 weeks"><Calendar today={today} dates={new Set(done.map((w) => w.local_date))} /></Card>
          <Card title="Recent workouts">
            {done.length === 0 ? <Empty>Finished workouts are listed here. You can open one to correct or repeat it.</Empty>
              : <ul className="-mt-2 -mb-2">{done.slice(0, 30).map((w) => { const s = summary(w.id); return (
                <li key={w.id} className="border-t border-line first:border-0"><Link to={`/workouts/${w.id}`} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1"><span className="block truncate">{w.name}</span><span className="block text-sm text-mute">{formatDate(w.local_date, { weekday: 'short', month: 'short', day: 'numeric' })}{minutes(w) && `, ${minutes(w)} min`}</span></span><span className="text-right"><span className="num block">{formatNumber(displayWeight(s.volume, unit), 0)} {unit}</span><span className="block text-sm text-mute">{s.sets} sets</span></span></Link></li>) })}</ul>}
          </Card>
        </div>
      </div>
    </Page>
  )
}

function Calendar({ today, dates }: { today: string; dates: Set<string> }) {
  const from = addDays(weekStart(today), -28)
  return (
    <ol className="grid grid-cols-7 gap-1 text-center">{Array.from({ length: 35 }, (_, i) => addDays(from, i)).map((d) => (
      <li key={d} aria-label={`${formatDate(d)}${dates.has(d) ? ', trained' : ''}`} className={cx('num grid h-9 place-items-center rounded-[6px] text-sm', dates.has(d) ? 'bg-accent text-on-accent' : d === today ? 'bg-raised text-ink' : d > today ? 'text-mute/50' : 'text-mute')}>{Number(d.slice(8))}</li>))}</ol>
  )
}
