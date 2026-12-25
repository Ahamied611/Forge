import { useState, type ReactNode } from 'react'
import { exportCsv, exportJson, importJson } from '../data/backup.ts'
import * as repo from '../data/repo.ts'
import { COLOR_SCHEMES } from '../data/schema.ts'
import { syncState } from '../data/sync.ts'
import { localDate } from '../domain/dates.ts'
import { formatNumber } from '../domain/units.ts'
import { allowAlerts, NATIVE, saveFile } from '../services/device.ts'
import { cloud, deleteAccount, signIn, signOut } from '../services/session.ts'
import { useAccount } from '../ui/account.ts'
import { useForge, useLive } from '../ui/context.tsx'
import { HealthSettings } from '../ui/Health.tsx'
import { Button, Card, Confirm, Field, Segmented, Select, Sheet } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { GoalsForm, PersonForm } from '../ui/ProfileForms.tsx'

const Line = ({ label, children }: { label: string; children: ReactNode }) => <div className="grid grid-cols-[1fr_minmax(150px,1fr)] items-center gap-3 border-t border-line py-2 first:border-0"><span>{label}</span>{children}</div>
const YES_NO = [['yes', 'On'], ['no', 'Off']] as const

export function Settings() {
  const { db, prefs, attempt, toast } = useForge()
  const [open, setOpen] = useState<'profile' | 'goals' | null>(null)
  const [file, setFile] = useState<{ name: string; data: unknown } | null>(null)
  const data = useLive(async (d) => ({ person: await repo.profile(d), goals: await repo.goalsOn(d, localDate()), weekly: await repo.goal(d, 'workouts_per_week') }))
  const set = (p: Partial<repo.Preferences>) => attempt(repo.savePreferences(db, p))
  const onOff = (k: 'include_warmups' | 'rest_sound', label: string) => <Line label={label}><Segmented label={label} value={prefs[k] ? 'yes' : 'no'} options={YES_NO} onChange={(v) => set({ [k]: v === 'yes' })} /></Line>
  const csv = (what: 'workouts' | 'nutrition' | 'body') => attempt(exportCsv(db, what).then((t) => saveFile(`forge-${what}-${localDate()}.csv`, t, 'text/csv')))
  const alerts = async (on: boolean) => {
    if (on && !(await allowAlerts())) return toast(NATIVE ? 'Notifications are off for FORGE. Turn them on in the iPhone Settings app.' : 'Notifications are blocked for this site. On iPhone, add FORGE to the Home Screen first.')
    await set({ rest_notifications: on })
  }
  return (
    <Page title="Settings" back>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <div className="grid gap-3">
          <Account />
          {NATIVE && <HealthSettings />}
          <Card title="You">
            <Line label={data?.person?.display_name ?? 'Profile'}><Button onClick={() => setOpen('profile')}>Edit profile</Button></Line>
            <Line label={data?.goals ? `${formatNumber(data.goals.kcal, 0)} kcal, ${formatNumber(data.goals.protein_g, 0)} g protein` : 'Daily targets'}><Button onClick={() => setOpen('goals')}>{data?.goals ? 'Edit targets' : 'Set targets'}</Button></Line>
            <div className="border-t border-line py-2"><Select label="Workouts a week to aim for" value={String(data?.weekly?.target_value ?? '')} onChange={(v) => attempt(v ? repo.saveGoal(db, 'workouts_per_week', { target_value: Number(v) }) : repo.remove(db, 'goals', data!.weekly!.id))} options={[['', 'No goal'], ...[1, 2, 3, 4, 5, 6, 7].map((n): [string, string] => [String(n), String(n)])]} /></div>
          </Card>
          <Card title="Units and display">
            <Line label="Weight"><Segmented label="Weight unit" value={prefs.weight_unit} options={[['lb', 'lb'], ['kg', 'kg']]} onChange={(weight_unit) => set({ weight_unit })} /></Line>
            <Line label="Length and fluids"><Segmented label="Length unit" value={prefs.length_unit} options={[['in', 'in, fl oz'], ['cm', 'cm, ml']]} onChange={(length_unit) => set({ length_unit })} /></Line>
            <Line label="Theme"><Segmented label="Theme" value={prefs.theme} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={(theme) => set({ theme })} /></Line>
            <div className="border-t border-line pt-3 pb-2"><p className="mb-2">Color scheme</p><Segmented label="Color scheme" value={prefs.color_scheme} onChange={(color_scheme) => set({ color_scheme })}
              options={COLOR_SCHEMES.map((s) => [s, <span key={s} className="grid justify-items-center gap-1.5 py-2"><span data-scheme={s} className="size-5 rounded-full bg-accent" />{s[0].toUpperCase() + s.slice(1)}</span>] as const)} /></div>
            <p className="pt-1 text-sm text-mute">Changing units only changes how numbers are shown. Your records are not altered.</p>
          </Card>
        </div>
        <div className="grid gap-3">
          <Card title="Workouts">
            {onOff('rest_sound', 'Sound when rest ends')}
            <Line label="Notification when rest ends"><Segmented label="Notification when rest ends" value={prefs.rest_notifications ? 'yes' : 'no'} options={YES_NO} onChange={(v) => alerts(v === 'yes')} /></Line>
            {onOff('include_warmups', 'Count warm-ups in volume')}
            {!NATIVE && <p className="pt-1 text-sm text-mute">iPhones pause web apps in the background, so a rest alert can arrive late while the phone is locked.</p>}
          </Card>
          <Card title="Your data">
            <p className="mb-3 text-sm text-soft">A full backup can be restored here. The spreadsheets open in Excel or Numbers. Photos are not inside the backup file.</p>
            <div className="grid grid-cols-2 gap-3">
              <Button onClick={() => attempt(exportJson(db).then((b) => saveFile(`forge-backup-${localDate()}.json`, JSON.stringify(b), 'application/json')))}>Full backup</Button><Button onClick={() => csv('workouts')}>Workouts CSV</Button><Button onClick={() => csv('nutrition')}>Food CSV</Button><Button onClick={() => csv('body')}>Body CSV</Button></div>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-center rounded-control bg-raised px-4 focus-within:outline-2 focus-within:outline-accent-ink">Restore a backup<input type="file" data-dense accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attempt(f.text().then((t) => { try { setFile({ name: f.name, data: JSON.parse(t) }) } catch { throw new Error('This file is not a FORGE backup') } })) }} /></label>
          </Card>
          <p className="px-1 text-sm text-mute">Product data comes from Open Food Facts, an open database under the ODbL license. FORGE is not a medical device.</p>
        </div>
      </div>
      {open === 'profile' && <Sheet title="Profile" onClose={() => setOpen(null)}><PersonForm submit="Save profile" onSaved={() => setOpen(null)} /></Sheet>}
      {open === 'goals' && <Sheet title="Daily targets" onClose={() => setOpen(null)}><GoalsForm date={localDate()} submit="Save targets" onSaved={() => setOpen(null)} /></Sheet>}
      {file && <Confirm title="Restore this backup?" action="Restore" onClose={() => setFile(null)} onConfirm={async () => { await attempt(importJson(db, file.data).then((n) => toast(n ? `${n} records restored` : 'Everything in this backup was already here'))); setFile(null) }} body={<p>Missing records from {file.name} are added and older ones updated. Newer edits on this device are kept.</p>} />}
    </Page>
  )
}

function Account() {
  const account = useAccount()
  const { db, attempt, toast } = useForge()
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [leaving, setLeaving] = useState<'out' | 'delete' | null>(null), [typed, setTyped] = useState('')
  const state = useLive(syncState)
  if (!cloud || !account) return <Card title="Account"><p className="text-soft">{account ? 'This build has no cloud project connected. Everything you record stays on this device.' : 'The design preview has no accounts. What you record stays in this browser.'} Export a backup to keep a copy.</p></Card>
  const enter = async (mode: 'in' | 'up') => {
    setBusy(true)
    await attempt(signIn(mode, email.trim(), password, db).then((r) => { if ('uid' in r) account.setUid(r.uid); else toast('Check your email to confirm the account, then sign in') }))
    setBusy(false)
  }
  if (!account.uid) return (
    <Card title="Account">
      <p className="mb-4 text-sm text-soft">Sign in to back up your records and use them on another device. What is already on this device moves into your account.</p>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void enter('in') }}>
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /><Field label="Password" type="password" autoComplete="current-password" hint="At least 10 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="grid grid-cols-2 gap-3"><Button disabled={busy || !email || password.length < 10} onClick={() => enter('up')}>Create account</Button><Button type="submit" variant="primary" disabled={busy || !email || !password}>Sign in</Button></div>
      </form>
    </Card>
  )
  const uid = account.uid
  return (
    <Card title="Account">
      <p className="text-soft">{!state ? '' : state.pending ? `${state.pending} ${state.pending === 1 ? 'change' : 'changes'} waiting to sync${navigator.onLine ? '' : '. You are offline'}` : state.syncedAt ? 'All changes synced' : 'Syncing for the first time'}</p>
      {account.syncError && <p className="mt-2 text-sm text-amber">The last sync did not finish. Your records are safe on this device and it will try again.</p>}
      {!!state?.refused && <p className="mt-2 text-sm text-red">{state.refused} {state.refused === 1 ? 'change was' : 'changes were'} refused by the server and only exist on this device. Export a backup.</p>}
      <div className="mt-4 grid grid-cols-2 gap-3"><Button onClick={() => account.retry()}>Sync now</Button><Button onClick={() => setLeaving('out')}>Sign out</Button></div>
      <Button variant="danger" className="mt-3 w-full" onClick={() => setLeaving('delete')}>Delete account</Button>
      {leaving === 'out' && <Confirm title="Sign out?" action="Sign out" onClose={() => setLeaving(null)} onConfirm={() => attempt(signOut(db).then(() => account.setUid(null)))} body={<p>{state?.pending || state?.refused ? 'Some changes have not reached your account. They stay on this device until you sign in again.' : 'Your records are removed from this device and stay in your account.'}</p>} />}
      {leaving === 'delete' && <Sheet title="Delete account" onClose={() => setLeaving(null)} footer={<Button variant="danger" className="w-full" disabled={typed !== 'DELETE'} onClick={() => attempt(deleteAccount(db, uid).then(() => account.setUid(null)))}>Delete everything</Button>}>
        <p className="mb-4 text-soft">This permanently removes your account, workouts, food, measurements and photos from the server and this device. It cannot be undone. Export a backup first if you want a copy.</p><Field label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} /></Sheet>}
    </Card>
  )
}
