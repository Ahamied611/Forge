import { ArrowUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import * as repo from '../data/repo.ts'
import { factsFor } from '../domain/coach.ts'
import { localDate } from '../domain/dates.ts'
import { askCoach } from '../services/coach.ts'
import { coachData } from '../services/coachData.ts'
import { CheckinSheet } from '../ui/BodySheets.tsx'
import { useForge, useLive } from '../ui/context.tsx'
import { Button, Card, cx, Empty, IconButton, Segmented } from '../ui/kit.tsx'
import { Page } from '../ui/Page.tsx'
import { useRecs } from '../ui/useRecs.ts'
import { RecCard } from '../ui/RecCard.tsx'

export function Coach() {
  const [view, setView] = useState<'plan' | 'chat'>('plan')
  return (
    <Page title="Coach">
      <Segmented label="Show" value={view} onChange={setView} options={[['plan', 'Next session'], ['chat', 'Chat']]} className="mb-3 max-w-lg" />
      {view === 'plan' ? <Plan /> : <Chat />}
    </Page>
  )
}

function Plan() {
  const [checkin, setCheckin] = useState(false)
  const recs = useRecs()
  const today = useLive(async (d) => (await d.checkins.where('local_date').equals(localDate()).toArray()).find((c) => !c.deleted_at) ?? null)
  if (!recs) return null
  return (
    <>
      {recs.length === 0 ? <Card><Empty action={<Link to="/train" className="inline-flex min-h-11 items-center rounded-control bg-raised px-4 text-ink">Open Train</Link>}>Complete a workout and the coach compares it with your rep range. Every suggestion shows the sets it is based on.</Empty></Card> : <>
        {today === null && <div className="mb-3 flex items-center justify-between gap-3 rounded-card bg-card py-2 pr-2 pl-4"><p className="text-soft">How did you sleep and recover?</p><Button className="shrink-0" onClick={() => setCheckin(true)}>Check in</Button></div>}
        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">{recs.map((r) => <RecCard key={r.id} rec={r} />)}</div>
        <p className="mt-4 text-sm text-mute">Suggestions come from fixed progression rules applied to your own sets. Nothing changes in your plan until you accept it. This is training guidance, not medical advice.</p></>}
      {checkin && <CheckinSheet onClose={() => setCheckin(false)} />}
    </>
  )
}

const IDEAS = ['What should I train next?', 'Which lifts improved most this month?', 'Which muscles am I neglecting?', 'How is my protein this week?']
function Chat() {
  const { db, coach, attempt } = useForge()
  const [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const messages = useLive(async (d) => (await d.coach_messages.toArray()).filter((m) => !m.deleted_at).sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1)))
  useEffect(() => { if (messages?.length) end.current?.scrollIntoView({ block: 'end' }) }, [messages?.length, busy])
  if (!messages) return null
  const last = messages.at(-1)
  // A new conversation starts after six quiet hours, so old context is not sent along.
  const conversation = last && Date.now() - Date.parse(last.sent_at) < 6 * 3600_000 ? last.conversation_id : null
  const send = async (question: string) => {
    if (!question.trim() || busy) return
    setBusy(true); setText('')
    const ok = await attempt((async () => {
      const conversation_id = conversation ?? crypto.randomUUID()
      const history = messages.filter((m) => m.conversation_id === conversation).map(({ role, content }) => ({ role, content }))
      await repo.save(db, 'coach_messages', { conversation_id, role: 'user', content: question.trim(), sent_at: repo.stamp() })
      const { facts } = factsFor(question, await coachData(db))
      const a = await askCoach(question.trim(), facts, history, coach)
      await repo.save(db, 'coach_messages', { conversation_id, role: 'assistant', content: a.text, answered_by: a.by, sent_at: repo.stamp() })
    })())
    if (!ok) setText(question)
    setBusy(false)
  }
  return (
    <div className="mx-auto max-w-2xl">
      {messages.length === 0 && <Card><p className="text-soft">Ask about your own training and food. Answers use only what you have recorded{coach ? '. The question and the matching numbers are sent to the AI, never your name or photos' : ''}.</p></Card>}
      <ol className="mt-3 grid gap-5">{messages.slice(-60).map((m) => (
        <li key={m.id} className={cx(m.role === 'user' ? 'max-w-[85%] justify-self-end rounded-card bg-raised px-4 py-2.5' : 'grid gap-1.5')}>
          {m.content.split('\n').filter((l) => l.trim()).map((l, i) => <p key={i}>{l}</p>)}
          {m.role === 'assistant' && <span className="text-xs text-mute">{m.answered_by === 'ai' ? 'AI, from your records' : 'From your records, without AI'}</span>}
        </li>))}{busy && <li role="status" className="text-mute">Checking your records</li>}</ol>
      <div ref={end} className="h-36 scroll-mb-0" />
      <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+57px)] z-10 border-t border-line bg-bg py-3 lg:bottom-0 lg:left-56">
        <div className="mx-auto max-w-2xl px-4">
          {messages.length === 0 && <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4">{IDEAS.map((q) => <button key={q} type="button" onClick={() => send(q)} className="min-h-10 shrink-0 rounded-control bg-raised px-3 text-sm text-soft">{q}</button>)}</div>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
            <input aria-label="Ask your coach" placeholder="Should I increase my bench press?" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="h-12 min-w-0 flex-1 rounded-control border border-line bg-card px-3" />
            <IconButton type="submit" label="Send" disabled={!text.trim() || busy} className="!size-12 !bg-accent !text-on-accent"><ArrowUp size={20} strokeWidth={2} /></IconButton>
          </form>
        </div>
      </div>
    </div>
  )
}
