import { Capacitor, CapacitorHttp, SystemBars, type SystemBarsStyle } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'
import { PREVIEW } from './session.ts'

/** True inside the iOS app, false on the web. */
export const NATIVE = Capacitor.isNativePlatform()

/** For services that only answer known web addresses. iOS asks for the app, so the page's own address does not matter. */
export const webFetch: typeof fetch = async (url, init) => {
  if (!NATIVE) return fetch(url, init)
  const r = await CapacitorHttp.get({ url: String(url), responseType: 'json', connectTimeout: 8000, readTimeout: 8000 })
  return new Response(JSON.stringify(r.data), { status: r.status })
}

/** Offers a file to the user. Inside a claude.ai preview, downloads go through the page host. */
export async function saveFile(filename: string, text: string, type: string) {
  if (PREVIEW && (window as any).claude?.use) {
    const downloads = await (window as any).claude.use('downloads')
    if (!downloads) throw new Error('Downloads are not available in this preview')
    await downloads.save({ filename, data: text })
    return
  }
  const data = type === 'text/csv' ? `\ufeff${text}` : text
  if (NATIVE) {
    const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache, encoding: Encoding.UTF8 })
    // iOS reports closing the share sheet as an error. That is a choice, not a fault.
    await Share.share({ files: [uri] }).catch((e: Error) => { if (!/cancel/i.test(e.message)) throw e })
    return
  }
  const url = URL.createObjectURL(new Blob([data], { type }))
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
  if (!NATIVE && 'Notification' in window && Notification.permission === 'granted' && document.hidden)
    void navigator.serviceWorker?.ready.then((r) => r.showNotification('Rest is over', { body: 'Time for your next set.', tag: 'rest', icon: '/icon-192.png' }))
}

export async function allowAlerts() {
  if (NATIVE) return (await LocalNotifications.requestPermissions()).display === 'granted'
  return 'Notification' in window && (await Notification.requestPermission()) === 'granted'
}

const REST = { id: 1 }
let queue = Promise.resolve()
/** Asks iOS to alert at `at` (epoch ms), also while the app is asleep. Null withdraws it. The web has no such alarm. */
export function restAlert(at: number | null): Promise<void> {
  if (!NATIVE) return queue
  return (queue = queue.then(async () => {
    await LocalNotifications.cancel({ notifications: [REST] })
    if (at !== null && at > Date.now()) await LocalNotifications.schedule({ notifications: [{ ...REST, title: 'Rest is over', body: 'Time for your next set.', sound: 'default', schedule: { at: new Date(at) }, foreground: false }] })
  }).catch((e) => console.warn('The rest alert could not be set', e)))
}

/** Keeps the clock and battery readable: the app theme can differ from the phone's. */
export const statusBar = (theme: 'dark' | 'light') => { if (NATIVE) void SystemBars.setStyle({ style: (theme === 'dark' ? 'DARK' : 'LIGHT') as SystemBarsStyle }) }
