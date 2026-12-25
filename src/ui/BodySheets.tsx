import { useState } from 'react'
import * as repo from '../data/repo.ts'
import type { Row } from '../data/schema.ts'
import { formatDate, localDate } from '../domain/dates.ts'
import { displayLength, displayWeight, formatNumber, inToCm, parseNumber, parseWeight } from '../domain/units.ts'
import { useForge, useLive } from './context.tsx'
import { Button, Field, Segmented, Sheet, TextArea } from './kit.tsx'

export const BODY_NAMES: Record<repo.BodyKind, string> = { weight: 'Body weight', body_fat: 'Body fat', waist: 'Waist', chest: 'Chest', arm: 'Arm', thigh: 'Thigh', custom: 'Custom' }

export function useBodyUnits() {
  const { prefs } = useForge()
  return (kind: repo.BodyKind) => kind === 'weight'
    ? { unit: prefs.weight_unit as string, show: (v: number) => displayWeight(v, prefs.weight_unit), read: (t: string) => { const v = parseWeight(t, prefs.weight_unit); return v !== null && v >= 20 && v <= 400 ? v : null } }
    : kind === 'body_fat' ? { unit: '%', show: (v: number) => v, read: (t: string) => { const v = parseNumber(t, 79); return v ? v : null } }
      : { unit: prefs.length_unit as string, show: (v: number) => displayLength(v, prefs.length_unit), read: (t: string) => { const v = parseNumber(t, 400); return v ? (prefs.length_unit === 'in' ? inToCm(v) : v) : null } }
}

/** Adds a measurement, or corrects one. */
export function LogBody({ kind, entry, onClose }: { kind: repo.BodyKind; entry?: Row<'body_entries'>; onClose: () => void }) {
  const { db, attempt } = useForge()
  const { unit, show, read } = useBodyUnits()(kind)
  const [text, setText] = useState(entry ? String(formatNumber(show(entry.value), 2).replaceAll(',', '')) : '')
  const [date, setDate] = useState(entry?.local_date ?? localDate())
  const [label, setLabel] = useState(entry?.label ?? '')
  const value = read(text)
  const ok = value !== null && date && date <= localDate() && (kind !== 'custom' || label.trim())
  const save = async () => {
    const work = entry ? repo.patch(db, 'body_entries', entry.id, { value: Math.round(value! * 1000) / 1000, local_date: date, label: label.trim() || null }) : repo.logBody(db, { kind, value: value!, date, label: label.trim() || undefined })
    if (await attempt(work)) onClose()
  }
  return (
    <Sheet title={BODY_NAMES[kind]} onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ok) void save() }}>
        {kind === 'custom' && <Field label="Measurement name" value={label} onChange={(e) => setLabel(e.target.value)} />}
        <Field label={`${BODY_NAMES[kind]} (${unit})`} inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} error={text.trim() && value === null ? 'Check this value' : undefined} />
        <Field label="Date" type="date" max={localDate()} value={date} onChange={(e) => setDate(e.target.value)} />
        <Button type="submit" variant="primary" disabled={!ok}>{entry ? 'Save changes' : 'Log it'}</Button>
        {entry && <Button variant="danger" onClick={async () => { if (await attempt(repo.remove(db, 'body_entries', entry.id))) onClose() }}>Delete</Button>}
      </form>
    </Sheet>
  )
}

const SCALES = [['sleep_quality', 'Sleep quality', 'Poor', 'Great'], ['soreness', 'Muscle soreness', 'None', 'Severe'], ['fatigue', 'Fatigue', 'Fresh', 'Exhausted'], ['recovery', 'Overall recovery', 'Poor', 'Full']] as const
export function CheckinSheet({ onClose }: { onClose: () => void }) {
  const { db, attempt } = useForge()
  const today = localDate()
  const c = useLive(async (d) => (await d.checkins.where('local_date').equals(today).toArray()).find((x) => !x.deleted_at) ?? null, [today])
  if (c === undefined) return null
  const save = (p: object) => attempt(repo.saveCheckin(db, today, p))
  return (
    <Sheet title="How are you today?" onClose={onClose} footer={<Button variant="primary" className="w-full" onClick={onClose}>Done</Button>}>
      <p className="mb-4 text-sm text-mute">{formatDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}. Low recovery makes the coach more careful with load. Nothing here is a diagnosis.</p>
      <div className="grid gap-4">{SCALES.map(([k, label, low, high]) => (
        <div key={k}><p className="mb-1.5 text-sm text-soft">{label}</p><Segmented label={label} value={c?.[k] ?? null} options={[1, 2, 3, 4, 5].map((n) => [n, String(n)] as const)} onChange={(v) => save({ [k]: v })} /><p className="mt-1 flex justify-between px-1 text-xs text-mute"><span>{low}</span><span>{high}</span></p></div>))}
        <TextArea label="Notes" value={c?.notes ?? null} onSave={(notes) => save({ notes })} /></div>
    </Sheet>
  )
}
