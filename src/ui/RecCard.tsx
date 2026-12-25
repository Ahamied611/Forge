import { useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { describeSets } from '../domain/coach.ts'
import { formatDate } from '../domain/dates.ts'
import { formatWeight } from '../domain/units.ts'
import { useForge } from './context.tsx'
import { Button, Confirm, Tag } from './kit.tsx'

const ACTIONS = { increase: 'Add weight', add_reps: 'Add reps', maintain: 'Keep the weight', reconsider: 'Go lighter' }
const CONFIDENCE = { high: 'High confidence', moderate: 'Moderate confidence', low: 'Low confidence', insufficient: 'Not enough data yet' }
const OUTCOME = { met: 'You met this target.', partly_met: 'You met part of this target.', not_met: 'The target was not met.', not_comparable: 'The next session was too different to compare.' }

export function RecCard({ rec: r, compact }: { rec: Row<'recommendations'>; compact?: boolean }) {
  const { db, prefs: { weight_unit: unit }, attempt } = useForge()
  const [rejecting, setRejecting] = useState(false)
  const [why, setWhy] = useState('')
  const decide = (s: 'accepted' | 'rejected') => attempt(repo.decideRecommendation(db, r.id, s, why.trim() || null)).then(() => setRejecting(false))
  const before = r.previous_performance.sets.map((s) => ({ ...s, load_convention: r.load_convention }))
  return (
    <article aria-label={r.exercise_name} className="rounded-card bg-card p-4">
      <div className="flex items-start justify-between gap-3"><Link to={`/exercises/${r.exercise_id}`} className="-my-1.5 flex min-h-10 items-center font-medium">{r.exercise_name}</Link><Tag tone={r.confidence === 'high' ? 'accent' : r.confidence === 'moderate' ? 'mute' : 'amber'}>{CONFIDENCE[r.confidence]}</Tag></div>
      <div className="mt-2 grid grid-cols-[88px_1fr] items-baseline gap-x-3 gap-y-1.5">
        {!compact && <><span className="text-sm text-mute">{formatDate(r.previous_performance.date)}</span><span className="num text-soft">{describeSets(before, unit)}</span></>}
        <span className="text-sm text-mute">Next time</span><span className="num text-lg">{r.target_weight_kg === null ? 'Body weight' : formatWeight(r.target_weight_kg, unit)} x {r.target_reps.join(', ')}</span>
      </div>
      <p className="mt-3 text-soft"><span className="text-ink">{ACTIONS[r.action]}.</span> {r.explanation}</p>
      {r.observations.length > 0 && <ul className="mt-2 grid gap-1 text-sm text-mute">{r.observations.map((o) => <li key={o}>{o}</li>)}</ul>}
      {r.outcome && <p className="mt-3 text-sm text-soft">{OUTCOME[r.outcome]}</p>}
      <div className="mt-4">{r.status === 'pending' ? <div className="grid grid-cols-2 gap-3"><Button onClick={() => setRejecting(true)}>Not now</Button><Button variant="primary" onClick={() => decide('accepted')}>Accept</Button></div>
        : <p className="flex min-h-11 items-center justify-between text-sm"><Tag tone={r.status === 'accepted' ? 'accent' : 'mute'}>{r.status === 'accepted' ? 'Accepted' : 'Declined'}</Tag>{!r.outcome && <Button variant="quiet" onClick={() => attempt(repo.patch(db, 'recommendations', r.id, { status: 'pending', decided_at: null }))}>Change</Button>}</p>}</div>
      {rejecting && <Confirm title="Not this time?" action="Decline" onClose={() => setRejecting(false)} onConfirm={() => decide('rejected')} body={<><p>Your weights stay as they are.</p><label className="mt-3 block text-sm">Reason (optional)<input value={why} onChange={(e) => setWhy(e.target.value)} className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3" /></label></>} />}
    </article>
  )
}
