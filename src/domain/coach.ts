import { comparePeriods, rollingAverage, type DatedValue } from './body.ts'
import { addDays, formatDate, weekStart } from './dates.ts'
import { detectPlateau, type Recommendation } from './progression.ts'
import { estimateOneRepMax, findRecordEvents, isWorkingSet, muscleTotals } from './strength.ts'
import { MUSCLES, type Exposure, type LoadConvention, type Muscle, type WeightUnit } from './types.ts'
import { formatNumber, formatWeight, kgToLb } from './units.ts'

export interface CoachData {
  today: string
  unit: WeightUnit
  history: Exposure[]
  exercises: { id: string; name: string; aliases: string[] }[]
  weights: DatedValue[]
  nutrition: { date: string; kcal: number; protein_g: number }[]
  recommendation: (exerciseId: string) => Pick<Recommendation, 'action' | 'confidence' | 'explanation' | 'targetWeightKg' | 'targetReps' | 'notes'> | null
}

export const MUSCLE_NAMES: Record<Muscle, string> = { chest: 'chest', back: 'back', shoulders: 'shoulders', biceps: 'biceps', triceps: 'triceps', forearms: 'forearms', quads: 'quads', hamstrings: 'hamstrings', glutes: 'glutes', calves: 'calves', abs: 'abs', full_body: 'full body' }
const MUSCLE_WORDS: [RegExp, Muscle[]][] = [
  [/\b(chest|pecs?)\b/, ['chest']], [/\b(back|lats?)\b/, ['back']], [/\b(shoulders?|delts?)\b/, ['shoulders']], [/\bbiceps?\b/, ['biceps']], [/\btriceps?\b/, ['triceps']],
  [/\barms?\b/, ['biceps', 'triceps']], [/\bforearms?\b/, ['forearms']], [/\bquads?\b/, ['quads']], [/\bhamstrings?\b/, ['hamstrings']], [/\bglutes?\b/, ['glutes']], [/\bcal(f|ves)\b/, ['calves']],
  [/\blegs?\b/, ['quads', 'hamstrings', 'glutes', 'calves']], [/\b(abs|core)\b/, ['abs']],
]
const LOAD_NOTE: Partial<Record<LoadConvention, string>> = { dumbbell_per_hand: ' per hand', bodyweight_added: ' added', bodyweight_assisted: ' of assistance' }

function matchExercise(q: string, d: CoachData) {
  const trained = new Set(d.history.map((e) => e.exerciseId))
  const found = d.exercises.flatMap((e) => [e.name, ...e.aliases].map((t) => ({ e, term: t.toLowerCase() })))
    .filter(({ term }) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`).test(q))
  return found.sort((a, b) => b.term.length - a.term.length || Number(trained.has(b.e.id)) - Number(trained.has(a.e.id)))[0]?.e
}

/** Sets with the same weight and convention are written once: "145 lb x 10, 9, 9". */
export function describeSets(sets: Pick<Exposure['sets'][number], 'weight_kg' | 'reps' | 'load_convention'>[], unit: WeightUnit): string {
  const groups: { label: string; reps: (number | null)[] }[] = []
  for (const s of sets) {
    const label = s.load_convention === 'bodyweight' || s.weight_kg === null ? 'body weight' : formatWeight(s.weight_kg, unit) + (LOAD_NOTE[s.load_convention] ?? '')
    if (groups.at(-1)?.label === label) groups.at(-1)!.reps.push(s.reps)
    else groups.push({ label, reps: [s.reps] })
  }
  return groups.map((g) => `${g.label} x ${g.reps.join(', ')}`).join('; ')
}

const bestMax = (e: Exposure) => Math.max(0, ...e.sets.filter(isWorkingSet).map((s) => estimateOneRepMax(s, e.bodyweightKg) ?? 0))
const est = (kg: number, unit: WeightUnit) => `${formatNumber(unit === 'lb' ? kgToLb(kg) : kg, 1)} ${unit}`
const signed = (n: number, digits = 1) => `${n > 0 ? '+' : ''}${formatNumber(n, digits)}`

/** Best estimated max at the start and end of a window, using only one load convention. */
export function maxChange(history: Exposure[], from: string): { first: number; last: number; percent: number } | null {
  const inWindow = history.filter((e) => e.date >= from)
  const before = history.filter((e) => e.date < from && bestMax(e)).at(-1)
  const points = [...(before ? [before] : []), ...inWindow].filter((e) => bestMax(e))
  const convention = points.at(-1)?.sets.find(isWorkingSet)?.load_convention
  const same = points.filter((e) => e.sets.find(isWorkingSet)?.load_convention === convention)
  if (same.length < 2) return null
  const first = bestMax(same[0]), last = Math.max(...same.slice(1).map(bestMax))
  return { first, last, percent: (last / first - 1) * 100 }
}

/** Picks the recorded facts a question needs. Both the offline answer and the AI answer are built from these and nothing else. */
export function factsFor(question: string, d: CoachData): { facts: string[] } {
  const q = question.toLowerCase()
  const { unit, today } = d
  const month = addDays(today, -30)

  if (/\b(calories?|protein|eat|eating|nutrition|diet|macros?)\b/.test(q)) {
    const week = d.nutrition.filter((n) => n.date > addDays(today, -7))
    if (!week.length) return { facts: ['No food has been logged in the last 7 days.'] }
    const avg = (k: 'kcal' | 'protein_g') => formatNumber(week.reduce((a, n) => a + n[k], 0) / week.length, 0)
    return { facts: [`Food was logged on ${week.length} of the last 7 days.`, `On those days the average was ${avg('kcal')} kcal and ${avg('protein_g')} g of protein.`] }
  }
  if (/\b(body ?weight|weigh|losing weight|gaining weight)\b/.test(q)) {
    const last = rollingAverage(d.weights).at(-1)
    if (!last) return { facts: ['No body weight has been logged yet.'] }
    const m = comparePeriods(d.weights, today, 30)
    return { facts: [`Latest body weight: ${formatWeight(last.value, unit)} on ${formatDate(last.date)}.`, ...(last.average ? [`Seven-day average: ${est(last.average, unit)}.`] : []),
      m.change === null ? 'There is not enough data for a monthly comparison.' : `Average of the last 30 days compared with the 30 before: ${signed(unit === 'lb' ? kgToLb(m.change) : m.change)} ${unit}. Body weight alone does not show whether that is muscle, fat or water.`] }
  }

  const exercise = matchExercise(q, d)
  if (exercise) {
    const h = d.history.filter((e) => e.exerciseId === exercise.id && e.sets.some(isWorkingSet))
    if (!h.length) return { facts: [`There are no completed sets recorded for ${exercise.name}, so there is nothing to judge yet.`] }
    const last = h.at(-1)!
    const facts = [`${exercise.name}: ${h.length} session${h.length > 1 ? 's' : ''} recorded. Latest, ${formatDate(last.date)}: ${describeSets(last.sets.filter(isWorkingSet), unit)}.`]
    const change = maxChange(h, addDays(today, -90))
    if (change) facts.push(`Estimated one-rep max over the last 90 days: ${est(change.first, unit)} to ${est(change.last, unit)} (${signed(change.percent)}%). This is an estimate from reps, not a tested lift.`)
    if (/stall|plateau|stuck|not (progress|improv)/.test(q)) {
      const p = detectPlateau(h)
      facts.push(p.status === 'possible' ? `There may be a plateau: ${p.sessions} comparable sessions without a clear improvement.`
        : p.status === 'none' ? `The records do not show a plateau: recent sessions still improved on earlier ones.` : `There are too few comparable sessions (${p.sessions}) over too short a time to call this a plateau.`, ...p.reasons)
    }
    const r = d.recommendation(exercise.id)
    if (r) facts.push(`Next time: ${r.targetWeightKg === null ? 'body weight' : formatWeight(r.targetWeightKg, unit)} for ${r.targetReps.join(', ')} reps. ${r.explanation} (${r.confidence === 'insufficient' ? 'Not enough data for confidence' : `${r.confidence[0].toUpperCase()}${r.confidence.slice(1)} confidence`}.)`, ...r.notes)
    return { facts }
  }

  if (!d.history.length) return { facts: ['There are no completed workouts yet. Log one and I can start comparing sessions.'] }
  const names = new Map(d.history.map((e) => [e.exerciseId, e.exerciseName]))
  const recent = d.history.filter((e) => e.date > addDays(today, -28))

  const muscles = MUSCLE_WORDS.flatMap(([re, m]) => (re.test(q) ? m : []))
  if (muscles.length) {
    const week = muscleTotals(d.history.filter((e) => e.date >= weekStart(today) && e.date <= today)), four = muscleTotals(recent)
    return { facts: [`Supporting muscles count as half a set. Volume is weight x reps for exercises that mainly train the muscle.`, ...muscles.map((m) =>
      `This week, ${MUSCLE_NAMES[m]}: ${formatNumber(week[m].sets)} working sets, ${est(week[m].volume, unit)} of volume. Over the last 28 days the weekly average was ${formatNumber(four[m].sets / 4)} sets and ${est(four[m].volume / 4, unit)}.`)] }
  }
  if (/neglect|weak|missing|undertrain|balance/.test(q)) {
    const t = muscleTotals(recent)
    const tracked = MUSCLES.filter((m) => m !== 'full_body').sort((a, b) => t[a].sets - t[b].sets)
    const none = tracked.filter((m) => !t[m].sets)
    return { facts: [none.length ? `In the last 28 days there were no working sets for: ${none.map((m) => MUSCLE_NAMES[m]).join(', ')}.` : 'Every muscle group was trained in the last 28 days.',
      `Weekly working sets, lowest first: ${tracked.filter((m) => t[m].sets).slice(0, 6).map((m) => `${MUSCLE_NAMES[m]} ${formatNumber(t[m].sets / 4)}`).join(', ')}.`] }
  }
  const changes = [...names].flatMap(([id, name]) => { const c = maxChange(d.history.filter((e) => e.exerciseId === id), month); return c ? [{ name, ...c }] : [] }).sort((a, b) => b.percent - a.percent)
  if (/improv|best|strong|progress|one.?rep|1rm/.test(q)) {
    if (!changes.length) return { facts: ['No lift has two comparable sessions in the last 30 days yet, so improvement cannot be measured.'] }
    return { facts: ['Change in estimated one-rep max over the last 30 days:', ...changes.slice(0, 5).map((c) => `${c.name}: ${est(c.first, unit)} to ${est(c.last, unit)} (${signed(c.percent)}%).`)] }
  }

  const ready = [...names].flatMap(([id, name]) => { const r = d.recommendation(id); return r ? [{ name, r }] : [] })
  const up = ready.filter((x) => x.r.action === 'increase'), reps = ready.filter((x) => x.r.action === 'add_reps'), care = ready.filter((x) => x.r.action === 'reconsider')
  const records = findRecordEvents(d.history).filter((r) => r.date > month)
  return { facts: [
    `${new Set(recent.map((e) => e.workoutId)).size} workouts completed in the last 28 days.`,
    ...(up.length ? [`Ready for more weight: ${up.map((x) => x.name).join(', ')}.`] : []),
    ...(reps.length ? [`Add reps before adding weight: ${reps.slice(0, 5).map((x) => x.name).join(', ')}.`] : []),
    ...(care.length ? [`Consider a lighter load: ${care.map((x) => x.name).join(', ')}.`] : []),
    ...(records.length ? [`Personal records in the last 30 days: ${records.length}.`] : []),
  ] }
}
