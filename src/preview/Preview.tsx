import Dexie from 'dexie'
import { useEffect, useState } from 'react'
import { SYSTEM, turns } from '../../supabase/functions/coach/prompt.ts'
import { PreviewApp } from '../App.tsx'
import { openDb, type ForgeDB } from '../data/db.ts'
import { localDate } from '../domain/dates.ts'
import type { CoachTransport } from '../services/coach.ts'
import { ForgeProvider } from '../ui/context.tsx'
import { cx } from '../ui/kit.tsx'
import { fillSample } from './sample.ts'
import './schemes.css'

const NAMES = { sample: 'forge-sample', own: 'forge-local' }
type Mode = keyof typeof NAMES

/** Asks Claude through the page host. Returns nothing in a browser without that, and the app answers from its own calculations. */
const coach: CoachTransport = async ({ question, facts, history }) => {
  const sample = await (window as any).claude?.use('sample')
  if (!sample) throw new Error('AI is not available in this view')
  const [first, ...rest] = turns(question, facts, history)
  return (await sample([{ ...first, content: `${SYSTEM}\n\n${first.content}` }, ...rest], { modelTier: 'default' })).text
}

const SCHEMES = [['aqua', 'Aqua', '#62d5e2'], ['ember', 'Ember', '#ff8b42'], ['cobalt', 'Cobalt', '#6aa6ff'], ['mono', 'Mono', '#f5f5f5'], ['lime', 'Lime', '#c6f135']] as const
const SCHEME_KEY = 'forge:scheme'
const KEY = 'forge:preview'
async function open(mode: Mode): Promise<ForgeDB> {
  if (mode === 'own') return openDb(NAMES.own)
  let db = openDb(NAMES.sample)
  // The sample is rebuilt each day, so "today" always has records.
  if ((await db.meta.get('sample'))?.value !== localDate()) {
    db.close(); await Dexie.delete(NAMES.sample); db = openDb(NAMES.sample)
    await fillSample(db); await db.meta.put({ key: 'sample', value: localDate() })
  }
  return db
}

export default function Preview() {
  const [mode, setMode] = useState<Mode>(() => { try { return localStorage.getItem(KEY) === 'own' ? 'own' : 'sample' } catch { return 'sample' } })
  const [db, setDb] = useState<ForgeDB | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    try { localStorage.setItem(KEY, mode) } catch { /* only remembers the choice */ }
    // Waits a moment, so React's double mount in development does not build the sample twice.
    const t = setTimeout(() => open(mode).then((d) => { if (current) setDb(d) }).catch((e) => { console.error(e); setFailed(true) }))
    return () => { current = false; clearTimeout(t) }
  }, [mode])
  const [scheme, setScheme] = useState<string>(() => { try { return localStorage.getItem(SCHEME_KEY) ?? 'aqua' } catch { return 'aqua' } })
  useEffect(() => { document.documentElement.dataset.scheme = scheme; try { localStorage.setItem(SCHEME_KEY, scheme) } catch { /* only remembers the choice */ } }, [scheme])
  const swap = () => { setDb(null); setMode(mode === 'sample' ? 'own' : 'sample') }
  return (
    <div style={{ ['--bar' as string]: '84px' }}>
      <div className="sticky top-0 z-30 h-21 border-b border-line bg-raised text-sm"><div className="flex h-10 items-center justify-between gap-3 px-4 lg:pl-60">
        <span className="truncate"><span className="text-amber">{mode === 'sample' ? 'Sample data, not yours' : 'Your own entries'}</span><span className="text-mute max-sm:hidden">{mode === 'sample' ? '. Every number here is invented for this design preview.' : '. Saved only in this browser.'}</span></span>
        <button type="button" className="min-h-10 shrink-0 text-soft underline underline-offset-4" onClick={swap}>{mode === 'sample' ? 'Start with my own' : 'Show the sample'}</button></div>
        <div role="group" aria-label="Color scheme" className="flex h-10 gap-1 px-2 lg:pl-58">{SCHEMES.map(([id, name, color]) => (
          <button key={id} type="button" aria-pressed={scheme === id} onClick={() => setScheme(id)} className={cx('flex min-w-0 items-center justify-center gap-1.5 rounded-control px-2 max-lg:flex-1 lg:px-3', scheme === id ? 'bg-bg text-ink' : 'text-soft')}><span className="size-3 shrink-0 rounded-full" style={{ background: color }} />{name}</button>))}</div>
      </div>
      {failed ? <p className="p-4 text-soft">This browser does not allow the preview to store data. Try another browser or leave private mode.</p>
        : db ? <ForgeProvider key={db.name} db={db} coach={coach}><PreviewApp /></ForgeProvider> : <p className="p-4 text-mute">Preparing the preview</p>}
    </div>
  )
}
