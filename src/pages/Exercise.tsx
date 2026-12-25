import { Ellipsis, Star } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import * as repo from '../data/repo.ts'
import { describeSets, maxChange, MUSCLE_NAMES } from '../domain/coach.ts'
import { formatDate } from '../domain/dates.ts'
import { defaultIncrement, detectPlateau } from '../domain/progression.ts'
import { averageWorkingWeight, bestSet, currentRecords, estimateOneRepMax, isWorkingSet, MAX_REPS_FOR_ESTIMATE, sessionVolume, volumeBy } from '../domain/strength.ts'
import type { Exposure, LoadConvention } from '../domain/types.ts'
import { displayWeight, formatNumber, parseNumber, parseWeight } from '../domain/units.ts'
import { BarsChart, TrendChart } from '../ui/charts.tsx'
import { useForge, useLive } from '../ui/context.tsx'
import { Button, Card, Empty, Field, IconButton, Segmented, Sheet, Stat, TextArea } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { fromDate, RangePicker, type Range } from '../ui/range.tsx'
import { recordText, recordTitle } from '../ui/records.ts'
import { useRecs } from '../ui/useRecs.ts'
import { RecCard } from '../ui/RecCard.tsx'

type Measure = 'max' | 'weight' | 'volume' | 'reps'
const MEASURES: [Measure, string][] = [['max', 'Est. max'], ['weight', 'Weight'], ['volume', 'Volume'], ['reps', 'Reps']]
const bestMax = (e: Exposure) => { const all = e.sets.filter(isWorkingSet).flatMap((s) => estimateOneRepMax(s, e.bodyweightKg) ?? []); return all.length ? Math.max(...all) : null }

export function Exercise() {
  const { id = '' } = useParams()
  const { db, prefs: { weight_unit: unit, include_warmups: includeWarmups }, attempt } = useForge()
  const [range, setRange] = useState<Range>(90), [measure, setMeasure] = useState<Measure>('max'), [edit, setEdit] = useState(false), [all, setAll] = useState(false)
  const data = useLive(async (d) => {
    const e = (await repo.listExercises(d, { archived: true })).find((x) => x.id === id) ?? null
    return { e, history: await repo.exposures(d, id) }
  }, [id])
  const rec = useRecs(id)?.[0]
  if (!data) return null
  const { e, history } = data
  if (!e) return <Page title="Exercise" back><Empty>This exercise does not exist any more.</Empty></Page>
  // Loads recorded in different ways are never drawn on one line.
  const convention = history.at(-1)?.sets.find(isWorkingSet)?.load_convention ?? e.load_convention
  const same = history.filter((h) => h.sets.find(isWorkingSet)?.load_convention === convention)
  const shown = same.filter((h) => h.date >= fromDate(range))
  const w = (kg: number | null) => (kg === null ? null : displayWeight(kg, unit))
  const value = (h: Exposure) => ({ max: () => w(bestMax(h)), weight: () => { const x = h.sets.filter((s) => isWorkingSet(s) && s.weight_kg !== null).map((s) => s.weight_kg!); return x.length ? w(Math.max(...x)) : null }, volume: () => w(sessionVolume(h.sets, { includeWarmups })), reps: () => h.sets.filter(isWorkingSet).reduce((a, s) => a + (s.reps ?? 0), 0) })[measure]()
  const points = shown.map((h) => ({ date: h.date, value: value(h) })).filter((p) => p.value !== null)
  const records = currentRecords(history).filter((r) => r.convention === convention)
  const main = records.filter((r) => r.kind !== 'reps_at_weight'), reps = records.filter((r) => r.kind === 'reps_at_weight' && r.weightKg).sort((a, b) => b.weightKg - a.weightKg).slice(0, 6)
  const plateau = detectPlateau(same), change = maxChange(same, fromDate(90))
  const last = same.at(-1), best = last && bestSet(last.sets, last.bodyweightKg), avg = last && averageWorkingWeight(last.sets)
  const weeks = volumeBy(shown, 'week', { includeWarmups }).map((v) => ({ date: v.key, value: displayWeight(v.volume, unit) }))
  const timed = e.tracking === 'time'
  const list = [...history].reverse()
  return (
    <Page title={e.name} back action={<><IconButton label={e.is_favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => attempt(repo.updateExercise(db, e.id, { is_favorite: !e.is_favorite }))}><Star size={20} strokeWidth={1.5} className={e.is_favorite ? 'fill-accent-ink text-accent-ink' : ''} /></IconButton><IconButton label="Exercise settings" onClick={() => setEdit(true)}><Ellipsis size={20} strokeWidth={1.5} /></IconButton></>}>
      <p className="mb-3 text-soft first-letter:uppercase">{MUSCLE_NAMES[e.muscle]}{e.secondary_muscles.length > 0 && `, also ${e.secondary_muscles.map((m) => MUSCLE_NAMES[m]).join(', ')}`}</p>
      {history.length === 0 ? <Card><Empty>No completed sets yet. Charts, records and advice start with your first session.</Empty></Card> : (
        <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] lg:items-start">
          <div className="grid gap-3">
            {!timed && <Card>
              <Segmented label="Measure" value={measure} onChange={setMeasure} options={MEASURES} />
              <div className="mt-3">{points.length > 1 ? <TrendChart data={points} unit={measure === 'reps' ? 'reps' : unit} label={`${MEASURES.find((m) => m[0] === measure)![1]} for ${e.name}`} />
                : <div className="grid h-52 content-center"><Empty>{points.length === 1 ? 'One session in this range. A line needs two.' : measure === 'max' ? `No estimate in this range. It needs a weighted set of ${MAX_REPS_FOR_ESTIMATE} reps or fewer.` : 'No sessions in this range.'}</Empty></div>}</div>
              <div className="mt-2"><RangePicker value={range} onChange={setRange} /></div>
              {measure === 'max' && <p className="mt-3 text-sm text-mute">Estimated with the Epley formula from sets of up to {MAX_REPS_FOR_ESTIMATE} reps. It is not a tested maximum.</p>}
              {same.length < history.length && <p className="mt-2 text-sm text-mute">{history.length - same.length} sessions with another kind of load are not in this chart.</p>}
            </Card>}
            {!timed && last && <Card title="Last session"><div className="grid grid-cols-3 gap-3"><Stat label="Best set" value={best ? `${best.weight_kg ? displayWeight(best.weight_kg, unit) : 'BW'} x ${best.reps}` : '-'} /><Stat label={`Average (${unit})`} value={avg === null || avg === undefined ? '-' : formatNumber(displayWeight(avg, unit), 1)} /><Stat label={`Volume (${unit})`} value={formatNumber(displayWeight(sessionVolume(last.sets, { includeWarmups }), unit), 0)} /></div>
              <p className="mt-4 text-sm text-soft">{change ? `Estimated max changed ${change.percent > 0 ? '+' : ''}${formatNumber(change.percent, 1)}% over the last 90 days. ` : ''}{plateau.status === 'possible' ? `Progress may have stalled over ${plateau.sessions} sessions. ${plateau.reasons.join(' ')}` : plateau.status === 'insufficient' ? 'There are too few sessions to judge a plateau.' : 'No sign of a plateau.'}</p></Card>}
            {weeks.length > 1 && !timed && <Card title="Weekly volume"><BarsChart data={weeks} unit={unit} label={`Weekly volume of ${e.name}`} /></Card>}
            <Card title="History"><ul className="-mt-2 -mb-2">{list.slice(0, all ? undefined : 20).map((h) => (
              <li key={h.workoutExerciseId} className="border-t border-line first:border-0"><Link to={`/workouts/${h.workoutId}`} className="flex min-h-14 items-center gap-4 py-2"><span className="w-14 shrink-0 text-sm text-mute">{formatDate(h.date)}</span><span className="num min-w-0 flex-1">{timed ? (h.sets as { duration_seconds?: number | null }[]).map((s) => `${s.duration_seconds ?? 0} s`).join(', ') : describeSets(h.sets.filter(isWorkingSet), unit)}</span></Link></li>))}</ul>
              {!all && list.length > 20 && <Button variant="quiet" className="mt-3 w-full" onClick={() => setAll(true)}>Show all {list.length} sessions</Button>}</Card>
          </div>
          <div className="grid gap-3">
            {rec && <RecCard rec={rec} compact />}
            {!timed && <Card title="Personal records">{main.length ? <ul className="grid gap-3">{main.map((r) => <li key={r.kind} className="flex items-baseline justify-between gap-3"><span><span className="block">{recordTitle(r)}</span><span className="text-sm text-mute">{formatDate(r.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span></span><span className="num">{recordText(r, unit)}</span></li>)}</ul> : <Empty>No weighted records yet.</Empty>}
              {reps.length > 0 && <><h3 className="mt-5 mb-2 text-sm text-mute">Most reps by weight</h3><dl className="grid grid-cols-2 gap-x-6 gap-y-2">{reps.map((r) => <div key={r.weightKg} className="num flex justify-between"><dt className="text-soft">{displayWeight(r.weightKg, unit)}</dt><dd>{r.reps}</dd></div>)}</dl></>}</Card>}
          </div>
        </div>
      )}
      {edit && <EditExercise e={e} onClose={() => setEdit(false)} />}
    </Page>
  )
}

const LOADS: Record<LoadConvention, string> = { barbell_total: 'Bar included', dumbbell_per_hand: 'Per dumbbell', dumbbell_combined: 'Total weight', machine_displayed: 'Machine stack', bodyweight: 'Body weight', bodyweight_added: 'Added weight', bodyweight_assisted: 'Assistance' }
function EditExercise({ e, onClose }: { e: repo.Exercise; onClose: () => void }) {
  const { db, prefs: { weight_unit: unit }, attempt } = useForge()
  const [v, setV] = useState({ name: e.name, min: String(e.rep_min ?? ''), max: String(e.rep_max ?? ''), sets: String(e.target_sets ?? ''), inc: String(displayWeight(e.increment_kg ?? defaultIncrement(e.equipment, e.movement, unit), unit)), rest: String(e.rest_seconds ?? '') })
  const f = (k: keyof typeof v, label: string) => <Field label={label} inputMode={k === 'name' ? undefined : 'decimal'} value={v[k]} onChange={(x) => setV({ ...v, [k]: x.target.value })} />
  const int = (s: string, max: number) => { const n = parseNumber(s, max); return n !== null && Number.isInteger(n) ? n : null }
  const min = int(v.min, 100), max = int(v.max, 100), inc = parseWeight(v.inc, unit), sets = v.sets ? int(v.sets, 20) : null, rest = v.rest ? int(v.rest, 3600) : null
  const ok = v.name.trim() && min && max && min <= max && inc && (!v.sets || sets) && (!v.rest || rest !== null)
  const own = !e.library_id
  return (
    <Sheet title="Exercise settings" onClose={onClose} footer={<Button variant="primary" className="w-full" disabled={!ok} onClick={async () => { if (await attempt(repo.updateExercise(db, e.id, { ...(own ? { name: v.name.trim() } : {}), rep_min: min, rep_max: max, increment_kg: inc, target_sets: sets, rest_seconds: rest }))) onClose() }}>Save</Button>}>
      <div className="grid gap-4">
        {own && f('name', 'Exercise name')}
        <div className="grid grid-cols-2 gap-3">{f('min', 'Reps from')}{f('max', 'Reps to')}{f('sets', 'Target sets')}{f('inc', `Weight step (${unit})`)}{f('rest', 'Rest (seconds)')}</div>
        <p className="text-sm text-mute">The coach adds reps up to the top of this range before it suggests the next weight step. Weights mean: {LOADS[e.load_convention].toLowerCase()}.</p>
        <TextArea label="Notes" value={e.notes} onSave={(notes) => attempt(repo.updateExercise(db, e.id, { notes }))} />
        <Button onClick={async () => { if (await attempt(repo.updateExercise(db, e.id, { archived_at: e.archived_at ? null : new Date().toISOString() }))) onClose() }}>{e.archived_at ? 'Restore to the library' : 'Archive'}</Button>
      </div>
    </Sheet>
  )
}
