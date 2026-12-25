import { useEffect, useState } from 'react'
import { formatDate, localDate } from '../domain/dates.ts'
import { formatNumber } from '../domain/units.ts'
import { connectHealth, disconnectHealth, healthOn, importWeights, readHealth, type HealthToday } from '../services/health.ts'
import { useForge } from './context.tsx'
import { Button, Card, Stat } from './kit.tsx'

/** Settings: the one place to connect or disconnect. */
export function HealthSettings() {
  const { db, attempt, toast } = useForge()
  const [on, setOn] = useState(healthOn)
  const connect = () => attempt((async () => { await connectHealth(); setOn(true); await importWeights(db); toast('Apple Health is connected') })())
  return (
    <Card title="Apple Health and Garmin">
      <p className="mb-3 text-sm text-soft">{on ? 'FORGE reads your steps, sleep, resting heart rate and weight. If something is missing on Home, open the Health app, tap your picture, then Apps, then FORGE, and turn it on.' : 'Show your steps, sleep and resting heart rate on Home, and bring in your weigh-ins. FORGE only reads this data. It stays on your iPhone, except weigh-ins, which join your other records.'}</p>
      <p className="mb-3 text-sm text-soft">Garmin watch: in the Garmin Connect app, open Settings, then Connected Apps, then Apple Health, and turn it on.</p>
      {on ? <Button className="w-full" onClick={() => { disconnectHealth(); setOn(false) }}>Disconnect</Button> : <Button variant="primary" className="w-full" onClick={connect}>Connect Apple Health</Button>}
    </Card>
  )
}

/** Home: today's numbers, read fresh each time the app is opened. */
export function HealthCard() {
  const { db } = useForge()
  const [data, setData] = useState<HealthToday | null>(null)
  useEffect(() => {
    const read = () => { if (document.hidden) return; void readHealth().then(setData); void importWeights(db).catch((e) => console.warn('Weigh-ins could not be read', e)) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [db])
  if (!data) return null
  const { steps, sleepMinutes: sleep, restingHr: hr } = data
  return (
    <Card title="Recovery">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Steps" value={steps === null ? '-' : formatNumber(steps, 0)} />
        <Stat label="Sleep" value={sleep === null ? '-' : `${Math.floor(sleep / 60)}h ${sleep % 60}m`} />
        <Stat label="Resting HR" value={hr?.bpm ?? '-'} unit={hr ? 'bpm' : undefined} note={hr && hr.date !== localDate() ? formatDate(hr.date) : undefined} />
      </div>
      {steps === null && sleep === null && !hr && <p className="mt-3 text-sm text-soft">Apple Health has nothing for FORGE to read yet. Check access in Settings here.</p>}
    </Card>
  )
}
