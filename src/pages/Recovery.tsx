import { useState } from 'react'
import { Navigate } from 'react-router'
import { formatDate } from '../domain/dates.ts'
import { formatNumber } from '../domain/units.ts'
import { healthOn, readWeek, type HealthDay } from '../services/health.ts'
import { BarsChart } from '../ui/charts.tsx'
import { sleepText, useOnOpen } from '../ui/Health.tsx'
import { Card, Empty } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'

const average = (xs: (number | null)[]) => { const known = xs.filter((x) => x !== null); return known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null }

export function Recovery() {
  const [week, setWeek] = useState<HealthDay[] | null>(null)
  useOnOpen(() => { if (healthOn()) void readWeek().then(setWeek) }, [])
  if (!healthOn()) return <Navigate to="/settings" replace />
  if (!week) return <Page title="Recovery" back><p role="status" className="py-4 text-soft">Reading Apple Health</p></Page>
  const sleep = average(week.map((d) => d.sleepMinutes)), steps = average(week.slice(0, -1).map((d) => d.steps)) // today is not over, so it would pull the average down
  return (
    <Page title="Recovery" back>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <Card title="Sleep">
          {sleep === null ? <Empty>No sleep in Apple Health for the last 7 days. Wear your watch overnight, and check that Garmin Connect shares sleep with Apple Health.</Empty> : <>
            <p className="mb-3"><span className="num text-2xl">{sleepText(sleep)}</span><span className="ml-2 text-sm text-mute">average a night</span></p>
            <BarsChart data={week.map((d) => ({ date: d.date, value: d.sleepMinutes === null ? null : d.sleepMinutes / 60 }))} unit="hours" digits={1} label="Sleep for each of the last 7 nights" /></>}
        </Card>
        <Card title="Steps">
          {week.every((d) => d.steps === null) ? <Empty>No steps in Apple Health for the last 7 days. Check that FORGE may read them in the Health app.</Empty> : <>
            {steps !== null && <p className="mb-3"><span className="num text-2xl">{formatNumber(steps, 0)}</span><span className="ml-2 text-sm text-mute">average a day, before today</span></p>}
            <BarsChart data={week.map((d) => ({ date: d.date, value: d.steps }))} unit="steps" label="Steps for each of the last 7 days" /></>}
        </Card>
        <Card title="Day by day" className="lg:col-span-2">
          <table className="w-full text-left"><thead><tr className="text-sm text-mute"><th className="pb-2 font-normal">Day</th><th className="pb-2 text-right font-normal">Sleep</th><th className="pb-2 text-right font-normal">Steps</th></tr></thead>
            <tbody>{[...week].reverse().map((d) => <tr key={d.date} className="border-t border-line"><td className="py-2.5">{formatDate(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td className="num text-right">{d.sleepMinutes === null ? '-' : sleepText(d.sleepMinutes)}</td><td className="num text-right">{d.steps === null ? '-' : formatNumber(d.steps, 0)}</td></tr>)}</tbody></table>
        </Card>
      </div>
    </Page>
  )
}
