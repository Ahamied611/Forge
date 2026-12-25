import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import { MUSCLE_NAMES } from '../domain/coach.ts'
import { MUSCLES, type Muscle } from '../domain/types.ts'
import { CreateExercise } from '../ui/ExercisePicker.tsx'
import { useLive } from '../ui/context.tsx'
import { cx, Empty, IconButton, Sheet } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export function Library() {
  const [q, setQ] = useState(''), [muscle, setMuscle] = useState<Muscle | null>(null), [archived, setArchived] = useState(false), [creating, setCreating] = useState(false)
  const all = useLive((d) => repo.listExercises(d, { archived: true })) ?? []
  const text = q.trim().toLowerCase()
  const list = all.filter((e) => !!e.archived_at === archived && (!muscle || e.muscle === muscle || e.secondary_muscles.includes(muscle)) && (!text || [e.name, ...e.aliases].some((n) => n.toLowerCase().includes(text))))
  return (
    <Page title="Exercises" back action={<IconButton label="New exercise" onClick={() => setCreating(true)}><Plus size={24} strokeWidth={2} /></IconButton>}>
      <input type="search" placeholder="Search by name" aria-label="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 w-full rounded-control border border-line bg-card px-3" />
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4">{MUSCLES.map((m) => <button key={m} type="button" aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)} className={cx('min-h-10 shrink-0 rounded-control px-3 text-sm', muscle === m ? 'bg-ink text-bg' : 'bg-raised text-soft')}>{cap(MUSCLE_NAMES[m])}</button>)}<button type="button" aria-pressed={archived} onClick={() => setArchived(!archived)} className={cx('min-h-10 shrink-0 rounded-control px-3 text-sm', archived ? 'bg-ink text-bg' : 'bg-raised text-soft')}>Archived</button></div>
      <p className="mt-4 text-sm text-mute"><span className="num">{list.length}</span> exercises</p>
      {list.length === 0 && all.length > 0 && <Empty>{archived ? 'No archived exercises.' : 'Nothing matches. You can create it as your own exercise.'}</Empty>}
      <ul className="lg:grid lg:grid-cols-2 lg:gap-x-8">{list.map((e) => <li key={e.id} className="border-b border-line"><Link to={`/exercises/${e.id}`} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate">{e.name}</span><span className="shrink-0 text-sm text-mute">{cap(MUSCLE_NAMES[e.muscle])}, {e.equipment}</span></Link></li>)}</ul>
      {creating && <Sheet title="New exercise" onClose={() => setCreating(false)}><CreateExercise name={q} onCreated={() => setCreating(false)} /></Sheet>}
    </Page>
  )
}
