import { db } from '../../db'
import { useHouseholdMembers } from '../../utils/personaLens'
import { unscopeId } from '../../utils/spaceIds'
import { useVaultSpace } from '../../utils/vaultSpace'

/**
 * Fallback for a Co-Owner device that was paired without a member profile: asks once who is using it and remembers
 * the answer on this device, so the vault opens on their own profile from then on.
 */
export function WhoIsUsingPrompt() {
  const space = useVaultSpace()
  const members = useHouseholdMembers()
  if (space.kind !== 'external' || space.role !== 'co_owner' || space.linkedMemberId || space.linkedMemberPrompted) return null
  if (!members || members.length === 0) return null
  const { vaultId } = space

  const choose = (memberId?: string, name?: string) =>
    void db.paired_vaults.update(vaultId, { linkedMemberPrompted: true, ...(memberId ? { linkedMemberId: unscopeId(vaultId, memberId), linkedMemberName: name } : {}) })

  return (
    <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/80 px-4" role="dialog" aria-modal="true" aria-label="Who's using this device?">
      <div className="flex max-h-[85vh] w-full max-w-sm flex-col gap-3 overflow-y-auto rounded-xl border border-white/10 bg-zinc-950 p-4">
        <h2 className="text-base font-bold text-white">Who&apos;s using this device?</h2>
        <p className="text-xs text-slate-400">Pick your profile and Kosh will open on it. You can still look at everyone else.</p>
        <div className="flex flex-col gap-2">
          {members.map((m) => (
            <button key={m.id} type="button" onClick={() => choose(m.id, m.name)} className="min-h-12 rounded-lg border border-white/10 bg-[color:var(--bg-surface)] px-3 text-left text-sm font-semibold text-slate-100 touch-manipulation active:border-[color:var(--accent-gold)]">
              {m.name}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => choose()} className="min-h-10 text-xs text-slate-500 touch-manipulation">
          Skip
        </button>
      </div>
    </div>
  )
}
