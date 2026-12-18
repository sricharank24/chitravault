import { useEffect, useMemo, useState } from 'react'
import { BackupReminder, QuickStartCard, SampleBanner } from '../components/household/HouseholdBanners'
import { useVaultExport } from '../components/settings/useVaultExport'
import { IosInstallBanner } from '../components/common/IosInstallBanner'
import { ChevronRight, Pencil, ShieldAlert } from 'lucide-react'
import { CriticalGapsSheet, type GapGroup } from '../components/household/CriticalGapsSheet'
import type { HouseholdAsset, HouseholdCategory, HouseholdMember, HouseholdRecord } from '../types/household'
import { auditAssetReadiness, auditMemberReadiness, getAgeInYears, type AuditGap, type ReadinessReport } from '../utils/readinessEngine'
import { EntityRail, FamilyAssetsSwitcher, type HouseholdTab } from '../components/household/EntityRail'
import { ShieldAccordion } from '../components/household/ShieldAccordion'
import { RecordDrawer } from '../components/household/RecordDrawer'
import { AddEntityModal } from '../components/household/AddEntityModal'
import { useHouseholdAssets, useHouseholdMembers, useHouseholdRecords, useLensAccess } from '../utils/personaLens'
import { scopeId } from '../utils/spaceIds'
import { consumeFocus, FOCUS_EVENT, hasPendingFocus } from '../utils/householdFocus'
import { recordsForMember } from '../utils/floater'
import { financedLender, ROLE_LABELS, scoreTone, sectionsFor, type OwnerKind } from '../components/household/householdConfig'

type DrawerState = { record?: HouseholdRecord; defaults?: { ownerId: string; category?: HouseholdCategory; subType?: string } } | null
type EntityModalState = { type: 'member'; existing?: HouseholdMember } | { type: 'asset'; existing?: HouseholdAsset } | null

const LIFE_STAGE_LABEL = { minor: 'CHILD', transitioning_adult: 'NEARING 18', adult: 'ADULT' } as const

function ScoreBar({ score }: { score: number }) {
  const tone = scoreTone(score)
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${tone.bar} transition-all`} style={{ width: `${score}%` }} />
    </div>
  )
}

export function HouseholdView() {
  const members = useHouseholdMembers()
  const assets = useHouseholdAssets()
  const records = useHouseholdRecords()
  const { lens, canWrite, canExport, isLocalSpace, space } = useLensAccess()
  const { requestExport, dialog: exportDialog } = useVaultExport()
  // Scores, gaps and "missing document" prompts are for people who can act on them; the Trusted viewer only reads shared records.
  const showReadiness = canWrite
  const [selectedId, setSelectedId] = useState<string | undefined>()
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [entityModal, setEntityModal] = useState<EntityModalState>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [gapsOpen, setGapsOpen] = useState(false)
  const [tab, setTab] = useState<HouseholdTab>('family')
  const showToast = (message: string) => {
    setToast(message)
    setTimeout(() => setToast(null), 2500)
  }

  const loaded = members !== undefined && assets !== undefined && records !== undefined
  const recordList = useMemo(() => records ?? [], [records])
  // The Trusted lens lists only people and assets with at least one visible record: owned by them, or (for a member)
  // a policy that covers them, such as a family floater. Owner and Co-Owner always see everyone.
  const memberList = useMemo(() => {
    const sorted = [...(members ?? [])].sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)))
    return lens === 'trusted' ? sorted.filter((m) => recordsForMember(m.id, recordList).length > 0) : sorted
  }, [members, recordList, lens])
  const assetList = useMemo(() => {
    const all = assets ?? []
    return lens === 'trusted' ? all.filter((a) => recordList.some((r) => r.ownerId === a.id)) : all
  }, [assets, recordList, lens])

  const { reports, recordsByOwner } = useMemo(() => {
    const byOwner = new Map<string, HouseholdRecord[]>()
    for (const record of recordList) byOwner.set(record.ownerId, [...(byOwner.get(record.ownerId) ?? []), record])
    // A member's page also lists floater policies owned by someone else that cover them, and those count
    // toward their readiness (a child on a parent's family floater is covered, not a gap).
    for (const member of memberList) byOwner.set(member.id, recordsForMember(member.id, recordList))
    const map = new Map<string, ReadinessReport>()
    for (const member of memberList) map.set(member.id, auditMemberReadiness(member, byOwner.get(member.id) ?? []))
    for (const asset of assetList) map.set(asset.id, auditAssetReadiness(asset, byOwner.get(asset.id) ?? []))
    return { reports: map, recordsByOwner: byOwner }
  }, [memberList, assetList, recordList])

  // A search result (or any other deep link) asks for a person / asset and optionally one of its records.
  useEffect(() => {
    if (!loaded) return
    const apply = () => {
      if (!hasPendingFocus()) return
      const request = consumeFocus()
      if (!request) return
      setSelectedId(request.ownerId)
      setTab(assetList.some((a) => a.id === request.ownerId) ? 'assets' : 'family')
      const record = request.recordId ? recordList.find((r) => r.id === request.recordId) : undefined
      if (record) setDrawer({ record })
    }
    apply()
    window.addEventListener(FOCUS_EVENT, apply)
    return () => window.removeEventListener(FOCUS_EVENT, apply)
  }, [loaded, assetList, recordList])

  /** Jump to the tab and entity an owner id belongs to (used by gap fixes and search). */
  const focusOwner = (ownerId: string) => {
    setSelectedId(ownerId)
    setTab(assetList.some((a) => a.id === ownerId) ? 'assets' : 'family')
  }

  if (!loaded) return <p className="py-8 text-center text-sm text-gray-500">Loading…</p>

  // FAMILY and ASSETS are separate tabs. The Trusted lens may only have one of them to show.
  const effectiveTab: HouseholdTab = tab === 'family' && memberList.length === 0 && assetList.length > 0 ? 'assets' : tab === 'assets' && assetList.length === 0 && memberList.length > 0 ? 'family' : tab
  // A Co-Owner device opens on the member it was invited as, not on the owner's profile.
  const linkedMember = space.kind === 'external' && space.linkedMemberId ? memberList.find((m) => m.id === scopeId(space.vaultId, space.linkedMemberId as string)) : undefined
  const selectedAsset = effectiveTab === 'assets' ? (assetList.find((a) => a.id === selectedId) ?? assetList[0]) : undefined
  const activeMember = effectiveTab === 'family' ? (memberList.find((m) => m.id === selectedId) ?? linkedMember ?? memberList[0]) : undefined
  const activeId = selectedAsset?.id ?? activeMember?.id
  const report = activeId ? reports.get(activeId) : undefined
  const entityRecords = (activeId && recordsByOwner.get(activeId)) || []
  const kind: OwnerKind = selectedAsset ? selectedAsset.type : 'person'

  const allReports = [...reports.values()]
  const aggregate = allReports.length > 0 ? Math.round(allReports.reduce((sum, r) => sum + r.score, 0) / allReports.length) : 0
  const totalCritical = allReports.reduce((sum, r) => sum + r.criticalGapsCount, 0)
  const aggregateTone = scoreTone(aggregate)

  const sections = sectionsFor(kind, selectedAsset)
  const sectionCategories = new Set(sections.flatMap((s) => s.categories))
  // Records whose category doesn't suit this entity (e.g. a vehicle paper still filed under a person) stay visible here.
  const unfiled = entityRecords.filter((r) => !sectionCategories.has(r.category))
  // Records whose owner no longer exists (a deleted member's, for instance): kept, and listed here until re-assigned.
  const ownerIds = new Set([...memberList.map((m) => m.id), ...assetList.map((a) => a.id)])
  const unassigned = recordList.filter((r) => !ownerIds.has(r.ownerId))

  const urgent = (showReadiness ? (report?.gaps ?? []) : [])
    .filter((g) => g.severity === 'critical' || (g.severity === 'warning' && /renew|expired/i.test(g.message)))
    .sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'))

  const gapsFor = (categories: HouseholdCategory[]) => (showReadiness ? (report?.gaps ?? []) : []).filter((g) => categories.includes(g.category) && g.severity !== 'recommended')

  /** Opens the edit form (blood group) or the record form (existing record, else a new one pre-selected for this gap) for `ownerId`. */
  const resolveGapFor = (ownerId: string, gap: AuditGap) => {
    if (!canWrite) return
    const member = memberList.find((m) => m.id === ownerId)
    if (gap.subType === 'blood_group' && member) return setEntityModal({ type: 'member', existing: member })
    const owned = recordsByOwner.get(ownerId) ?? []
    const nomineeRecordId = gap.id.split(':nominee:')[1]
    const existing =
      owned.find((r) => r.id === nomineeRecordId) ??
      // Renewal / expiry gaps are about a record that is already on file: open it rather than adding a duplicate.
      (/renew|expired|due/i.test(gap.message)
        ? owned.find((r) => r.subType === gap.subType || (gap.subType === 'insurance' && /insur/i.test(`${r.subType} ${r.title}`)))
        : undefined)
    if (existing) setDrawer({ record: existing })
    else setDrawer({ defaults: { ownerId, category: gap.category, subType: gap.subType } })
  }
  const resolveGap = (gap: AuditGap) => activeId && resolveGapFor(activeId, gap)

  // Every critical gap, grouped by the member / asset it belongs to.
  const gapGroups: GapGroup[] = [
    ...memberList.map((m) => ({ ownerId: m.id, name: m.name, subtitle: ROLE_LABELS[m.role], gaps: (reports.get(m.id)?.gaps ?? []).filter((g) => g.severity === 'critical') })),
    ...assetList.map((a) => ({ ownerId: a.id, name: a.name, subtitle: a.type, gaps: (reports.get(a.id)?.gaps ?? []).filter((g) => g.severity === 'critical') })),
  ].filter((g) => g.gaps.length > 0)

  const age = activeMember ? getAgeInYears(activeMember.dob) : null
  const ageLabel = age === null ? 'AGE UNKNOWN' : `${Math.floor(age)}Y`

  const hasSample = isLocalSpace && recordList.some((r) => r.isSample)
  const realCount = recordList.filter((r) => !r.isSample).length
  const primary = memberList.find((m) => m.isPrimary) ?? memberList[0]
  const firstOwner = activeId ?? primary?.id

  return (
    <div className="space-y-4">
      <IosInstallBanner />
      {hasSample && <SampleBanner />}
      {canExport && <BackupReminder realRecordCount={realCount} onBackup={requestExport} />}
      {exportDialog}
      {isLocalSpace && canWrite && recordList.length < 3 && (
        <QuickStartCard
          onBloodGroup={() => primary && setEntityModal({ type: 'member', existing: primary })}
          onAddId={() => firstOwner && setDrawer({ defaults: { ownerId: firstOwner, category: 'identity', subType: 'aadhaar' } })}
          onAddHealth={() => firstOwner && setDrawer({ defaults: { ownerId: firstOwner, category: 'health', subType: 'mediclaim' } })}
        />
      )}
      {showReadiness && (
      <div className="flex items-center justify-between gap-3 card-obsidian p-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">Household Readiness</p>
          <p className={`font-mono text-2xl font-black ${aggregateTone.text}`}>{aggregate}%</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {totalCritical > 0 ? (
            <button
              type="button"
              onClick={() => setGapsOpen(true)}
              aria-label={`${totalCritical} critical gaps: view and fix`}
              className="flex min-h-9 cursor-pointer items-center gap-1 rounded border border-rose-500/40 bg-rose-950/40 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-400 transition-colors hover:border-[color:var(--accent-gold)]/60 hover:text-[color:var(--accent-gold)] active:border-[color:var(--accent-gold)] active:bg-[color:var(--accent-gold)]/10 active:text-[color:var(--accent-gold)] touch-manipulation"
            >
              {`${totalCritical} CRITICAL GAP${totalCritical === 1 ? '' : 'S'}`}
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-400">NO CRITICAL GAPS</span>
          )}
          <span className="font-mono text-[10px] text-zinc-500">
            {memberList.length} member{memberList.length === 1 ? '' : 's'} · {assetList.length} asset{assetList.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
      )}

      <FamilyAssetsSwitcher tab={effectiveTab} familyCount={memberList.length} assetCount={assetList.length} onChange={setTab} />
      <EntityRail
        tab={effectiveTab}
        members={memberList}
        assets={assetList}
        reports={reports}
        selectedId={activeId}
        showScore={showReadiness}
        onSelect={setSelectedId}
        onAdd={canWrite ? () => setEntityModal({ type: effectiveTab === 'family' ? 'member' : 'asset' }) : undefined}
      />

      {activeId && report && (
        <>
          <section className="space-y-3 card-obsidian p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="break-words text-lg font-bold text-zinc-100">{activeMember?.name ?? selectedAsset?.name}</h2>
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  {activeMember ? ROLE_LABELS[activeMember.role] : selectedAsset?.type}
                  {selectedAsset?.identifier ? ` • ${selectedAsset.identifier}` : ''}
                </p>
                {selectedAsset && (
                  <p className="mt-1 flex flex-wrap items-center gap-1.5">
                    {selectedAsset.type === 'property' && (
                      <span className="rounded border border-white/10 bg-[color:var(--bg-surface)] px-1.5 py-0.5 micro-label !text-[10px] text-slate-300">{selectedAsset.tenure === 'rented' ? 'Rented' : 'Owned'}</span>
                    )}
                    {financedLender(entityRecords) && (
                      <span className="rounded border border-[color:var(--accent-gold)]/50 bg-[color:var(--accent-gold)]/10 px-1.5 py-0.5 micro-label !text-[10px] text-[color:var(--accent-gold)]">Financed • {financedLender(entityRecords)}</span>
                    )}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeMember && (
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-300">
                    {LIFE_STAGE_LABEL[report.lifeStage]} • {ageLabel}
                  </span>
                )}
                {canWrite && (
                  <button
                    type="button"
                    aria-label="Edit details"
                    onClick={() => setEntityModal(activeMember ? { type: 'member', existing: activeMember } : { type: 'asset', existing: selectedAsset })}
                    className="rounded-lg p-2.5 text-zinc-400 hover:text-zinc-100 active:bg-zinc-800 touch-manipulation"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {showReadiness && (
            <div className="space-y-1">
              <div className="flex items-baseline justify-between font-mono text-[11px]">
                <span className="text-zinc-500">
                  SHIELDS {report.activeShields}/{report.totalShields}
                </span>
                <span className={`font-bold ${scoreTone(report.score).text}`}>{report.score}%</span>
              </div>
              <ScoreBar score={report.score} />
            </div>
            )}

            {urgent.length > 0 && (
              <div className="space-y-2 rounded border border-rose-500/40 bg-rose-950/30 p-2.5" role="alert">
                <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-rose-400">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {urgent.length} urgent
                </p>
                {urgent.slice(0, 3).map((gap) => (
                  <div key={gap.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 text-xs text-rose-200">{gap.message}</span>
                    <button
                      type="button"
                      onClick={() => resolveGap(gap)}
                      className="shrink-0 rounded border border-rose-400 bg-rose-900/40 px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-rose-200 active:bg-rose-800/60 touch-manipulation"
                    >
                      {gap.actionLabel}
                    </button>
                  </div>
                ))}
                {urgent.length > 3 && <p className="font-mono text-[10px] text-rose-300">+{urgent.length - 3} more below</p>}
              </div>
            )}
          </section>

          <div className="space-y-2">
            {sections.map((section) => (
              <ShieldAccordion
                // Re-mount when switching entity so each starts open/closed according to its own gaps.
                key={`${activeId}:${section.id}`}
                title={section.title}
                viewerId={activeMember?.id}
                records={entityRecords.filter((r) => section.categories.includes(r.category))}
                gaps={gapsFor(section.categories)}
                summary={
                  section.id === 'health' && activeMember && (showReadiness || (activeMember.bloodGroup && activeMember.bloodGroup !== 'UNKNOWN')) ? (
                    <div className="flex items-center justify-between rounded border border-zinc-800 bg-black/40 px-2.5 py-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-500">Blood Group</span>
                      <span
                        className={`font-mono text-sm font-bold ${
                          activeMember.bloodGroup && activeMember.bloodGroup !== 'UNKNOWN' ? 'text-rose-400' : 'text-zinc-500'
                        }`}
                      >
                        {activeMember.bloodGroup && activeMember.bloodGroup !== 'UNKNOWN' ? activeMember.bloodGroup : 'NOT DOCUMENTED'}
                      </span>
                    </div>
                  ) : undefined
                }
                onAdd={canWrite ? () => setDrawer({ defaults: { ownerId: activeId, category: section.categories[0] } }) : undefined}
                onOpenRecord={(record) => setDrawer({ record })}
              />
            ))}
            {unfiled.length > 0 && (
              <ShieldAccordion
                key={`${activeId}:unfiled`}
                title="Unassigned Papers"
                viewerId={activeMember?.id}
                records={unfiled}
                gaps={[]}
                hint="These belong to a vehicle or property — open one and change its Owner."
                onOpenRecord={(record) => setDrawer({ record })}
              />
            )}
          </div>
        </>
      )}

      {!activeId && <p className="py-8 text-center text-sm text-gray-500">{lens === 'trusted' ? 'Nothing has been shared with you.' : 'No household members yet.'}</p>}

      {unassigned.length > 0 && (
        <ShieldAccordion
          key={`unassigned:${unassigned.length}`}
          title="Unassigned Records"
          records={unassigned}
          gaps={[]}
          hint="Their owner was removed. Open one and choose a new owner."
          onOpenRecord={(record) => setDrawer({ record })}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 font-mono text-xs font-bold text-zinc-100 shadow-lg"
        >
          {toast}
        </div>
      )}

      {gapsOpen && (
        <CriticalGapsSheet
          groups={gapGroups}
          onClose={() => setGapsOpen(false)}
          onFix={(ownerId, gap) => {
            setGapsOpen(false)
            focusOwner(ownerId)
            // Let the sheet's history entry unwind before the next overlay pushes its own (see backNavigation.ts).
            setTimeout(() => resolveGapFor(ownerId, gap), 150)
          }}
        />
      )}

      {drawer && (
        <RecordDrawer
          record={drawer.record}
          defaults={drawer.defaults}
          members={memberList}
          assets={assetList}
          viewerId={activeMember?.id}
          onClose={() => setDrawer(null)}
        />
      )}
      {entityModal?.type === 'member' && (
        <AddEntityModal
          type="member"
          existing={entityModal.existing}
          isLastMember={memberList.length <= 1}
          onDeleted={() => {
            // The deleted member can't stay selected; fall back to whoever is first.
            setSelectedId(undefined)
            setEntityModal(null)
            showToast('Member removed')
          }}
          onSaved={(id) => {
            setSelectedId(id)
            setEntityModal(null)
          }}
          onClose={() => setEntityModal(null)}
        />
      )}
      {entityModal?.type === 'asset' && (
        <AddEntityModal
          type="asset"
          existing={entityModal.existing}
          onSaved={(id) => {
            setSelectedId(id)
            setEntityModal(null)
          }}
          onClose={() => setEntityModal(null)}
        />
      )}
    </div>
  )
}
