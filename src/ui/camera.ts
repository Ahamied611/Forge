import { useEffect, useRef, useState } from 'react'
import { NATIVE } from '../services/device.ts'

const PROBLEM: Record<string, string> = {
  NotAllowedError: `Camera access is off. Allow it ${NATIVE ? 'for FORGE in the iPhone Settings app' : 'for this site in your browser settings'}, or use one of the choices below.`,
  NotFoundError: 'No camera was found. Use one of the choices below.',
}

/** Shows the back camera in `video` for as long as the component is on screen. */
export function useCamera(width: number, height: number) {
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack>(undefined)
  const [state, setState] = useState<'starting' | 'live' | 'off'>('starting')
  const [problem, setProblem] = useState('')
  const [torch, setTorch] = useState<boolean | null>(null)
  useEffect(() => {
    let stopped = false, stream: MediaStream | undefined
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError')
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: width }, height: { ideal: height } } })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        track.current = stream.getVideoTracks()[0]
        if ('torch' in (track.current.getCapabilities?.() ?? {})) setTorch(false)
        video.current!.srcObject = stream
        await video.current!.play()
        if (!stopped) setState('live')
      } catch (e) { if (!stopped) { setState('off'); setProblem(PROBLEM[(e as Error).name] ?? 'The camera could not start. Use one of the choices below.') } }
    })()
    return () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [width, height])
  const toggleTorch = async () => { await track.current?.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch) }
  return { video, state, problem, torch, toggleTorch }
}
