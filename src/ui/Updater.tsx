import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './kit.tsx'

/** A new version waits for a tap, so an update never interrupts a workout. */
export default function Updater() {
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW({ onRegisterError: (e) => console.warn('Offline mode could not start', e) })
  if (!ready) return null
  return (
    <div role="alert" className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+12px)] z-30 mx-auto flex max-w-sm items-center gap-2 rounded-control border border-line bg-raised p-2 pl-4">
      <span className="flex-1">A new version is ready</span><Button variant="quiet" onClick={() => setReady(false)}>Later</Button><Button variant="primary" onClick={() => updateServiceWorker(true)}>Update</Button>
    </div>
  )
}
