import { useState } from 'react'
import { now } from '../data/write.ts'
import * as repo from '../data/repo.ts'
import { localDate } from '../domain/dates.ts'
import { useForge } from '../ui/context.tsx'
import { Button } from '../ui/kit.tsx'
import { GoalsForm, PersonForm } from '../ui/ProfileForms.tsx'

const STEPS = ['About you', 'Daily targets'] as const

export function Onboarding() {
  const { db, attempt } = useForge()
  const [step, setStep] = useState(0)
  const finish = () => attempt(repo.saveProfile(db, { onboarded_at: now() }))
  return (
    <main className="pt-safe pb-safe mx-auto grid min-h-dvh max-w-lg content-start gap-6 px-4 py-6">
      <header className="flex items-center justify-between"><span className="text-lg font-semibold tracking-tight">Forge</span><Button variant="quiet" onClick={finish}>Skip setup</Button></header>
      <div>
        <p className="num text-sm text-mute">{step + 1} of {STEPS.length}</p>
        <h1 className="mt-1 text-2xl font-medium tracking-tight">{STEPS[step]}</h1>
        <p className="mt-2 text-soft">{step === 0 ? 'Used to estimate your calorie and protein targets and to read body-weight lifts correctly. Every field is optional and can be changed later.' : 'A starting estimate you can overwrite. Your own numbers always win.'}</p>
      </div>
      {step === 0 ? <PersonForm submit="Continue" onSaved={() => setStep(1)} /> : <GoalsForm date={localDate()} submit="Start using FORGE" onSaved={finish} />}
    </main>
  )
}
