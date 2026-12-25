// Turns facts the app already calculated into a conversational answer.
// Secrets: ANTHROPIC_API_KEY (supabase secrets set ANTHROPIC_API_KEY=...). Optional: COACH_MODEL.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SYSTEM, turns } from './prompt.ts'


const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors })
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return reply({ error: 'Sign in first' }, 401)

  const body = await req.json().catch(() => null)
  const history = body?.history ?? []
  if (!text(body?.question, 1000) || !Array.isArray(body.facts) || body.facts.length > 40 || !body.facts.every((f: unknown) => text(f, 1000))
    || !Array.isArray(history) || history.length > 8 || !history.every((m: any) => ['user', 'assistant'].includes(m?.role) && text(m.content, 4000))) return reply({ error: 'Invalid request' }, 400)

  if (!Deno.env.get('ANTHROPIC_API_KEY')) return reply({ error: 'The AI service is not configured' }, 503)
  try {
    const message = await new Anthropic().beta.messages.create({
      model: Deno.env.get('COACH_MODEL') ?? 'claude-opus-5-6',
      max_tokens: 4000,
      output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: turns(body.question, body.facts, history),
    })
    if (message.stop_reason === 'refusal') return reply({ error: 'No answer' }, 502)
    const answer = message.content.flatMap((b: any) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
    return answer ? reply({ answer }) : reply({ error: 'No answer' }, 502)
  } catch (e) {
    console.error('coach', e instanceof Anthropic.APIError ? e.status : e)
    return reply({ error: 'The AI service is unavailable' }, 503)
  }
})
