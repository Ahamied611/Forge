import type { SupabaseClient } from '@supabase/supabase-js'

export interface CoachTurn { role: 'user' | 'assistant'; content: string }
export interface CoachRequest { question: string; facts: string[]; history: CoachTurn[] }
export type CoachTransport = (r: CoachRequest) => Promise<string>

/** The server function holds the API key; the app never sees it. */
export const supabaseCoach = (client: SupabaseClient): CoachTransport => async (body) => {
  const { data, error } = await client.functions.invoke('coach', { body })
  if (error) throw error
  return data.answer
}

/** Puts recorded facts into words with AI when it is available, and otherwise returns the facts themselves. */
export async function askCoach(question: string, facts: string[], history: CoachTurn[], transport: CoachTransport | null): Promise<{ text: string; by: 'ai' | 'calculations' }> {
  if (transport) {
    try {
      let recent = history.slice(-8)
      while (recent[0]?.role === 'assistant') recent = recent.slice(1)
      const text = await transport({ question, facts, history: recent })
      if (typeof text === 'string' && text.trim()) return { text: text.trim(), by: 'ai' }
    } catch (e) { console.warn('Coach AI unavailable, using calculations', e) }
  }
  return { text: facts.join('\n'), by: 'calculations' }
}
