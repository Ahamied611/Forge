import { ArrowRight, Droplet, Scale, Utensils } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import * as repo from '../data/repo.ts'
import { consistency, comparePeriods, rollingAverage } from '../domain/body.ts'
import { addDays, formatDate, localDate, weekStart } from '../domain/dates.ts'
import { sumNutrition } from '../domain/nutrition.ts'
import { findRecordEvents, sessionVolume } from '../domain/strength.ts'
import { displayWeight, formatNumber, formatWeight, mlToFlOz } from '../domain/units.ts'
import { healthOn } from '../services/health.ts'
import { LogBody } from '../ui/BodySheets.tsx'
import { useForge, useLive } from '../ui/context.tsx'
import { HealthCard, StepsLine, useStepEnergy } from '../ui/Health.tsx'
import { Bar, Button, Card, cx, Empty, Ring, Stat } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { recordText, recordTitle } from '../ui/records.ts'
import { useRecs } from '../ui/useRecs.ts'
import { useStart } from '../ui/useStart.ts'

export function Home() {
  const { prefs, db, attempt } = useForge()
  const unit = prefs.weight_unit, oz = prefs.length_unit === 'in', today = localDate()
  const go = useNavigate()
  const start = useStart()
  const [weigh, setWeigh] = useState(false)
  const day = useLive(async (d) => ({ entries: await repo.diary(d, today), goals: await repo.goalsOn(d, today), water: await repo.waterOn(d, today) }), [today])
  const training = useLive(async (d) => ({ history: await repo.exposures(d), done: await repo.completedWorkouts(d), routines: (await d.workout_templates.toArray()).filter((t) => !t.deleted_at), goal: await repo.goal(d, 'workouts_per_week'), logged: (await d.diary_entries.where('local_date').above(addDays(today, -7)).toArray()).filter((e) => !e.deleted_at) }), [today])
  const weights = useLive(async (d) => (await repo.bodyEntries(d, 'weight')).map((w) => ({ date: w.local_date, value: w.value })))
  const recs = useRecs()
  const walk = useStepEnergy(today, day?.goals)
  if (!day || !training || !weights) return null

  const total = sumNutrition(day.entries), goals = day.goals
  const ml = day.water.reduce((a, w) => a + w.ml, 0)
  const water = (x: number) => (oz ? Math.round(mlToFlOz(x)) : x)
  const week = weekStart(today)
  const thisWeek = training.done.filter((w) => w.local_date >= week)
  const target = training.goal?.target_value
  const records = [...new Map(findRecordEvents(training.history).filter((r) => r.kind === 'heaviest_weight' || r.kind === 'best_e1rm').sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1)).map((r) => [r.exerciseId, r])).values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3) // newest one per exercise
  const weekVolume = (from: string, to: string) => training.history.filter((e) => e.date >= from && e.date < to).reduce((a, e) => a + sessionVolume(e.sets), 0)
  const volume = weekVolume(week, addDays(week, 7)), last = weekVolume(addDays(week, -7), week)
  const weight = rollingAverage(weights).at(-1), month = comparePeriods(weights, today, 30)
  const kcalTarget = goals ? goals.kcal + (walk?.extra ?? 0) : null, kcalLeft = kcalTarget === null ? null : kcalTarget - total.kcal
  const lastByRoutine = (id: string) => training.done.find((w) => w.template_id === id)?.started_at ?? ''
  // The routine for today's weekday if one is set, otherwise the one that has waited longest.
  const next = training.routines.find((t) => t.weekday === new Date().getDay()) ?? [...training.routines].sort((a, b) => (lastByRoutine(a.id) < lastByRoutine(b.id) ? -1 : 1))[0]
  const trained = training.done.some((w) => w.local_date === today)
  const tip = recs?.find((r) => r.status === 'pending' && r.action === 'increase') ?? recs?.find((r) => r.status === 'pending')
  const signed = (kg: number) => `${kg > 0 ? '+' : ''}${formatNumber(displayWeight(kg, unit), 1)} ${unit}`

  return (
    <Page title={formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}>
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div className="grid gap-3">
          <Card>
            <div className="flex items-center gap-5">
              <Ring value={total.kcal} max={kcalTarget} size={136} label={kcalTarget !== null ? `${formatNumber(total.kcal, 0)} of ${formatNumber(kcalTarget, 0)} kcal eaten` : `${formatNumber(total.kcal, 0)} kcal eaten`}>
                <div className="num text-[28px] leading-none" data-testid="kcal-eaten">{formatNumber(total.kcal, 0)}</div><div className="mt-1 text-sm text-mute">{kcalTarget !== null ? `of ${formatNumber(kcalTarget, 0)} kcal` : 'kcal'}</div>
              </Ring>
              <div className="grid min-w-0 flex-1 gap-3">
                {([['Protein', 'protein_g'], ['Carbs', 'carbs_g'], ['Fat', 'fat_g']] as const).map(([label, k]) => (
                  <div key={k}><div className="mb-1.5 flex justify-between gap-2 text-sm"><span className="text-soft">{label}</span><span className="num whitespace-nowrap">{formatNumber(total[k], 0)}{goals ? <span className="text-mute">/{formatNumber(goals[k], 0)}<span className="max-[374px]:hidden"> g</span></span> : ' g'}</span></div><Bar value={total[k]} max={goals?.[k] ?? 0} tone={k === 'protein_g' ? 'accent' : 'mute'} /></div>))}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 text-sm text-soft">
              <span>{kcalLeft === null ? <Link to="/settings" className="inline-flex min-h-10 items-center underline underline-offset-4">Set your daily targets</Link> : kcalLeft >= 0 ? <><span className="num text-ink">{formatNumber(kcalLeft, 0)}</span> kcal left</> : <><span className="num text-ink">{formatNumber(-kcalLeft, 0)}</span> kcal over target</>}</span>
              <span className="flex items-center gap-1.5"><Droplet size={16} strokeWidth={1.5} /><span className="num">{formatNumber(water(ml), 0)}{goals ? `/${formatNumber(water(goals.water_ml), 0)}` : ''}</span> {oz ? 'fl oz' : 'ml'}</span>
            </div>
            <StepsLine walk={walk} />
          </Card>
          <Card title={!trained && next?.weekday === new Date().getDay() ? 'Today' : 'Next workout'}>
            {next ? <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><p className="truncate text-lg">{next.name}</p><p className="text-sm text-mute">{trained ? 'You already trained today' : lastByRoutine(next.id) ? `Last done ${formatDate(lastByRoutine(next.id).slice(0, 10))}` : 'Not done yet'}</p></div><Button variant={trained ? 'secondary' : 'primary'} onClick={() => start({ templateId: next.id })}>Start</Button></div>
              : <Empty action={<Button onClick={() => go('/train/routines')}>Open routines</Button>}>No routine yet. Build one, or start an empty workout and save it afterwards.</Empty>}
          </Card>
          {tip && <Card title={tip.exercise_name} action={<Link to="/coach" className="flex min-h-10 items-center gap-1 text-sm text-soft">Coach<ArrowRight size={16} strokeWidth={1.5} /></Link>}>
            <p className="num text-lg">{tip.target_weight_kg === null ? 'Body weight' : formatWeight(tip.target_weight_kg, unit)} x {tip.target_reps.join(', ')}</p><p className="mt-1 text-soft">{tip.explanation}</p></Card>}
        </div>
        <div className="grid gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Button className="!min-h-14 flex-col !gap-1 !px-1 text-sm" onClick={() => go('/nutrition')}><Utensils size={18} strokeWidth={1.5} />Food</Button>
            <Button className="!min-h-14 flex-col !gap-1 !px-1 text-sm" onClick={() => attempt(repo.addWater(db, oz ? 236.588 : 250, today))}><Droplet size={18} strokeWidth={1.5} />{oz ? '8 fl oz' : '250 ml'}</Button>
            <Button className="!min-h-14 flex-col !gap-1 !px-1 text-sm" onClick={() => setWeigh(true)}><Scale size={18} strokeWidth={1.5} />Weight</Button>
          </div>
          {healthOn() && <HealthCard />}
          <Card title="This week">
            <div className="grid grid-cols-2 gap-x-3 gap-y-4">
              <Stat label="Workouts" value={thisWeek.length} unit={target ? `of ${target}` : undefined} />
              <Stat label="Volume" value={formatNumber(displayWeight(volume, unit), 0)} unit={unit} note={last ? `${formatNumber(displayWeight(last, unit), 0)} last week` : undefined} />
              <Stat label="Body weight" value={weight ? formatNumber(displayWeight(weight.value, unit), 1) : '-'} unit={weight ? unit : undefined} note={month.change !== null ? `${signed(month.change)} in 30 days` : weight ? formatDate(weight.date) : 'Not logged'} />
              <Stat label="Food logged" value={consistency(training.logged.map((e) => e.local_date), today, 7).days} unit="of 7 days" />
            </div>
            <Week today={today} dates={training.done.map((w) => w.local_date)} />
          </Card>
          <Card title="Latest records">
            {records.length ? <ul className="grid gap-3">{records.map((r) => <li key={r.kind + r.exerciseId + r.weightKg + r.date} className="flex items-baseline justify-between gap-3"><span className="min-w-0"><span className="block truncate">{r.exerciseName}</span><span className="text-sm text-mute">{recordTitle(r)}, {formatDate(r.date)}</span></span><span className="num shrink-0">{recordText(r, unit)}</span></li>)}</ul>
              : <Empty>Records appear once you beat an earlier session of the same exercise.</Empty>}
          </Card>
        </div>
      </div>
      {weigh && <LogBody kind="weight" onClose={() => setWeigh(false)} />}
    </Page>
  )
}

function Week({ today, dates }: { today: string; dates: string[] }) {
  const from = weekStart(today)
  return (
    <ol className="mt-4 grid grid-cols-7 gap-1 border-t border-line pt-3 text-center text-xs text-mute">{Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => {
      const done = dates.includes(d)
      return <li key={d} aria-label={`${formatDate(d, { weekday: 'long' })}${done ? ', trained' : ''}`} className={cx('grid justify-items-center gap-1.5', d === today && 'text-ink')}>{formatDate(d, { weekday: 'narrow' })}<span className={cx('size-2 rounded-full', done ? 'bg-accent' : 'bg-raised')} /></li>
    })}</ol>
  )
}
