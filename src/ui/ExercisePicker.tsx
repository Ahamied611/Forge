import { Plus, Star } from 'lucide-react'
import { useState } from 'react'
import * as repo from '../data/repo.ts'
import { MUSCLE_NAMES } from '../domain/coach.ts'
import { EQUIPMENT, MUSCLES, type Equipment, type LoadConvention, type Muscle } from '../domain/types.ts'
import { useForge, useLive } from './context.tsx'
import { Button, cx, Empty, Field, IconButton, Segmented, Select, Sheet } from './kit.tsx'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const LOAD: Record<Equipment, LoadConvention> = { barbell: 'barbell_total', dumbbell: 'dumbbell_per_hand', cable: 'machine_displayed', machine: 'machine_displayed', bodyweight: 'bodyweight', kettlebell: 'dumbbell_combined', band: 'bodyweight', other: 'dumbbell_combined' }

export function CreateExercise({ name: initial, onCreated }: { name: string; onCreated: (id: string) => void }) {
  const { db, attempt } = useForge()
  const [name, setName] = useState(initial)
  const [muscle, setMuscle] = useState<Muscle>('chest')
  const [equipment, setEquipment] = useState<Equipment>('barbell')
  const [load, setLoad] = useState<LoadConvention>('barbell_total')
  const [tracking, setTracking] = useState<'reps' | 'time'>('reps')
  return (
    <div className="grid gap-4">
      <Field label="Exercise name" value={name} onChange={(e) => setName(e.target.value)} />
      <Select label="Main muscle" value={muscle} onChange={(v) => setMuscle(v as Muscle)} options={MUSCLES.map((m) => [m, cap(MUSCLE_NAMES[m])])} />
      <Select label="Equipment" value={equipment} onChange={(v) => { setEquipment(v as Equipment); setLoad(LOAD[v as Equipment]) }} options={EQUIPMENT.map((e) => [e, cap(e)])} />
      {equipment === 'dumbbell' && <Segmented label="Weight means" value={load} onChange={setLoad} options={[['dumbbell_per_hand', 'Per dumbbell'], ['dumbbell_combined', 'Total weight']]} />}
      <Segmented label="Track" value={tracking} onChange={setTracking} options={[['reps', 'Reps'], ['time', 'Time']]} />
      <Button variant="primary" disabled={!name.trim()} onClick={() => attempt(repo.createExercise(db, { name, muscle, equipment, load_convention: load, tracking }).then((e) => onCreated(e.id)))}>Create exercise</Button>
    </div>
  )
}

export function ExercisePicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const { db, attempt } = useForge()
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<Muscle | null>(null)
  const [creating, setCreating] = useState(false)
  const all = useLive((d) => repo.listExercises(d)) ?? []
  const recent = useLive(async (d) => new Map((await repo.exposures(d)).map((e, i) => [e.exerciseId, i]))) ?? new Map<string, number>()
  const text = q.trim().toLowerCase()
  const score = (e: repo.Exercise) => (text && e.name.toLowerCase().startsWith(text) ? 1e6 : 0) + (e.is_favorite ? 1e5 : 0) + (recent.get(e.id) ?? -1)
  const list = all.filter((e) => (!muscle || e.muscle === muscle || e.secondary_muscles.includes(muscle)) && (!text || [e.name, ...e.aliases].some((n) => n.toLowerCase().includes(text))))
    .sort((a, b) => score(b) - score(a) || a.name.length - b.name.length || a.name.localeCompare(b.name))
  if (creating) return <Sheet title="New exercise" onClose={onClose}><CreateExercise name={q} onCreated={onPick} /></Sheet>
  return (
    <Sheet title="Add exercise" onClose={onClose} footer={<Button className="w-full" onClick={() => setCreating(true)}><Plus size={18} strokeWidth={1.5} />Create exercise</Button>}>
      <div className="sticky top-0 z-10 -mx-4 bg-panel px-4 pb-2">
        <input type="search" placeholder="Search exercises" aria-label="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 w-full rounded-control border border-line bg-card px-3" />
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4">{MUSCLES.map((m) => <button key={m} type="button" aria-pressed={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)} className={cx('min-h-10 shrink-0 rounded-control px-3 text-sm', muscle === m ? 'bg-ink text-bg' : 'bg-raised text-soft')}>{cap(MUSCLE_NAMES[m])}</button>)}</div>
      </div>
      {list.length === 0 && <Empty>Nothing matches. You can create it as your own exercise.</Empty>}
      <ul>{list.map((e) => (
        <li key={e.id} className="flex items-center border-b border-line last:border-0">
          <button type="button" onClick={() => onPick(e.id)} className="min-h-14 flex-1 py-2 text-left"><span className="block">{e.name}</span><span className="block text-sm text-mute">{cap(MUSCLE_NAMES[e.muscle])}, {e.equipment}{recent.has(e.id) ? ', used before' : ''}</span></button>
          <IconButton label={e.is_favorite ? `Remove ${e.name} from favorites` : `Favorite ${e.name}`} aria-pressed={e.is_favorite} onClick={() => attempt(repo.updateExercise(db, e.id, { is_favorite: !e.is_favorite }))}><Star size={18} strokeWidth={1.5} className={e.is_favorite ? 'fill-accent-ink text-accent-ink' : ''} /></IconButton>
        </li>))}</ul>
    </Sheet>
  )
}
