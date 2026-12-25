import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ForgeDB } from '../data/db.ts'
import { DEFAULT_PREFERENCES, preferences, type Preferences } from '../data/repo.ts'
import { adjust, pause, remaining, resume, start, type RestTimer } from '../domain/timer.ts'
import type { CoachTransport } from '../services/coach.ts'

interface Rest { timer: RestTimer | null; startRest(seconds: number): void; pauseRest(): void; resumeRest(): void; adjustRest(by: number): void; skipRest(): void }
interface Forge extends Rest { db: ForgeDB; prefs: Preferences; coach: CoachTransport | null; toast(message: string): void; attempt(work: Promise<unknown>): Promise<boolean> }
const Context = createContext<Forge | null>(null)
export const useForge = () => use(Context)!

/** Reads from the local database and re-renders when it changes. */
export const useLive = <T,>(query: (db: ForgeDB) => Promise<T>, deps: unknown[] = []): T | undefined => {
  const { db } = useForge()
  return useLiveQuery(() => query(db), [db, ...deps])
}

const REST_KEY = 'forge:rest'
function loadRest(): RestTimer | null {
  try { const t = JSON.parse(localStorage.getItem(REST_KEY) ?? 'null') as RestTimer | null; return t && remaining(t, Date.now()) > 0 ? t : null } catch { return null }
}

export function ForgeProvider({ db, coach = null, children }: { db: ForgeDB; coach?: CoachTransport | null; children: ReactNode }) {
  const prefs = useLiveQuery(() => preferences(db), [db]) ?? DEFAULT_PREFERENCES
  const [message, setMessage] = useState<string | null>(null)
  const [timer, setTimer] = useState(loadRest)
  useEffect(() => { document.documentElement.dataset.theme = prefs.theme }, [prefs.theme])
  useEffect(() => { try { if (timer) localStorage.setItem(REST_KEY, JSON.stringify(timer)); else localStorage.removeItem(REST_KEY) } catch { /* the timer still works without storage */ } }, [timer])
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(null), 4000); return () => clearTimeout(t) }, [message])
  const attempt = useCallback(async (work: Promise<unknown>) => {
    try { await work; return true } catch (e) { console.error(e); setMessage(e instanceof Error ? e.message : 'That did not work'); return false }
  }, [])
  const value = useMemo<Forge>(() => ({
    db, prefs, coach, toast: setMessage, attempt, timer,
    startRest: (s) => setTimer(s > 0 ? start(s, Date.now()) : null), skipRest: () => setTimer(null),
    pauseRest: () => setTimer((t) => t && pause(t, Date.now())), resumeRest: () => setTimer((t) => t && resume(t, Date.now())), adjustRest: (by) => setTimer((t) => t && adjust(t, by, Date.now())),
  }), [db, prefs, coach, timer, attempt])
  return (
    <Context value={value}>
      {children}
      <div role="status" aria-live="polite" popover="manual" ref={(el) => { if (el?.showPopover) { if (message) { el.hidePopover(); el.showPopover() } else el.hidePopover() } }}
        className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+12px)] bottom-auto mx-auto w-fit max-w-sm rounded-control border border-line bg-raised px-4 py-3 text-ink">{message}</div>
    </Context>
  )
}
