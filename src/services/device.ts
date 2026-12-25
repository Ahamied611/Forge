import { PREVIEW } from './session.ts'

/** Offers a file to the user. Inside a claude.ai preview, downloads go through the page host. */
export async function saveFile(filename: string, text: string, type: string) {
  if (PREVIEW && (window as any).claude?.use) {
    const downloads = await (window as any).claude.use('downloads')
    if (!downloads) throw new Error('Downloads are not available in this preview')
    await downloads.save({ filename, data: text })
    return
  }
  const url = URL.createObjectURL(new Blob([type === 'text/csv' ? `\ufeff${text}` : text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

let audio: AudioContext | undefined
/** Browsers only allow sound after a tap, so this runs when a set is ticked. */
export function readySound() { try { audio ??= new AudioContext(); void audio.resume() } catch { /* no sound available */ } }
export function chime() {
  if (!audio) return
  for (const [i, hz] of [660, 880].entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.18
    o.frequency.value = hz
    g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4)
  }
}
export function notifyRestOver() {
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden)
    void navigator.serviceWorker?.ready.then((r) => r.showNotification('Rest is over', { body: 'Time for your next set.', tag: 'rest', icon: '/icon-192.png' }))
}
