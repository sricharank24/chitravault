import { ChevronRight, ShieldAlert, X } from 'lucide-react'
import type { AuditGap } from '../../utils/readinessEngine'
import { useBackLayer } from '../../utils/backNavigation'

export interface GapGroup {
  ownerId: string
  name: string
  /** "Me", "Spouse", "vehicle", … */
  subtitle: string
  gaps: AuditGap[]
}

interface Props {
  groups: GapGroup[]
  onFix: (ownerId: string, gap: AuditGap) => void
  onClose: () => void
}

/** Every critical continuity gap in the household, grouped by member / asset, each with a one-tap Fix / Add. */
export function CriticalGapsSheet({ groups, onFix, onClose }: Props) {
  useBackLayer(true, onClose)
  const total = groups.reduce((n, g) => n + g.gaps.length, 0)
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:px-4" role="dialog" aria-modal="true" aria-label="Critical gaps" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-white/10 border-t-[#E2B866]/40 bg-gradient-to-b from-[#141822] to-[#0D1017] sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#E2B866]" aria-hidden="true" />
              {total} critical gap{total === 1 ? '' : 's'}
            </h2>
            <p className="text-xs text-slate-400">Missing items that matter most in an emergency.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-lg p-2.5 text-slate-400 hover:text-white touch-manipulation">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 pb-safe">
          {groups.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No critical gaps. Nicely done.</p>}
          {groups.map((group) => (
            <section key={group.ownerId} aria-label={group.name}>
              <h3 className="mb-1.5 flex items-baseline gap-2">
                <span className="break-words text-sm font-semibold text-[#F2D28B]">{group.name}</span>
                <span className="micro-label text-slate-500">{group.subtitle}</span>
                <span className="ml-auto micro-label text-slate-500">{group.gaps.length}</span>
              </h3>
              <ul className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/[0.08] bg-black/20">
                {group.gaps.map((gap) => (
                  <li key={gap.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="min-w-0 break-words text-sm text-slate-200">{gap.message}</span>
                    <button
                      type="button"
                      onClick={() => onFix(group.ownerId, gap)}
                      className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-[#E2B866]/50 bg-[#E2B866]/10 px-3 text-xs font-bold text-[#F2D28B] active:bg-[#E2B866]/20 touch-manipulation"
                    >
                      Fix / Add <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
