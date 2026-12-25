import { beforeEach, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ on: true, calls: [] as unknown[][] }))
const log = (name: string, result?: unknown) => async (...a: unknown[]) => { native.calls.push([name, ...a]); return result }
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.on }, CapacitorHttp: { get: log('http', { status: 200, data: { hits: [] } }) } }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { schedule: log('schedule'), cancel: log('cancel'), requestPermissions: log('ask', { display: 'granted' }) } }))
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' }, Filesystem: { writeFile: log('write', { uri: 'file:///cache/a.csv' }) } }))
vi.mock('@capacitor/share', () => ({ Share: { share: log('share') } }))

beforeEach(() => { native.on = true; native.calls = []; vi.resetModules() })
const device = () => import('./device.ts')

it('hands the end of a rest to iOS, which alerts while the app is asleep', async () => {
  const at = Date.now() + 90_000
  await (await device()).restAlert(at)
  expect(native.calls).toEqual([['cancel', { notifications: [{ id: 1 }] }], ['schedule', { notifications: [expect.objectContaining({ id: 1, schedule: { at: new Date(at) }, foreground: false })] }]])
})

it('withdraws the alert when the rest is paused, skipped or over', async () => {
  const { restAlert } = await device()
  await restAlert(null)
  await restAlert(Date.now() - 1)
  expect(native.calls.map((c) => c[0])).toEqual(['cancel', 'cancel'])
})

it('keeps the order when the timer changes quickly, so the last change wins', async () => {
  const { restAlert } = await device()
  const at = Date.now() + 60_000
  await Promise.all([restAlert(at), restAlert(null)])
  expect(native.calls.map((c) => c[0])).toEqual(['cancel', 'schedule', 'cancel'])
})

it('shares an exported file from iOS instead of a browser download', async () => {
  await (await device()).saveFile('a.csv', 'x', 'text/csv')
  expect(native.calls).toEqual([['write', { path: 'a.csv', data: '\ufeffx', directory: 'CACHE', encoding: 'utf8' }], ['share', { files: ['file:///cache/a.csv'] }]])
})

it('does nothing native in a browser', async () => {
  native.on = false
  await (await device()).restAlert(Date.now() + 60_000)
  expect(native.calls).toEqual([])
})

it('searches foods through iOS, because the search service refuses requests from the app page itself', async () => {
  const r = await (await device()).webFetch('https://search.openfoodfacts.org/search?q=oats')
  expect(await r.json()).toEqual({ hits: [] })
  expect(native.calls[0]).toEqual(['http', expect.objectContaining({ url: 'https://search.openfoodfacts.org/search?q=oats' })])
})
