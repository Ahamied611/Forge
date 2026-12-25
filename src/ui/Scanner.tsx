import { prepareZXingModule, BarcodeDetector } from 'barcode-detector/ponyfill'
import { Flashlight, ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { isValidBarcode } from '../domain/nutrition.ts'
import { Button, Field, IconButton } from './kit.tsx'

let detector: BarcodeDetector | undefined
/** The decoder ships with the app, so scanning does not depend on another website. */
function getDetector() {
  if (!detector) {
    const inline = wasmUrl.startsWith('data:') ? Uint8Array.from(atob(wasmUrl.slice(wasmUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer : null
    prepareZXingModule({ overrides: inline ? { wasmBinary: inline } : { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })
    detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
  }
  return detector
}
const read = async (source: ImageBitmapSource) => (await getDetector().detect(source)).map((b) => b.rawValue).find(isValidBarcode)

const PROBLEM: Record<string, string> = {
  NotAllowedError: 'Camera access is off. Allow it for this site in your browser settings, or use a photo or the number instead.',
  NotFoundError: 'No camera was found. Use a photo or the number instead.',
}

export function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack>(undefined)
  const [state, setState] = useState<'starting' | 'live' | string>('starting')
  const [torch, setTorch] = useState<boolean | null>(null)
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState<string>()
  const done = useRef(onCode)
  done.current = onCode

  useEffect(() => {
    let stopped = false, stream: MediaStream | undefined, last = ''
    const loop = async () => {
      if (stopped) return
      const v = video.current
      if (v && v.readyState >= 2) {
        try {
          const code = await read(v)
          if (stopped) return
          if (code && code === last) { navigator.vibrate?.(40); stopped = true; done.current(code); return } // two equal reads in a row rule out a misread
          last = code ?? ''
        } catch (e) { console.warn('Frame could not be read', e) }
      }
      setTimeout(loop, 120)
    }
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError')
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        track.current = stream.getVideoTracks()[0]
        if ('torch' in (track.current.getCapabilities?.() ?? {})) setTorch(false)
        video.current!.srcObject = stream
        await video.current!.play()
        setState('live')
        void loop()
      } catch (e) { if (!stopped) setState(PROBLEM[(e as Error).name] ?? 'The camera could not start. Use a photo or the number instead.') }
    })()
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [])

  const fromPhoto = async (file?: File) => {
    if (!file) return
    setNote('Reading the photo')
    try { const code = await read(await createImageBitmap(file)); if (code) onCode(code); else setNote('No barcode was found in that photo. Fill the frame with the barcode and try again.') } catch { setNote('That photo could not be read.') }
  }
  const usable = state === 'starting' || state === 'live'
  return (
    <div className="grid gap-4">
      {usable ? (
        <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-black">
          <video ref={video} playsInline muted className="size-full object-cover" />
          <div aria-hidden className="absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-control border-2 border-white/80" />
          {torch !== null && <IconButton label={torch ? 'Turn light off' : 'Turn light on'} className="absolute right-2 bottom-2 bg-black/60 !text-white" onClick={async () => { await track.current?.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch) }}><Flashlight size={20} strokeWidth={1.5} /></IconButton>}
        </div>
      ) : <p className="rounded-control bg-raised p-3 text-soft">{state}</p>}
      <p className="text-sm text-mute" role="status">{note ?? (state === 'live' ? 'Hold the barcode inside the frame.' : state === 'starting' ? 'Starting the camera.' : '')}</p>
      <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-control bg-raised px-4 focus-within:outline-2 focus-within:outline-accent-ink"><ImagePlus size={18} strokeWidth={1.5} />Use a photo of the barcode
        <input type="file" data-dense accept="image/*" capture="environment" className="sr-only" onChange={(e) => fromPhoto(e.target.files?.[0])} /></label>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (isValidBarcode(typed.trim())) onCode(typed.trim()); else setNote('That number is not a complete barcode. Check the digits.') }}>
        <Field label="Barcode number" className="flex-1" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <Button type="submit" className="h-12">Look up</Button>
      </form>
    </div>
  )
}
