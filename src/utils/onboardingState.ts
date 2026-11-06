import { useSyncExternalStore } from 'react'
import type { DocumentCategory } from '../db'

/**
 * The 5-Chapter Progressive Onboarding & Paced Vault Building flow.
 *
 * Rather than dumping every category on a brand-new user, we walk them
 * through one small, high-value "chapter" at a time. Each chapter suggests a
 * couple of items; progress is tracked here and persisted to localStorage so
 * it survives reloads. Pacing is entirely user-driven — there's no calendar
 * gate or wait timer, so an eager user can finish every chapter in one
 * sitting, and anyone can pause between chapters without being nagged.
 */

export type OnboardingStageId = 'stage1' | 'stage2' | 'stage3' | 'stage4' | 'stage5'
export type OnboardingStatus = 'not_started' | 'in_progress' | 'completed'

export interface OnboardingItem {
  id: string
  label: string
  type: 'document' | 'contact'
  /** Pre-fills the title field when the user taps "Add / Scan". */
  suggestedTitle: string
  /** Only relevant for type: 'document' — pre-selects the category. */
  category?: DocumentCategory
  /**
   * Routes type: 'document' items to a tailored form instead of the generic
   * DocumentForm. 'health-insurance' opens DocumentForm with human-friendly
   * field labels; every other variant opens its own dedicated dossier modal
   * outright (health-profile, vehicle-rc, continuity-dossier,
   * physical-asset).
   */
  formVariant?: 'health-profile' | 'health-insurance' | 'vehicle-rc' | 'continuity-dossier' | 'physical-asset'
  /** Tags an Insurance-category item so the Context Lenses can tell health/motor/life policies apart. */
  insuranceKind?: 'health' | 'motor' | 'life'
}

export interface OnboardingStage {
  id: OnboardingStageId
  title: string
  subtitle: string
  items: OnboardingItem[]
}

export const ONBOARDING_STAGES: OnboardingStage[] = [
  {
    id: 'stage1',
    title: 'Core Identity',
    subtitle: "A 60-second win: one primary ID and one lifeline contact.",
    items: [
      {
        id: 'primary-id',
        label: 'Primary ID (Passport / Driving License)',
        type: 'document',
        suggestedTitle: 'Passport',
        category: 'Identity',
      },
      {
        id: 'lifeline-contact',
        label: 'Lifeline Emergency Contact',
        type: 'contact',
        suggestedTitle: 'Emergency Contact',
      },
    ],
  },
  {
    id: 'stage2',
    title: 'Hospitalization Shield',
    subtitle: 'Be ready if a hospital ever needs your medical details fast.',
    items: [
      {
        id: 'health-insurance',
        label: 'Health Insurance Card / Policy',
        type: 'document',
        suggestedTitle: 'Health Insurance Policy',
        category: 'Insurance',
        formVariant: 'health-insurance',
        insuranceKind: 'health',
      },
      {
        id: 'health-note',
        label: 'Emergency Health Note / Doctor',
        type: 'document',
        suggestedTitle: 'Emergency Health Note',
        category: 'Medical',
        formVariant: 'health-profile',
      },
    ],
  },
  {
    id: 'stage3',
    title: 'Vehicle & Commute',
    subtitle: 'Keep your vehicle papers within reach.',
    items: [
      {
        id: 'vehicle-rc',
        label: 'Vehicle RC',
        type: 'document',
        suggestedTitle: 'Vehicle Registration Certificate',
        category: 'Vehicle',
        formVariant: 'vehicle-rc',
      },
      {
        id: 'motor-insurance',
        label: 'Motor Insurance Policy',
        type: 'document',
        suggestedTitle: 'Motor Insurance Policy',
        category: 'Insurance',
        insuranceKind: 'motor',
      },
    ],
  },
  {
    id: 'stage4',
    title: 'Financial Continuity',
    subtitle: 'Protect what your family depends on financially.',
    items: [
      {
        id: 'term-life',
        label: 'Term Life Policy',
        type: 'document',
        suggestedTitle: 'Term Life Insurance Policy',
        category: 'Insurance',
        insuranceKind: 'life',
        formVariant: 'continuity-dossier',
      },
      {
        id: 'bank-demat',
        label: 'Primary Bank / Demat Account Names',
        type: 'document',
        suggestedTitle: 'Bank / Demat Account',
        category: 'Financial',
        formVariant: 'continuity-dossier',
      },
    ],
  },
  {
    id: 'stage5',
    title: 'Physical Map & Assets',
    subtitle: 'Map the physical world so no key or contact is ever lost.',
    items: [
      {
        id: 'locker-location',
        label: 'Bank Locker Key Location',
        type: 'document',
        suggestedTitle: 'Bank Locker Details',
        category: 'Property',
        formVariant: 'physical-asset',
      },
      {
        id: 'safe-ca-contact',
        label: 'Physical Document Safe / CA Contact',
        type: 'contact',
        suggestedTitle: 'CA / Safe Custodian',
      },
    ],
  },
]

export interface OnboardingState {
  hasSeenWelcome: boolean
  startedAt: string | null
  activeStageIndex: number
  completedItemIds: string[]
  completedStageIds: OnboardingStageId[]
  skippedStageIds: OnboardingStageId[]
  status: OnboardingStatus
  /** True once the user has chosen "Pause for Now" after finishing a chapter's checklist. */
  paused: boolean
}

const STORAGE_KEY = 'chitravault:onboarding:v1'

const DEFAULT_STATE: OnboardingState = {
  hasSeenWelcome: false,
  startedAt: null,
  activeStageIndex: 0,
  completedItemIds: [],
  completedStageIds: [],
  skippedStageIds: [],
  status: 'not_started',
  paused: false,
}

function loadState(): OnboardingState {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_STATE }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STATE }
    return { ...DEFAULT_STATE, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_STATE }
  }
}

let state: OnboardingState = loadState()
const listeners = new Set<() => void>()

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore write failures (e.g. private-browsing storage limits) — the
    // flow degrades to "always shows today's mission" rather than crashing.
  }
  listeners.forEach((listener) => listener())
}

function setState(patch: Partial<OnboardingState>) {
  state = { ...state, ...patch }
  persist()
}

export function getOnboardingState(): OnboardingState {
  return state
}

/** Full overwrite used by vault restore — replaces every field from a backup snapshot. */
export function restoreOnboardingState(next: OnboardingState) {
  setState(next)
}

export function subscribeOnboardingState(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** React hook: re-renders the component whenever onboarding state changes. */
export function useOnboardingState(): OnboardingState {
  return useSyncExternalStore(subscribeOnboardingState, getOnboardingState)
}

export function getCurrentStage(s: OnboardingState = state): OnboardingStage | null {
  return ONBOARDING_STAGES[s.activeStageIndex] ?? null
}

export function getNextStage(s: OnboardingState = state): OnboardingStage | null {
  return ONBOARDING_STAGES[s.activeStageIndex + 1] ?? null
}

/** 1-based chapter number for display (e.g. "Chapter 1"). */
export function getStageNumber(stage: OnboardingStage): number {
  return ONBOARDING_STAGES.findIndex((s) => s.id === stage.id) + 1
}

function itemKey(stageId: OnboardingStageId, itemId: string) {
  return `${stageId}:${itemId}`
}

export function isItemComplete(s: OnboardingState, stageId: OnboardingStageId, itemId: string): boolean {
  return s.completedItemIds.includes(itemKey(stageId, itemId))
}

export function getStageProgress(s: OnboardingState, stage: OnboardingStage) {
  const completed = stage.items.filter((item) => isItemComplete(s, stage.id, item.id)).length
  return { completed, total: stage.items.length }
}

/** Dismisses the first-launch trust briefing and starts the guided setup. */
export function markWelcomeSeen() {
  if (state.hasSeenWelcome) return
  setState({
    hasSeenWelcome: true,
    startedAt: state.startedAt ?? new Date().toISOString(),
    status: 'in_progress',
  })
}

/** Marks a single checklist item done (e.g. after a document/contact is saved). */
export function completeItem(stageId: OnboardingStageId, itemId: string) {
  const key = itemKey(stageId, itemId)
  if (state.completedItemIds.includes(key)) return
  setState({ completedItemIds: [...state.completedItemIds, key] })
}

function finishStage(stageId: OnboardingStageId, { skipped }: { skipped: boolean }) {
  const nextIndex = state.activeStageIndex + 1
  const completedStageIds = state.completedStageIds.includes(stageId)
    ? state.completedStageIds
    : [...state.completedStageIds, stageId]
  const skippedStageIds =
    skipped && !state.skippedStageIds.includes(stageId)
      ? [...state.skippedStageIds, stageId]
      : state.skippedStageIds

  setState({
    completedStageIds,
    skippedStageIds,
    activeStageIndex: nextIndex,
    status: nextIndex >= ONBOARDING_STAGES.length ? 'completed' : 'in_progress',
    // A fresh chapter should never inherit a pause from the one before it.
    paused: false,
  })
}

/**
 * Advances past the current chapter, whether or not every item was checked
 * off. The user drives this — there's no calendar gate — via either
 * "Continue to Next Step" (chapter fully complete) or the mid-checklist
 * "Continue anyway" escape hatch.
 */
export function advanceStage() {
  const stage = getCurrentStage()
  if (!stage) return
  const { completed, total } = getStageProgress(state, stage)
  finishStage(stage.id, { skipped: completed < total })
}

/** User chose "Pause for Now": collapse the mission card into a quiet resume pill. */
export function pauseSetup() {
  if (state.paused) return
  setState({ paused: true })
}

/** User tapped the "Resume Setup" pill to bring the current chapter back up. */
export function resumeSetup() {
  if (!state.paused) return
  setState({ paused: false })
}

/** Power-user escape hatch: stop the guided flow and unlock the full vault immediately. */
export function unlockAll() {
  const remainingStageIds = ONBOARDING_STAGES.slice(state.activeStageIndex).map((s) => s.id)
  setState({
    completedStageIds: Array.from(new Set([...state.completedStageIds, ...ONBOARDING_STAGES.map((s) => s.id)])),
    skippedStageIds: Array.from(new Set([...state.skippedStageIds, ...remainingStageIds])),
    activeStageIndex: ONBOARDING_STAGES.length,
    status: 'completed',
  })
}
