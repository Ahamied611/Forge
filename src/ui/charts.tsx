import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../domain/dates.ts'
import { formatNumber } from '../domain/units.ts'

export interface Point { date: string; value: number | null; trend?: number | null }
const axis = { stroke: 'var(--color-line)', tick: { fill: 'var(--color-mute)', fontSize: 12, fontFamily: 'var(--font-mono)' }, tickLine: false, axisLine: false } as const
const compact = (n: number) => (Math.abs(n) >= 10000 ? `${formatNumber(n / 1000, 0)}K` : formatNumber(n, 1))
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

function Tip({ active, payload, unit, digits = 1, name }: any) {
  const p = active && payload?.[0]?.payload
  if (!p) return null
  return (
    <div className="rounded-control border border-line bg-raised px-3 py-2 text-sm">
      <div className="text-mute">{formatDate(p.date, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
      {p.value != null && <div className="num">{formatNumber(p.value, digits)} {unit}</div>}
      {p.trend != null && <div className="text-soft">{name}: <span className="num">{formatNumber(p.trend, digits)} {unit}</span></div>}
    </div>
  )
}

/** One measure over real time. With `trend`, points are quiet dots and the average is the line. */
export function TrendChart({ data, unit, label, trendName, digits }: { data: Point[]; unit: string; label: string; trendName?: string; digits?: number }) {
  const points = data.map((d) => ({ ...d, t: ms(d.date) }))
  return (
    <div role="img" aria-label={`${label}, ${data.length} points. The values are listed below the chart.`} className="draw h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 22, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(t) => formatDate(iso(t))} minTickGap={44} {...axis} />
          <YAxis width={44} domain={['auto', 'auto']} tickFormatter={compact} {...axis} />
          <Tooltip content={<Tip unit={unit} digits={digits} name={trendName} />} cursor={{ stroke: 'var(--color-mute)', strokeWidth: 1 }} isAnimationActive={false} />
          <Line dataKey="value" stroke={trendName ? 'transparent' : 'var(--color-accent-ink)'} strokeWidth={2} strokeLinecap="round" connectNulls isAnimationActive={false}
            dot={{ r: trendName ? 3 : data.length > 40 ? 0 : 4, fill: trendName ? 'var(--color-mute)' : 'var(--color-accent-ink)', stroke: 'var(--color-card)', strokeWidth: trendName ? 0 : 2 }} activeDot={{ r: 5 }} />
          {trendName && <Line dataKey="trend" stroke="var(--color-accent-ink)" strokeWidth={2} strokeLinecap="round" connectNulls dot={false} isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Totals per period. The latest period carries the accent. */
export function BarsChart({ data, unit, label, digits = 0 }: { data: { date: string; value: number | null }[]; unit: string; label: string; digits?: number }) {
  return (
    <div role="img" aria-label={`${label}. ${data.map((d) => `${formatDate(d.date)}: ${d.value === null ? 'no data' : `${formatNumber(d.value, digits)} ${unit}`}`).join('. ')}`} className="lift h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.map((d, i) => ({ ...d, fill: i === data.length - 1 ? 'var(--color-accent-ink)' : 'var(--color-mute)' }))} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="date" tickFormatter={(d) => formatDate(d)} minTickGap={28} {...axis} />
          <YAxis width={44} tickFormatter={compact} {...axis} />
          <Tooltip content={<Tip unit={unit} digits={digits} />} cursor={{ fill: 'var(--color-raised)' }} isAnimationActive={false} />
          <Bar dataKey="value" maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
