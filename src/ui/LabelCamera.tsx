import { Flashlight, ImagePlus } from 'lucide-react'
import { useCamera } from './camera.ts'
import { Button, IconButton } from './kit.tsx'

/** Takes one picture of a nutrition label. The picture is handed on and never stored. */
export function LabelCamera({ onPhoto, onSkip }: { onPhoto: (photo: Blob) => void; onSkip: () => void }) {
  const { video, state, problem, torch, toggleTorch } = useCamera(3840, 2160) // small print needs every pixel
  const shoot = () => {
    const v = video.current!, canvas = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight })
    canvas.getContext('2d')!.drawImage(v, 0, 0)
    canvas.toBlob((photo) => { if (photo) onPhoto(photo) }, 'image/jpeg', 0.95)
  }
  return (
    <div className="grid gap-4">
      {state === 'off' ? <p className="rounded-control bg-raised p-3 text-soft">{problem}</p> : (
        <div className="relative h-[min(56dvh,560px)] overflow-hidden rounded-card bg-black">
          <video ref={video} playsInline muted className="size-full object-cover" />
          {torch !== null && <IconButton label={torch ? 'Turn light off' : 'Turn light on'} className="absolute right-2 bottom-5 bg-black/60 !text-white" onClick={toggleTorch}><Flashlight size={20} strokeWidth={1.5} /></IconButton>}
          <button type="button" aria-label="Take the picture" disabled={state !== 'live'} onClick={shoot} className="absolute bottom-4 left-1/2 size-16 -translate-x-1/2 rounded-full border-4 border-black/60 bg-white outline-2 outline-white transition-transform active:scale-90 disabled:opacity-40" />
        </div>
      )}
      <p className="text-sm text-mute" role="status">{state === 'live' ? 'Fill the frame with the nutrition label. The picture is read on your phone and then deleted.' : state === 'starting' ? 'Starting the camera.' : ''}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control bg-raised px-3 text-sm focus-within:outline-2 focus-within:outline-accent-ink"><ImagePlus size={18} strokeWidth={1.5} aria-hidden />Choose a photo
          <input type="file" data-dense accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f) }} /></label>
        <Button onClick={onSkip}>Type it in</Button>
      </div>
    </div>
  )
}
