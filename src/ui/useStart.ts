import { useNavigate } from 'react-router'
import * as repo from '../data/repo.ts'
import { useForge } from './context.tsx'

/** Starts a workout and opens it. With one already running, that one opens instead. */
export function useStart() {
  const { db, attempt, toast } = useForge()
  const go = useNavigate()
  return (o: Parameters<typeof repo.startWorkout>[1]) => attempt((async () => {
    if (await repo.activeWorkout(db)) toast('This workout is still in progress')
    await repo.startWorkout(db, o)
    go('/workout')
  })())
}
