import { useEffect, useState } from 'react'
import * as repo from '../data/repo.ts'
import { currentRecs, refreshAll } from '../services/coachData.ts'
import { useForge, useLive } from './context.tsx'

/** Current recommendations, worked out again whenever the sets or check-ins behind them change. */
export function useRecs(exerciseId?: string) {
  const { db, attempt } = useForge()
  const [ready, setReady] = useState(false)
  const inputs = useLive(async (d) => [await repo.exposures(d, exerciseId), await d.checkins.toArray(), await d.exercises.toArray(), await repo.preferences(d), await repo.profile(d)], [exerciseId])
  useEffect(() => { if (inputs) void attempt(refreshAll(db, exerciseId)).then(() => setReady(true)) }, [inputs, db, exerciseId, attempt])
  const recs = useLive((d) => currentRecs(d, exerciseId), [exerciseId])
  return ready || recs?.length ? recs : undefined
}
