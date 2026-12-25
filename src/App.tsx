import { liveQuery } from 'dexie'
import { ChartLine, Dumbbell, House, MessageSquareText, Settings as Gear, Utensils } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BrowserRouter, Link, MemoryRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { openDb } from './data/db.ts'
import * as repo from './data/repo.ts'
import { Coach } from './pages/Coach.tsx'
import { Exercise } from './pages/Exercise.tsx'
import { Home } from './pages/Home.tsx'
import { Library } from './pages/Library.tsx'
import { Nutrition } from './pages/Nutrition.tsx'
import { Onboarding } from './pages/Onboarding.tsx'
import { Progress } from './pages/Progress.tsx'
import { Recovery } from './pages/Recovery.tsx'
import { Routine } from './pages/Routine.tsx'
import { Settings } from './pages/Settings.tsx'
import { Routines, Train } from './pages/Train.tsx'
import { Workout } from './pages/Workout.tsx'
import { WorkoutDetail } from './pages/WorkoutDetail.tsx'
import { supabaseCoach } from './services/coach.ts'
import { NATIVE } from './services/device.ts'
import { cloud, dbName, PREVIEW, savedUid, syncNow } from './services/session.ts'
import { AccountContext, type Account } from './ui/account.ts'
import { ForgeProvider, useForge, useLive } from './ui/context.tsx'
import { Button, cx } from './ui/kit.tsx'
import { RestBar } from './ui/RestBar.tsx'

const TABS = [['/', 'Home', House], ['/nutrition', 'Nutrition', Utensils], ['/train', 'Train', Dumbbell], ['/progress', 'Progress', ChartLine], ['/coach', 'Coach', MessageSquareText]] as const
const Preview = PREVIEW ? lazy(() => import('./preview/Preview.tsx')) : null
const Updater = PREVIEW || NATIVE ? null : lazy(() => import('./ui/Updater.tsx'))

export function App() {
  if (Preview) return <Suspense><Preview /></Suspense>
  return <Session />
}

function Session() {
  const [uid, setUid] = useState(savedUid)
  const db = useMemo(() => openDb(dbName(uid)), [uid])
  useEffect(() => { void navigator.storage?.persist?.().catch(() => false) }, []) // asks the browser not to clear the records under storage pressure
  const [syncError, setSyncError] = useState(false)
  const run = useCallback(async () => {
    if (!uid || !navigator.onLine) return
    try { await syncNow(db); setSyncError(false) } catch (e) { if (db.isOpen()) { console.warn('Sync failed, will retry', e); setSyncError(true) } }
  }, [db, uid])
  useEffect(() => {
    if (!uid) return
    let wait: ReturnType<typeof setTimeout>
    const soon = () => { clearTimeout(wait); wait = setTimeout(run, 800) }
    const seen = () => { if (!document.hidden) void run() }
    const watch = liveQuery(() => db.outbox.count()).subscribe({ next: (n) => { if (n) soon() }, error: () => {} })
    void run()
    const every = setInterval(run, 60_000)
    window.addEventListener('online', run); document.addEventListener('visibilitychange', seen)
    return () => { watch.unsubscribe(); clearTimeout(wait); clearInterval(every); window.removeEventListener('online', run); document.removeEventListener('visibilitychange', seen) }
  }, [db, uid, run])
  const account = useMemo<Account>(() => ({ uid, setUid, syncError, retry: run }), [uid, syncError, run])
  const coach = useMemo(() => (cloud && uid ? supabaseCoach(cloud) : null), [uid])
  return (
    <AccountContext value={account}>
      <ForgeProvider key={db.name} db={db} coach={coach}><BrowserRouter><Shell /></BrowserRouter>{Updater && <Suspense><Updater /></Suspense>}</ForgeProvider>
    </AccountContext>
  )
}

export const PreviewApp = () => <MemoryRouter><Shell /></MemoryRouter>

/** A fault on one screen must not lock the others: records are already saved on the device. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="mx-auto grid max-w-lg justify-items-start gap-3 px-4 py-10"><h1 className="text-xl font-medium">This screen could not be shown</h1><p className="text-soft">Your records are saved on this device.</p><Button onClick={() => location.reload()}>Reload</Button></main>
  }
}

/** Reads the workout itself: the shell's copy can be a moment behind when one has just started. */
function ActiveWorkout() {
  const active = useLive(async (d) => (await repo.activeWorkout(d)) ?? null)
  const had = useRef(false)
  if (active) had.current = true
  if (active) return <Workout workout={active} />
  return active === undefined || had.current ? null : <Navigate to="/train" replace /> // had one: finishing or discarding navigates by itself
}

function Shell() {
  const { pathname } = useLocation()
  const person = useLive(async (d) => (await repo.profile(d)) ?? null)
  const active = useLive(async (d) => (await repo.activeWorkout(d)) ?? null)
  const { timer } = useForge()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  if (person === undefined || active === undefined) return null
  if (!person?.onboarded_at) return <Onboarding />
  const logging = pathname === '/workout'
  const item = 'flex min-h-12 items-center justify-center gap-0.5 rounded-control text-xs max-lg:flex-1 max-lg:flex-col lg:min-h-10 lg:justify-start lg:gap-3 lg:px-3 lg:text-[15px]'
  return (
    <div className={cx('pt-safe', !logging && 'pb-[calc(env(safe-area-inset-bottom)+64px)] lg:pb-0 lg:pl-56', !logging && active && 'max-lg:pb-[calc(env(safe-area-inset-bottom)+168px)]')}>
      <Guard key={pathname}><Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nutrition" element={<Nutrition />} />
        <Route path="/train" element={<Train />} />
        <Route path="/train/routines" element={<Routines />} />
        <Route path="/workout" element={<ActiveWorkout />} />
        <Route path="/workouts/:id" element={<WorkoutDetail />} />
        <Route path="/routines/:id" element={<Routine />} />
        <Route path="/exercises" element={<Library />} />
        <Route path="/exercises/:id" element={<Exercise key={pathname} />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/recovery" element={<Recovery />} />
        <Route path="/coach" element={<Coach />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Guard>
      {!logging && (
        <div className="fixed inset-x-0 bottom-0 z-20 lg:top-(--bar,0px) lg:right-auto lg:flex lg:w-56 lg:flex-col-reverse">
          {active && (
            <div className="mx-3 mb-2 overflow-hidden rounded-control border border-line bg-raised">
              {timer && <RestBar tight />}
              <Link to="/workout" className="flex min-h-12 items-center gap-3 px-4"><span className="size-2 rounded-full bg-accent" /><span className="min-w-0 flex-1 truncate">Workout in progress<span className="text-mute lg:hidden">, {active.name}</span></span><span className="text-sm text-soft">Resume</span></Link>
            </div>
          )}
          <nav className="flex border-t border-line bg-panel px-2 pt-1 pb-[calc(env(safe-area-inset-bottom)+4px)] lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-1 lg:border-t-0 lg:border-r lg:px-3 lg:pt-5 lg:pb-3">
            <span className="mb-4 px-3 text-lg font-semibold tracking-tight max-lg:hidden">Forge</span>
            {TABS.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx(item, isActive ? 'text-ink lg:bg-raised' : 'text-mute hover:text-ink')}>{({ isActive }) => <><Icon size={20} strokeWidth={1.5} className={isActive ? 'pop text-accent-ink' : ''} />{label}</>}</NavLink>)}
            <NavLink to="/settings" className={({ isActive }) => cx(item, 'mt-auto max-lg:hidden', isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink')}><Gear size={20} strokeWidth={1.5} />Settings</NavLink>
          </nav>
        </div>
      )}
    </div>
  )
}
