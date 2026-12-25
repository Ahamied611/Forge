import { daysBetween } from './dates.ts'
import { estimateOneRepMax } from './strength.ts'
import type { Equipment, Exposure, LoadConvention, SetLike, WeightUnit } from './types.ts'
import { formatWeight, lbToKg, round } from './units.ts'

/** Stored with each recommendation. Raise it when the rules change. */
export const ENGINE_VERSION = 1

export interface ExercisePlan {
  repMin: number
  repMax: number
  targetSets: number
  incrementKg: number
  movement: string
  experience?: 'beginner' | 'intermediate' | 'advanced' | null
}
export interface Recovery { sleep: number | null; soreness: number | null; fatigue: number | null; recovery: number | null }
export type Action = 'increase' | 'add_reps' | 'maintain' | 'reconsider'
export type Confidence = 'high' | 'moderate' | 'low' | 'insufficient'
export interface Recommendation {
  action: Action
  confidence: Confidence
  loadConvention: LoadConvention
  currentWeightKg: number | null
  targetWeightKg: number | null
  targetReps: number[]
  explanation: string
  /** What limits the confidence, and anything else worth knowing. */
  notes: string[]
  previous: { date: string; sets: { weight_kg: number | null; reps: number | null; rpe: number | null; rir: number | null }[] }
}
export interface Plateau { status: 'none' | 'possible' | 'insufficient'; sessions: number; reasons: string[] }

const LARGE_JUMP = 0.05
const LONG_BREAK_DAYS = 21
const PLATEAU_MIN_SESSIONS = 4
const PLATEAU_MIN_DAYS = 21

export function defaultIncrement(equipment: Equipment, movement: string, unit: WeightUnit): number {
  const big = equipment === 'barbell' && ['squat', 'hinge'].includes(movement)
  const small = movement === 'isolation' && equipment !== 'machine' && equipment !== 'barbell'
  if (unit === 'kg') return big ? 5 : small ? 1 : 2.5
  return lbToKg(big ? 10 : small ? 2.5 : 5)
}

/** Straight sets only: warm-ups, drops and back-offs are not judged against the target. */
const straight = (e: Exposure) => e.sets.filter((s) => s.completed_at && (s.set_type === 'working' || s.set_type === 'failure') && s.reps !== null)
const mode = <T>(xs: T[], prefer: (a: T, b: T) => T): T => {
  const n = new Map<T, number>()
  xs.forEach((x) => n.set(x, (n.get(x) ?? 0) + 1))
  return [...n].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && prefer(a[0], b[0]) === b[0]) ? b : a))[0]
}

interface Session { e: Exposure; weight: number; reps: number[]; sets: SetLike[] }
/** Sessions whose main sets use the convention of the latest one, oldest first. */
function comparable(history: Exposure[]): { convention: LoadConvention; sessions: Session[] } | null {
  const usable = history.filter((e) => straight(e).length).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1))
  if (!usable.length) return null
  const convention = mode(straight(usable.at(-1)!).map((s) => s.load_convention), (a) => a)
  const sessions = usable.flatMap((e) => {
    const same = straight(e).filter((s) => s.load_convention === convention)
    if (!same.length) return []
    const weight = mode(same.map((s) => s.weight_kg ?? 0), Math.max)
    const sets = same.filter((s) => (s.weight_kg ?? 0) === weight)
    return [{ e, weight, sets, reps: sets.map((s) => s.reps!) }]
  })
  return { convention, sessions }
}

const effortLogged = (s: Session) => s.sets.some((x) => x.rpe != null || x.rir != null)
const allOut = (s: Session) => s.sets.some((x) => (x.rir != null && x.rir < 1) || (x.rpe != null && x.rpe > 9))
const hard = (s: Session) => s.sets.some((x) => (x.rir != null && x.rir <= 1) || (x.rpe != null && x.rpe >= 9))
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const harder = (convention: LoadConvention, a: number, b: number) => (convention === 'bodyweight_assisted' ? a < b : a > b)

function improvedOn(convention: LoadConvention, now: Session, earlier: Session[]) {
  if (earlier.every((p) => harder(convention, now.weight, p.weight))) return true
  const atLeastAsHard = earlier.filter((p) => !harder(convention, now.weight, p.weight))
  return total(now.reps) > Math.max(...atLeastAsHard.map((p) => total(p.reps))) || Math.max(...now.reps) > Math.max(...atLeastAsHard.map((p) => Math.max(...p.reps)))
}

export function detectPlateau(history: Exposure[], recovery?: Recovery | null): Plateau {
  const c = comparable(history)
  const sessions = c?.sessions.slice(-8) ?? []
  const result = (status: Plateau['status'], reasons: string[] = []): Plateau => ({ status, sessions: sessions.length, reasons })
  if (!c || sessions.length < PLATEAU_MIN_SESSIONS) return result('insufficient')
  const recent = sessions.slice(-3), earlier = sessions.slice(0, -3)
  if (recent.some((s) => improvedOn(c.convention, s, earlier))) return result('none')
  const span = daysBetween(sessions[0].e.date, sessions.at(-1)!.e.date)
  if (span < PLATEAU_MIN_DAYS) return result('insufficient')

  const reasons: string[] = []
  const gap = span / (sessions.length - 1)
  if (recent.every(hard)) reasons.push('Recent sets were close to all-out, so built-up fatigue may be hiding progress.')
  if (gap > 9) reasons.push(`Sessions are about ${Math.round(gap)} days apart, which might be too far apart to build on.`)
  const rests = (xs: Session[]) => xs.flatMap((s) => (s.e.restSeconds ? [s.e.restSeconds] : []))
  const [r1, r2] = [rests(earlier), rests(recent)]
  if (r1.length && r2.length && total(r2) / r2.length < 0.75 * (total(r1) / r1.length)) reasons.push('Rest periods got shorter, which could be costing reps.')
  if (recovery && isPoor(recovery)) reasons.push('Your latest check-in shows poor recovery, which may be holding you back.')
  if (!recent.some(effortLogged)) reasons.push('Without RPE or RIR it is hard to tell whether the sets could have been pushed further.')
  reasons.push('The rep range or exercise variation may have stopped being a new challenge.')
  return result('possible', reasons)
}

const isPoor = (r: Recovery) => (r.fatigue ?? 0) >= 5 || r.sleep === 1 || ((r.fatigue ?? 0) >= 4 && ((r.sleep ?? 5) <= 2 || (r.soreness ?? 0) >= 4))

export function recommend({ plan, history, today, recovery = null, unit = 'lb' }: {
  plan: ExercisePlan; history: Exposure[]; today: string; recovery?: Recovery | null; unit?: WeightUnit
}): Recommendation | null {
  const c = comparable(history)
  if (!c) return null
  const { convention, sessions } = c
  const last = sessions.at(-1)!, prev = sessions.at(-2)
  const { repMin, repMax, targetSets, incrementKg } = plan
  const assisted = convention === 'bodyweight_assisted'
  const unloaded = convention === 'bodyweight'
  const w = (kg: number) => (unloaded ? 'body weight' : formatWeight(kg, unit) + (assisted ? ' of assistance' : ''))
  const at = w(last.weight)

  const idle = daysBetween(last.e.date, today)
  const levels: Confidence[] = ['low', 'moderate', 'high']
  let level = sessions.length >= 5 ? 2 : sessions.length >= 3 ? 1 : 0
  const notes: string[] = []
  if (!effortLogged(last)) { level--; notes.push('No RPE or RIR was logged, so effort is unknown.') }
  if (idle >= LONG_BREAK_DAYS) { level--; notes.push(`It has been ${idle} days since this exercise.`) }
  if (last.e.discomfort) { level--; notes.push('Joint discomfort was reported last time.') }
  if (sessions.length === 1) notes.push('Only one comparable session is recorded, which is too little to judge a trend.')

  const pad = (reps: number[]) => Array.from({ length: targetSets }, (_, i) => reps[i] ?? repMin)
  const make = (action: Action, targetWeightKg: number, targetReps: number[], explanation: string, loadConvention = convention): Recommendation => ({
    action, loadConvention, targetReps, explanation, notes,
    confidence: sessions.length === 1 ? 'insufficient' : levels[Math.max(0, level)],
    currentWeightKg: unloaded ? null : last.weight,
    targetWeightKg: loadConvention === 'bodyweight' ? null : targetWeightKg,
    previous: { date: last.e.date, sets: last.sets.map((s) => ({ weight_kg: s.weight_kg, reps: s.reps, rpe: s.rpe ?? null, rir: s.rir ?? null })) },
  })
  /** About 10% easier, on a weight that can actually be loaded. */
  const lighter = () => {
    const steps = last.weight / incrementKg
    const n = assisted ? Math.ceil(steps * 1.1 - 1e-3) : Math.floor(steps * 0.9 + 1e-3)
    return Math.max(0, round(n * incrementKg, 4))
  }
  const same = () => pad(last.reps.map((r) => Math.min(r, repMax)))
  const rebuild = Array<number>(targetSets).fill(Math.min(repMax, repMin + 2))

  if ((last.e.discomfort ?? 0) >= 2)
    return make('reconsider', lighter(), Array<number>(targetSets).fill(repMin), `You reported joint discomfort last time, so do not add load. Consider a lighter weight or another exercise that feels comfortable, and stop if it hurts. If it continues, see a qualified professional.`)
  if (last.e.discomfort === 1)
    return make('maintain', last.weight, same(), `You reported mild joint discomfort last time. Stay at ${at} and only progress once it feels comfortable.`)
  if (idle >= LONG_BREAK_DAYS)
    return make('maintain', last.weight, Array<number>(targetSets).fill(repMin), `After ${idle} days away, start at ${at} or lighter and see how it feels before progressing.`)

  const lastMax = Math.max(...last.sets.map((s) => estimateOneRepMax(s, last.e.bodyweightKg) ?? 0))
  const prevMax = prev ? Math.max(...prev.sets.map((s) => estimateOneRepMax(s, prev.e.bodyweightKg) ?? 0)) : 0
  if (prev && prev.weight === last.weight && lastMax > 0 && lastMax < prevMax * 0.95)
    return make('maintain', last.weight, pad(prev.reps.map((r) => Math.min(r, repMax))), `Last session was below the one before. One lower session is normal, so repeat ${at} and aim for your earlier reps.`)

  const atTop = (s: Session) => s.weight === last.weight && s.reps.length >= targetSets && s.reps.every((r) => r >= repMax)
  const top = Array<number>(targetSets).fill(repMax)
  if (atTop(last)) {
    const jump = unloaded || last.weight === 0 ? 0 : incrementKg / last.weight
    const why = sessions.length === 1 ? 'one session is not enough to build on yet'
      : !effortLogged(last) ? 'effort was not logged'
      : allOut(last) ? 'the last session was all-out'
      : jump > LARGE_JUMP ? `the next step up is ${Math.round(jump * 100)}% more, which is a large jump for this lift`
      : plan.experience === 'advanced' ? 'at an advanced level a single top session can be a good day' : null
    if (why && !(prev && atTop(prev)))
      return make('maintain', last.weight, top, `Every set reached ${repMax} reps, but ${why}. Repeat ${at} for ${targetSets} x ${repMax} once more before adding weight.`)
    if (recovery && isPoor(recovery))
      return make('maintain', last.weight, top, `You have earned more weight, but your check-in shows poor recovery. Hold ${at} today and increase next time.`)
    const next = assisted ? Math.max(0, round(last.weight - incrementKg, 4)) : round(last.weight + incrementKg, 4)
    const target = unloaded ? `add ${formatWeight(incrementKg, unit)}` : assisted ? `drop to ${w(next)}` : `move up to ${w(next)}`
    return make('increase', next, Array<number>(targetSets).fill(repMin), `Every working set reached ${repMax} reps at ${at}. Next time, ${target} and let reps fall back toward ${repMin}.`, unloaded ? 'bodyweight_added' : convention)
  }

  const plateau = detectPlateau(history, recovery)
  if (plateau.status === 'possible') {
    notes.push(...plateau.reasons)
    return hard(last) && !unloaded
      ? make('reconsider', lighter(), rebuild, `This may be a plateau: ${plateau.sessions} comparable sessions without a clear improvement, at high effort. Consider about 10% less for a session or two, then build back up.`)
      : make('maintain', last.weight, pad(last.reps.map((r) => Math.min(repMax, r + 1))), `This may be a plateau: ${plateau.sessions} comparable sessions without a clear improvement. Stay at ${at} and push for one more rep per set.`)
  }

  const below = (s: Session) => s.weight === last.weight && s.reps.some((r) => r < repMin)
  if (below(last)) {
    if (prev && below(prev) && last.weight > 0)
      return make('reconsider', lighter(), rebuild, `Reps have been under ${repMin} for two sessions at ${at}. A slightly lighter weight would put you back in your ${repMin} to ${repMax} range.`)
    return make('maintain', last.weight, pad(last.reps.map((r) => Math.max(repMin, Math.min(repMax, r)))), `Some sets were under ${repMin} reps. Stay at ${at} and bring every set into the ${repMin} to ${repMax} range.`)
  }

  if (recovery && isPoor(recovery))
    return make('maintain', last.weight, same(), `Your check-in shows poor recovery. Match last time at ${at} rather than pushing for more.`)

  const short = last.reps.flatMap((r, i) => (r < repMax ? [i + 1] : []))
  const missing = targetSets - last.reps.length
  const reason = short.length ? `${short.length === 1 ? `Set ${short[0]} has` : `Sets ${short.join(', ')} have`} not reached the top target of ${repMax} reps yet.`
    : `Only ${last.reps.length} of ${targetSets} target sets were done${missing > 0 ? '' : ' at this weight'}.`
  return make('add_reps', last.weight, pad(last.reps.map((r) => Math.min(repMax, r + 1))), `${reason} Stay at ${at} and add reps.`)
}

export type Outcome = 'met' | 'partly_met' | 'not_met' | 'not_comparable'
export function evaluateOutcome(rec: Pick<Recommendation, 'targetWeightKg' | 'targetReps' | 'loadConvention'>, e: Exposure): Outcome {
  const sets = straight(e).filter((s) => s.load_convention === rec.loadConvention)
  if (!sets.length) return 'not_comparable'
  const goal = rec.targetWeightKg ?? 0
  const heavy = sets.filter((s) => Math.abs((s.weight_kg ?? 0) - goal) < 0.01 || harder(rec.loadConvention, s.weight_kg ?? 0, goal))
  const hit = rec.targetReps.filter((r, i) => (heavy[i]?.reps ?? -1) >= r).length
  if (hit === rec.targetReps.length) return 'met'
  return hit > 0 || total(heavy.map((s) => s.reps!)) >= 0.9 * total(rec.targetReps) ? 'partly_met' : 'not_met'
}
