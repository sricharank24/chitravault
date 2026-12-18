import React, { useState } from 'react'
import { ArrowRight, HardDrive, Users, Zap } from 'lucide-react'
import { markWelcomeV2Seen } from '../../utils/welcomeTour'

const CARDS = [
  {
    icon: <HardDrive className="h-7 w-7 text-[color:var(--accent-gold)]" />,
    title: '100% local, encrypted storage',
    body: 'Your IDs, policies and their photos and PDFs live on this device. Anything shared is encrypted first, and only with people you pair.',
  },
  {
    icon: <Zap className="h-7 w-7 text-amber-300" />,
    title: 'Copy, renew, dial: fast',
    body: 'Tap Copy on any ID number. The Schedule tab warns you before renewals. The Emergency tab dials insurers and helplines even offline.',
  },
  {
    icon: <Users className="h-7 w-7 text-emerald-300" />,
    title: 'Private vs. shared',
    body: 'Mark a record Private to keep it on this device only. Pair a spouse as Co-Owner to co-manage, or a Trusted viewer for read-only emergency access.',
  },
]

export const WelcomeModal: React.FC = () => {
  const [step, setStep] = useState(0)
  const last = step === CARDS.length - 1
  const card = CARDS[step]
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 px-4" role="dialog" aria-modal="true" aria-label="Welcome tour">
      <div className="flex w-full max-w-sm flex-col gap-5 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
        <div className="flex justify-end">
          <button type="button" onClick={markWelcomeV2Seen} className="min-h-9 px-2 font-mono text-[11px] text-zinc-500 touch-manipulation">
            Skip
          </button>
        </div>
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900">{card.icon}</span>
          <h2 className="text-lg font-bold text-zinc-100">{card.title}</h2>
          <p className="text-sm leading-relaxed text-zinc-400">{card.body}</p>
        </div>
        <div className="flex justify-center gap-1.5">
          {CARDS.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full ${i === step ? 'w-5 bg-[color:var(--accent-gold)]' : 'w-1.5 bg-zinc-700'}`} />
          ))}
        </div>
        <button
          type="button"
          onClick={() => (last ? markWelcomeV2Seen() : setStep(step + 1))}
          className="flex h-12 items-center justify-center gap-2 btn-gold rounded-lg text-sm font-bold touch-manipulation"
        >
          {last ? 'Get started' : 'Next'} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
