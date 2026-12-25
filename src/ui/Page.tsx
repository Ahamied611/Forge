import { ChevronLeft, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { IconButton } from './kit.tsx'

export function Page({ title, back, action, children }: { title: string; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const go = useNavigate(), at = useLocation(), first = at.key === 'default'
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-6">
      <header className="flex min-h-14 items-center gap-1 py-2">
        {back && <IconButton label="Back" className="-ml-3" onClick={() => (first ? go('/') : go(-1))}><ChevronLeft size={24} strokeWidth={1.5} /></IconButton>}
        <h1 className="min-w-0 flex-1 truncate text-2xl max-[374px]:text-xl font-medium tracking-tight">{title}</h1>
        {action}
        {at.pathname !== '/settings' && <Link to="/settings" aria-label="Settings" className="-mr-2 grid size-11 place-items-center rounded-control text-soft hover:bg-raised hover:text-ink lg:hidden"><Settings size={20} strokeWidth={1.5} /></Link>}
      </header>
      {children}
    </main>
  )
}
