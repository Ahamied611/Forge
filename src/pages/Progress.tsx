import { ImagePlus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { comparePeriods, consistency, goalProgress, rollingAverage } from '../domain/body.ts'
import { maxChange, MUSCLE_NAMES } from '../domain/coach.ts'
import { addDays, formatDate, localDate, weekStart } from '../domain/dates.ts'
import { currentRecords, findRecordEvents, muscleTotals, volumeBy } from '../domain/strength.ts'
import { MUSCLES } from '../domain/types.ts'
import { displayWeight, formatNumber } from '../domain/units.ts'
import { addPhoto, photoBlob } from '../services/photos.ts'
import { cloud } from '../services/session.ts'
import { BODY_NAMES, CheckinSheet, LogBody, useBodyUnits } from '../ui/BodySheets.tsx'
import { BarsChart, TrendChart } from '../ui/charts.tsx'
import { useForge, useLive } from '../ui/context.tsx'
import { Bar, Button, Card, cx, Empty, Segmented, Sheet, Stat } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { fromDate, RangePicker, type Range } from '../ui/range.tsx'
import { recordText, recordTitle } from '../ui/records.ts'

type View = 'strength' | 'volume' | 'body'
export function Progress() {
  const [view, setView] = useState<View>('strength')
  return (
    <Page title="Progress">
      <Segmented label="Show" value={view} onChange={setView} options={[['strength', 'Strength'], ['volume', 'Volume'], ['body', 'Body']]} className="mb-3 max-w-lg" />
      {view === 'strength' ? <Strength /> : view === 'volume' ? <Volume /> : <Body />}
    </Page>
  )
}

const StartFirst = () => <Link to="/train" className="inline-flex min-h-11 items-center rounded-control bg-raised px-4 text-ink">Open Train</Link>

function Strength() {
  const { prefs: { weight_unit: unit } } = useForge()
  const history = useLive((d) => repo.exposures(d))
  if (!history) return null
  if (!history.length) return <Card><Empty action={<StartFirst />}>Your lifts appear here after your first finished workout.</Empty></Card>
  const names = new Map(history.map((e) => [e.exerciseId, e.exerciseName]))
  const records = new Map(currentRecords(history).filter((r) => r.kind === 'best_e1rm').map((r) => [r.exerciseId, r]))
  const lifts = [...names].map(([id, name]) => { const h = history.filter((e) => e.exerciseId === id); return { id, name, n: h.length, last: h.at(-1)!.date, change: maxChange(h, addDays(localDate(), -90)), max: records.get(id) } }).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1))
  const events = findRecordEvents(history).filter((r) => r.kind !== 'reps_at_weight').slice(-8).reverse()
  return (
    <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] lg:items-start">
      <Card title="Lifts" action={<span className="text-right text-xs text-mute">Est. max, 90-day change</span>}>
        <ul className="-mt-2 -mb-2">{lifts.map((l) => <li key={l.id} className="border-t border-line first:border-0"><Link to={`/exercises/${l.id}`} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1"><span className="block truncate">{l.name}</span><span className="block text-sm text-mute">{l.n} {l.n === 1 ? 'session' : 'sessions'}, last {formatDate(l.last)}</span></span><span className="text-right"><span className="num block">{l.max ? `${formatNumber(displayWeight(l.max.value, unit), 0)} ${unit}` : '-'}</span><span className="num block text-sm text-mute">{l.change ? `${l.change.percent > 0 ? '+' : ''}${formatNumber(l.change.percent, 1)}%` : ''}</span></span></Link></li>)}</ul>
      </Card>
      <Card title="Record log">{events.length ? <ul className="grid gap-3">{events.map((r) => <li key={r.workoutId + r.exerciseId + r.kind} className="flex items-baseline justify-between gap-3"><span className="min-w-0"><span className="block truncate">{r.exerciseName}</span><span className="text-sm text-mute">{recordTitle(r)}, {formatDate(r.date)}</span></span><span className="num shrink-0">{recordText(r, unit)}</span></li>)}</ul> : <Empty>A first session sets the baseline. Beating it adds a record here.</Empty>}</Card>
    </div>
  )
}

function Volume() {
  const { prefs: { weight_unit: unit, include_warmups: includeWarmups } } = useForge()
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const today = localDate()
  const history = useLive((d) => repo.exposures(d))
  if (!history) return null
  if (!history.length) return <Card><Empty action={<StartFirst />}>Volume is weight times reps, added up over your finished workouts.</Empty></Card>
  const by = new Map(volumeBy(history, period, { includeWarmups }).map((v) => [v.key, v.volume]))
  const keys = period === 'week' ? Array.from({ length: 12 }, (_, i) => addDays(weekStart(today), (i - 11) * 7)) : Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 12 + i, 1)); return d.toISOString().slice(0, 10) })
  const first = keys.findIndex((k) => by.has(period === 'week' ? k : k.slice(0, 7)))
  const data = keys.slice(Math.max(0, Math.min(first, 8))).map((k) => ({ date: k, value: displayWeight(by.get(period === 'week' ? k : k.slice(0, 7)) ?? 0, unit) }))
  const week = muscleTotals(history.filter((e) => e.date >= weekStart(today))), four = muscleTotals(history.filter((e) => e.date > addDays(today, -28)))
  const rows = MUSCLES.filter((m) => week[m].sets || four[m].sets).sort((a, b) => four[b].sets - four[a].sets), none = MUSCLES.filter((m) => m !== 'full_body' && !four[m].sets)
  const max = Math.max(1, ...rows.map((m) => Math.max(week[m].sets, four[m].sets / 4)))
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
      <Card title="Total volume"><div className="mb-3"><Segmented label="Period" value={period} onChange={setPeriod} options={[['week', 'Weeks'], ['month', 'Months']]} /></div><BarsChart data={data} unit={unit} label={`Volume per ${period}`} /><p className="mt-2 text-sm text-mute">{includeWarmups ? 'Warm-ups are included.' : 'Warm-ups are left out.'} Dumbbell sets count both hands. Machine stacks only compare with themselves.</p></Card>
      <Card title="Sets per muscle this week">
        <ul className="grid gap-3">{rows.map((m) => <li key={m}><div className="mb-1.5 flex justify-between text-sm"><span className="first-letter:uppercase">{MUSCLE_NAMES[m]}</span><span><span className="num">{formatNumber(week[m].sets)}</span><span className="num text-mute">, avg {formatNumber(four[m].sets / 4)}</span></span></div><Bar value={week[m].sets} max={max} label={`${MUSCLE_NAMES[m]}: ${formatNumber(week[m].sets)} sets this week`} /></li>)}</ul>
        <p className="mt-4 text-sm text-mute">Supporting muscles count as half a set. The average covers four weeks.{none.length > 0 && ` No sets in 28 days for ${none.map((m) => MUSCLE_NAMES[m]).join(', ')}.`}</p>
      </Card>
    </div>
  )
}

function Body() {
  const [kind, setKind] = useState<repo.BodyKind>('weight'), [range, setRange] = useState<Range>(90), [log, setLog] = useState<Row<'body_entries'> | true | null>(null), [checkin, setCheckin] = useState(false)
  const today = localDate()
  const { unit, show } = useBodyUnits()(kind)
  const data = useLive(async (d) => ({ entries: await repo.bodyEntries(d, kind), goal: await repo.goal(d, 'body_weight'), workouts: (await repo.completedWorkouts(d)).map((w) => w.local_date), food: (await d.diary_entries.where('local_date').above(addDays(today, -30)).toArray()).filter((e) => !e.deleted_at).map((e) => e.local_date), check: (await d.checkins.toArray()).filter((c) => !c.deleted_at).sort((a, b) => (a.local_date < b.local_date ? 1 : -1))[0] }), [kind, today])
  if (!data) return null
  const values = data.entries.map((e) => ({ date: e.local_date, value: e.value }))
  const rolled = rollingAverage(values), shown = rolled.filter((r) => r.date >= fromDate(range))
  const last = rolled.at(-1), week = comparePeriods(values, today, 7), month = comparePeriods(values, today, 30)
  const change = (n: number | null) => (n === null ? '-' : `${n > 0 ? '+' : ''}${formatNumber(show(n), 1)}`)
  const g = kind === 'weight' ? data.goal : undefined, now = last?.average ?? last?.value
  const custom = kind === 'custom'
  return (
    <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr] lg:items-start">
      <div className="grid gap-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4">{(Object.keys(BODY_NAMES) as repo.BodyKind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('min-h-10 shrink-0 rounded-control px-3 text-sm', kind === k ? 'bg-ink text-bg' : 'bg-raised text-soft')}>{BODY_NAMES[k]}</button>)}</div>
        <Card title={BODY_NAMES[kind]} action={<Button className="-my-1" onClick={() => setLog(true)}><Plus size={18} strokeWidth={1.5} />Log</Button>}>
          {!last ? <Empty>Nothing logged yet.</Empty> : custom ? null : <>
            <div className="mt-1 mb-3 grid grid-cols-3 gap-3"><Stat label={last.average !== null ? '7-day average' : 'Latest'} value={formatNumber(show(last.average ?? last.value), 1)} unit={unit} /><Stat label="Week" value={change(week.change)} /><Stat label="Month" value={change(month.change)} /></div>
            {shown.length > 1 ? <TrendChart data={shown.map((r) => ({ date: r.date, value: show(r.value), trend: r.average === null ? null : show(r.average) }))} trendName={shown.some((r) => r.average !== null) ? '7-day average' : undefined} unit={unit} label={BODY_NAMES[kind]} /> : <Empty>A chart needs two measurements in this range.</Empty>}
            <div className="mt-2"><RangePicker value={range} onChange={setRange} /></div>
            {kind === 'weight' && <p className="mt-3 text-sm text-mute">Dots are single weigh-ins, the line is the 7-day average. Daily changes are mostly water.</p>}
          </>}
          {g && now !== undefined && <div className="mt-4 border-t border-line pt-4"><div className="mb-2 flex justify-between text-sm"><span className="text-soft">Goal {formatNumber(show(g.target_value), 1)} {unit}</span>{g.start_value !== null && <span className="num">{formatNumber(goalProgress(g.start_value, now, g.target_value) * 100, 0)}%</span>}</div>{g.start_value !== null && <Bar value={goalProgress(g.start_value, now, g.target_value)} max={1} />}</div>}
        </Card>
        {data.entries.length > 0 && <Card title="Entries"><ul className="-mt-2 -mb-2">{[...data.entries].reverse().slice(0, 30).map((e) => <li key={e.id} className="border-t border-line first:border-0"><button type="button" className="flex min-h-12 w-full items-center justify-between" onClick={() => setLog(e)}><span className="text-soft">{formatDate(e.local_date, { weekday: 'short', month: 'short', day: 'numeric' })}{e.label && `, ${e.label}`}</span><span className="num">{formatNumber(show(e.value), 1)} {unit}</span></button></li>)}</ul></Card>}
      </div>
      <div className="grid gap-3">
        <Card title="Consistency, last 30 days"><div className="grid grid-cols-2 gap-3"><Stat label="Trained" value={consistency(data.workouts, today, 30).days} unit="days" /><Stat label="Food logged" value={consistency(data.food, today, 30).days} unit="days" /></div></Card>
        <Card title="Recovery" action={<Button className="-my-1" onClick={() => setCheckin(true)}>Check in</Button>}>{data.check ? <><p className="mb-3 text-sm text-mute">{formatDate(data.check.local_date, { weekday: 'long', month: 'short', day: 'numeric' })}, out of 5</p><div className="grid grid-cols-4 gap-2"><Stat label="Sleep" value={data.check.sleep_quality ?? '-'} /><Stat label="Sore" value={data.check.soreness ?? '-'} /><Stat label="Fatigue" value={data.check.fatigue ?? '-'} /><Stat label="Ready" value={data.check.recovery ?? '-'} /></div></> : <Empty>A quick check-in helps the coach hold back on a bad day.</Empty>}</Card>
        <Photos />
      </div>
      {log && <LogBody kind={kind} entry={log === true ? undefined : log} onClose={() => setLog(null)} />}
      {checkin && <CheckinSheet onClose={() => setCheckin(false)} />}
    </div>
  )
}

function Photos() {
  const { db, attempt } = useForge()
  const photos = useLive(async (d) => (await d.progress_photos.toArray()).filter((p) => !p.deleted_at).sort((a, b) => (a.local_date + a.created_at < b.local_date + b.created_at ? 1 : -1))) ?? []
  const [open, setOpen] = useState<string | null>(null)
  const shown = photos.find((p) => p.id === open), first = photos.at(-1)
  return (
    <Card title="Progress photos" action={<label className="-my-1 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-raised px-4 focus-within:outline-2 focus-within:outline-accent-ink"><ImagePlus size={18} strokeWidth={1.5} />Add<input type="file" data-dense accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attempt(addPhoto(db, f, localDate())) }} /></label>}>
      {photos.length === 0 ? <Empty>Private to you. Location and camera details are removed before a photo is saved.</Empty>
        : <ul className="grid grid-cols-3 gap-2">{photos.map((p) => <li key={p.id}><button type="button" className="block w-full text-left" onClick={() => setOpen(p.id)}><Photo id={p.id} alt={`Photo from ${formatDate(p.local_date)}`} className="aspect-[3/4] w-full rounded-control object-cover" /><span className="mt-1 block text-xs text-mute">{formatDate(p.local_date)}</span></button></li>)}</ul>}
      {shown && <Sheet title={formatDate(shown.local_date, { month: 'long', day: 'numeric', year: 'numeric' })} onClose={() => setOpen(null)} footer={<Button variant="danger" className="w-full" onClick={async () => { if (await attempt(removePhoto(db, shown))) setOpen(null) }}>Delete photo</Button>}>
        <div className={first && first.id !== shown.id ? 'grid grid-cols-2 gap-2' : ''}>{first && first.id !== shown.id && <figure><Photo id={first.id} alt="First photo" className="w-full rounded-control" /><figcaption className="mt-1 text-sm text-mute">{formatDate(first.local_date)}</figcaption></figure>}<figure><Photo id={shown.id} alt="Selected photo" className="w-full rounded-control" /><figcaption className="mt-1 text-sm text-mute">{formatDate(shown.local_date)}</figcaption></figure></div></Sheet>}
    </Card>
  )
}
async function removePhoto(db: Parameters<typeof repo.exposures>[0], p: Row<'progress_photos'>) {
  if (p.uploaded_at && cloud) {
    const uid = (await cloud.auth.getSession()).data.session?.user.id
    const { error } = await cloud.storage.from('progress-photos').remove([`${uid}/${p.storage_path}`])
    if (error) throw new Error('Connect to the internet to delete this photo everywhere')
  }
  await repo.remove(db, 'progress_photos', p.id)
  await db.photo_blobs.delete(p.id)
}
function Photo({ id, alt, className }: { id: string; alt: string; className: string }) {
  const { db } = useForge()
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let url: string | undefined, gone = false
    void photoBlob(db, cloud, id).then((b) => { if (b && !gone) setSrc(url = URL.createObjectURL(b)) }).catch(() => {})
    return () => { gone = true; if (url) URL.revokeObjectURL(url) }
  }, [db, id])
  return src ? <img src={src} alt={alt} className={className} /> : <span className={cx(className, 'grid place-items-center bg-raised text-xs text-mute')}>Not on this device</span>
}
