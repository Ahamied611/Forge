import { Pause, Play, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { remaining } from '../domain/timer.ts'
import { chime, notifyRestOver } from '../services/device.ts'
import { useForge } from './context.tsx'
import { Bar, cx, IconButton } from './kit.tsx'

export function RestBar({ tight = false }: { tight?: boolean }) {
  const { timer, prefs, pauseRest, resumeRest, adjustRest, skipRest } = useForge()
  const [, tick] = useState(0)
  const rang = useRef(false)
  useEffect(() => { if (!timer) return; rang.current = false; const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t) }, [timer])
  const left = timer ? remaining(timer, Date.now()) : 0
  useEffect(() => {
    if (!timer || left > 0 || rang.current) return
    rang.current = true
    if (prefs.rest_sound) chime()
    if (prefs.rest_notifications) notifyRestOver()
    skipRest()
  }, [timer, left, prefs, skipRest])
  if (!timer || left === 0) return null
  const by = cx('num min-h-11 rounded-control px-3 text-soft hover:bg-raised', tight && 'lg:hidden')
  return (
    <div className="rise border-t border-line bg-panel px-3 pt-2 pb-1">
      <Bar value={left} max={timer.total} />
      <div className="flex items-center gap-1">
        <span role="timer" aria-label="Rest remaining" className="num flex-1 pl-1 text-2xl">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
        <button type="button" aria-label="15 seconds less" className={by} onClick={() => adjustRest(-15)}>-15</button>
        <button type="button" aria-label="15 seconds more" className={by} onClick={() => adjustRest(15)}>+15</button>
        {timer.left === null ? <IconButton label="Pause rest" onClick={pauseRest}><Pause size={20} strokeWidth={1.5} /></IconButton> : <IconButton label="Resume rest" onClick={resumeRest}><Play size={20} strokeWidth={1.5} /></IconButton>}
        <IconButton label="Skip rest" onClick={skipRest}><X size={20} strokeWidth={1.5} /></IconButton>
      </div>
    </div>
  )
}
