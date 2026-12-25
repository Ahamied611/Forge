import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import { formatDate, localDate } from '../domain/dates.ts'
import { stepEnergy, type StepEnergy } from '../domain/steps.ts'
import { formatNumber } from '../domain/units.ts'
import { connectHealth, disconnectHealth, healthOn, importWeights, readHealth, readSteps, type HealthToday } from '../services/health.ts'
import { useForge, useLive } from './context.tsx'
import { Button, Card, Segmented, Stat } from './kit.tsx'

/** Settings: the one place to connect or disconnect. */
export function HealthSettings() {
  const { db, prefs, attempt, toast } = useForge()
  const [on, setOn] = useState(healthOn)
  const connect = () => attempt((async () => { await connectHealth(); setOn(true); await importWeights(db); toast('Apple Health is connected') })())
  return (
    <Card title="Apple Health and Garmin">
      <p className="mb-3 text-sm text-soft">{on ? 'FORGE reads your steps, sleep, resting heart rate and weight. If something is missing on Home, open the Health app, tap your picture, then Apps, then FORGE, and turn it on.' : 'Show your steps, sleep and resting heart rate on Home, and bring in your weigh-ins. FORGE only reads this data. It stays on your iPhone, except weigh-ins, which join your other records.'}</p>
      <p className="mb-3 text-sm text-soft">Garmin watch: in the Garmin Connect app, open Settings, then Connected Apps, then Apple Health, and turn it on.</p>
      {on && <div className="mb-3 border-t border-line pt-3"><div className="grid grid-cols-[1fr_minmax(150px,1fr)] items-center gap-3"><span>Count calories from steps</span><Segmented label="Count calories from steps" value={prefs.count_steps ? 'yes' : 'no'} options={[['yes', 'On'], ['no', 'Off']]} onChange={(v) => attempt(repo.savePreferences(db, { count_steps: v === 'yes' }))} /></div>
        <p className="mt-2 text-sm text-mute">Walking raises what you can eat that day. A target FORGE estimated already includes a usual day, so only steps beyond that are added.</p></div>}
      {on ? <Button className="w-full" onClick={() => { disconnectHealth(); setOn(false) }}>Disconnect</Button> : <Button variant="primary" className="w-full" onClick={connect}>Connect Apple Health</Button>}
    </Card>
  )
}

export const sleepText = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`

/** Runs now and each time the app comes back to the front. */
export function useOnOpen(work: () => void, deps: unknown[]) {
  useEffect(() => {
    const run = () => { if (!document.hidden) work() }
    run()
    document.addEventListener('visibilitychange', run)
    return () => document.removeEventListener('visibilitychange', run)
  }, deps)
}

type Walk = { steps: number; energy: StepEnergy | null; extra: number } | null
/** What the day's steps add to the calorie target. Null when steps are off, unknown or there is no target. */
export function useStepEnergy(date: string, goals: { kcal: number; source: 'estimated' | 'manual' } | null | undefined): Walk {
  const { prefs } = useForge()
  const [read, setRead] = useState<{ date: string; steps: number | null } | null>(null)
  const on = healthOn() && prefs.count_steps
  useOnOpen(() => { if (on) void readSteps(date).then((steps) => setRead({ date, steps })) }, [on, date])
  const me = useLive(async (d) => ({ person: await repo.profile(d), weight: (await repo.bodyEntries(d, 'weight')).at(-1)?.value ?? null }))
  if (!on || !goals || !me || read?.date !== date || !read.steps) return null
  const energy = stepEnergy({ steps: read.steps, heightCm: me.person?.height_cm ?? null, weightKg: me.weight, target: goals.source, activity: me.person?.activity_level ?? null })
  return { steps: read.steps, energy, extra: energy?.extra ?? 0 }
}

export function StepsLine({ walk }: { walk: Walk }) {
  if (!walk) return null
  const { steps, energy } = walk, n = (x: number) => formatNumber(x, 0)
  if (!energy) return <p className="mt-2 text-sm text-soft">Add your height and weight to count the calories from your {n(steps)} steps.</p>
  return <p className="mt-2 text-sm text-soft">{n(steps)} steps burned about {n(energy.burned)} kcal.{energy.covered === 0 ? ' That is added to your target.' : (energy.extra > 0 ? ` ${n(energy.extra)} kcal of that is beyond your usual day and added to your target.` : ` Your target already includes the first ${n(energy.covered)} steps.`)}</p>
}

/** Home: today's numbers, read fresh each time the app is opened. */
export function HealthCard() {
  const { db } = useForge()
  const [data, setData] = useState<HealthToday | null>(null)
  useOnOpen(() => { void readHealth().then(setData); void importWeights(db).catch((e) => console.warn('Weigh-ins could not be read', e)) }, [db])
  if (!data) return null
  const { steps, sleepMinutes: sleep, restingHr: hr } = data
  return (
    <Link to="/recovery" className="block rounded-card"><Card title="Recovery" action={<ArrowRight size={18} strokeWidth={1.5} className="text-soft" aria-hidden />}>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Steps" value={steps === null ? '-' : formatNumber(steps, 0)} />
        <Stat label="Sleep" value={sleep === null ? '-' : sleepText(sleep)} />
        <Stat label="Resting HR" value={hr?.bpm ?? '-'} unit={hr ? 'bpm' : undefined} note={hr && hr.date !== localDate() ? formatDate(hr.date) : undefined} />
      </div>
      {steps === null && sleep === null && !hr && <p className="mt-3 text-sm text-soft">Apple Health has nothing for FORGE to read yet. Check access in Settings here.</p>}
    </Card></Link>
  )
}
