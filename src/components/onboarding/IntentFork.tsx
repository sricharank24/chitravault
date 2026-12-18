import { Link2, ShieldPlus } from 'lucide-react'

/** Track F1: shown once, after a brand-new user creates their device PIN. */
export function IntentFork({ onOwn, onLink }: { onOwn: () => void; onLink: () => void }) {
  const card = 'flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/90 p-4 text-left touch-manipulation active:bg-zinc-800'
  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-zinc-950 px-4 py-8">
      <div className="flex w-full max-w-sm flex-col gap-4">
        <div className="text-center">
          <h1 className="text-xl font-bold text-zinc-100">How will you use Kosh?</h1>
          <p className="mt-1 text-sm text-zinc-400">You can do the other one later in Settings.</p>
        </div>
        <button type="button" onClick={onOwn} className={card}>
          <span className="flex items-center gap-2 text-base font-bold text-[color:var(--accent-gold)]"><ShieldPlus className="h-5 w-5" /> Start My Own Family Vault</span>
          <span className="text-sm text-zinc-400">Create a private, offline vault for my own family IDs, insurance, and emergency contacts.</span>
        </button>
        <button type="button" onClick={onLink} className={card}>
          <span className="flex items-center gap-2 text-base font-bold text-emerald-300"><Link2 className="h-5 w-5" /> Link to a Shared Vault (Co-Owner / Trusted)</span>
          <span className="text-sm text-zinc-400">I received a pairing QR or code from a family member to view or co-manage their vault.</span>
        </button>
      </div>
    </div>
  )
}
