import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { parseNumber } from '../domain/units.ts'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const VARIANTS = {
  primary: 'bg-accent text-on-accent font-medium active:brightness-90',
  secondary: 'bg-raised text-ink hover:brightness-110 active:brightness-90',
  quiet: 'text-soft hover:bg-raised hover:text-ink',
  danger: 'bg-raised text-red hover:brightness-110',
}
export function Button({ variant = 'secondary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return <button type="button" {...p} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 text-center transition-[background-color,filter,color,transform] active:scale-[.97]', VARIANTS[variant], className)} />
}
export function IconButton({ label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} {...p} className={cx('grid size-11 shrink-0 place-items-center rounded-control text-soft transition-[background-color,color,transform] hover:bg-raised hover:text-ink active:scale-90', className)} />
}

export const Card = ({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('enter rounded-card bg-card p-4', className)}>
    {title && <div className="-mt-1 mb-3 flex h-8 items-center justify-between gap-3"><h2 className="font-medium">{title}</h2>{action}</div>}
    {children}
  </section>
)

export function Field({ label, hint, error, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId()
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-soft">{label}</label>
      <input id={id} autoComplete="off" {...p} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-d` : undefined}
        className="h-12 w-full min-w-0 rounded-control [&[type=date]]:appearance-none border border-line bg-panel px-3 text-ink aria-invalid:border-red" />
      {(error || hint) && <p id={`${id}-d`} className={cx('mt-1.5 text-sm', error ? 'text-red' : 'text-mute')}>{error || hint}</p>}
    </div>
  )
}
export function TextArea({ label, value, onSave }: { label: string; value: string | null; onSave: (v: string | null) => void }) {
  const id = useId()
  const [text, setText] = useState(value ?? '')
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-soft">{label}</label>
      <textarea id={id} rows={2} value={text} onChange={(e) => { setText(e.target.value); onSave(e.target.value.trim() || null) }} className="w-full rounded-control border border-line bg-panel px-3 py-2.5" />
    </div>
  )
}
export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-soft">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-12 w-full rounded-control border border-line bg-panel px-3">{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </div>
  )
}

/** Text state for a numeric field. `value` is undefined while the text is not a usable number. */
export function useNumber(initial: number | null = null, max?: number) {
  const [text, setText] = useState(initial === null ? '' : String(initial))
  const value = text.trim() === '' ? null : parseNumber(text, max) ?? undefined
  return { text, setText, value, props: { value: text, inputMode: 'decimal' as const, onChange: (e: { target: { value: string } }) => setText(e.target.value) } }
}

export function Segmented<T extends string | number>({ label, value, options, onChange, className }: { label: string; value: T | null; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex rounded-control bg-panel p-1', className)}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
        if (!by) return
        e.preventDefault()
        const i = (options.findIndex(([v]) => v === value) + by + options.length) % options.length
        onChange(options[i][0]); (e.currentTarget.children[i] as HTMLElement).focus()
      }}>
      {options.map(([v, text], i) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value || (!options.some(([o]) => o === value) && i === 0) ? 0 : -1} onClick={() => onChange(v)}
          className={cx('min-h-10 flex-1 rounded-[6px] px-2 text-sm transition-colors', v === value ? 'bg-raised text-ink' : 'text-mute hover:text-ink')}>{text}</button>
      ))}
    </div>
  )
}

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal?.() }, [])
  useEffect(() => {
    // iOS lays the keyboard over the page instead of shrinking it, so the sheet is kept inside the part that is still visible.
    const view = window.visualViewport, scrolled = window.scrollY
    if (!view) return
    let open = false
    const fit = () => {
      // innerHeight changes with the keyboard while the page behind is locked; the root's height does not.
      const sheet = ref.current, full = document.documentElement.clientHeight, keyboard = view.scale === 1 && full - view.height > 100
      if (!sheet || (!keyboard && !open)) return
      sheet.style.maxHeight = keyboard ? `calc(${view.height - 8}px - env(safe-area-inset-top))` : ''
      sheet.style.marginBottom = keyboard ? `${full - view.height - view.offsetTop}px` : ''
      if (!keyboard) window.scrollTo(0, scrolled) // iOS leaves the page where the keyboard pushed it
      open = keyboard
    }
    view.addEventListener('resize', fit); view.addEventListener('scroll', fit)
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); if (open) window.scrollTo(0, scrolled) }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="rise mx-auto mt-auto mb-0 flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[20px] bg-panel p-0 sm:my-auto sm:rounded-[20px]">
      <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-4"><h2 className="truncate text-lg font-medium">{title}</h2><IconButton label="Close" onClick={onClose}><X size={20} strokeWidth={1.5} /></IconButton></div>
      <div className="min-h-0 flex-auto overflow-y-auto px-4 pb-4">{children}</div>
      {footer && <div className="border-t border-line px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">{footer}</div>}
      {!footer && <div className="pb-safe" />}
    </dialog>
  )
}
export function Confirm({ title, body, action, danger, onConfirm, onClose }: { title: string; body: ReactNode; action: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose} footer={<div className="grid grid-cols-2 gap-3"><Button onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{action}</Button></div>}>
      <div className="text-soft">{body}</div>
    </Sheet>
  )
}

export function Ring({ value, max, children, size = 148, label }: { value: number; max: number | null; children: ReactNode; size?: number; label: string }) {
  const w = 10, r = (size - w) / 2, c = 2 * Math.PI * r, part = max ? Math.min(1, value / max) : 0
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="absolute -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={w} className="stroke-raised" />
        {part > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={w} strokeLinecap="round" strokeDasharray={`${part * c} ${c}`} className={cx('sweep transition-[stroke-dasharray] duration-500', max && value > max * 1.05 ? 'stroke-amber' : 'stroke-accent')} />}
      </svg>
      <div className="text-center">{children}</div>
    </div>
  )
}
export function Bar({ value, max, tone = 'accent', label }: { value: number; max: number; tone?: 'accent' | 'blue' | 'amber' | 'mute'; label?: string }) {
  const color = { accent: 'bg-accent', blue: 'bg-blue', amber: 'bg-amber', mute: 'bg-mute' }[tone]
  return <div role={label ? 'img' : undefined} aria-label={label} className="h-1.5 overflow-hidden rounded-full bg-raised"><div className={cx('grow h-full rounded-full transition-[width] duration-300', color)} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
}
export const Stat = ({ label, value, unit, note }: { label: string; value: ReactNode; unit?: string; note?: ReactNode }) => (
  <div className="min-w-0"><div className="text-sm text-mute">{label}</div><div className="num mt-1 truncate text-xl">{value}{unit && <span className="ml-1 font-sans text-sm tracking-normal text-mute">{unit}</span>}</div>{note && <div className="mt-0.5 text-sm text-mute">{note}</div>}</div>
)
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="flex flex-col items-start gap-3 py-1 text-soft"><p>{children}</p>{action}</div>
export const Tag = ({ children, tone = 'mute' }: { children: ReactNode; tone?: 'mute' | 'accent' | 'amber' | 'red' }) => (
  <span className="inline-flex items-center gap-1.5 text-sm text-soft"><span className={cx('size-1.5 rounded-full', { mute: 'bg-mute', accent: 'bg-accent', amber: 'bg-amber', red: 'bg-red' }[tone])} />{children}</span>
)
export { cx }
