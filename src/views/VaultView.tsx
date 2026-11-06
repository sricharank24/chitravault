import { useLiveQuery } from 'dexie-react-hooks'
import { HeartPulse, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { db } from '../db'
import type { VaultViewState } from './vaultViewState'
import { viewForAddChoice } from './vaultViewState'
import { AddRecordSheet, type AddRecordChoice } from '../components/dashboard/AddRecordSheet'
import { DocumentDetail } from '../components/documents/DocumentDetail'
import { DocumentForm } from '../components/documents/DocumentForm'
import { ExpiryBadge } from '../components/documents/ExpiryBadge'
import { getExpiryStatus } from '../components/documents/expiryStatus'
import { EmergencyHealthModal } from '../components/health/EmergencyHealthModal'
import { RecordForm } from '../components/records/RecordForm'
import { ActionButton } from '../components/ui/ActionButton'
import { BackButton } from '../components/ui/BackButton'
import { CategoryFilterGrid } from '../components/ui/CategoryFilterGrid'
import { matchesFilter, type VaultFilterId } from '../utils/vaultFilters'

export type { VaultViewState } from './vaultViewState'

interface VaultViewProps {
  /** Seeds the initial screen — lets callers (e.g. the dashboard) deep-link into a document or form. Only read once, on mount. */
  initialView?: VaultViewState
  /** Fired after a brand-new record is saved, in addition to the internal navigation to its detail view. */
  onCreated?: (id: number) => void
  /** The single "← Back" out of the Vault to wherever the caller came from. */
  onExit: () => void
}

const STATUS_SORT_WEIGHT = { expired: 0, 'expiring-soon': 1, valid: 2, none: 3 } as const


export function VaultView({ initialView, onCreated, onExit }: VaultViewProps) {
  const [view, setView] = useState<VaultViewState>(initialView ?? { mode: 'list' })
  // True while the user is still on the screen the caller deep-linked into, so
  // "Back"/"Cancel" there returns straight to the caller instead of the list.
  const isEntryScreen = useRef(initialView !== undefined && initialView.mode !== 'list')
  const navigate = (next: VaultViewState) => {
    if (next.mode === 'list') isEntryScreen.current = false
    setView(next)
  }
  const backToList = () => {
    if (isEntryScreen.current) return onExit()
    navigate({ mode: 'list' })
  }
  const [isAddingHealthProfile, setIsAddingHealthProfile] = useState(false)

  switch (view.mode) {
    case 'list':
      return (
        <>
          <VaultList
            initialFilter={view.filter}
            onBack={onExit}
            onSelect={(id) => navigate({ mode: 'detail', id })}
            onAdd={(choice) => navigate(viewForAddChoice(choice))}
            onAddHealthProfile={() => setIsAddingHealthProfile(true)}
          />
          {isAddingHealthProfile && (
            <EmergencyHealthModal
              onSaved={(id) => {
                setIsAddingHealthProfile(false)
                onCreated?.(id)
                navigate({ mode: 'detail', id })
              }}
              onClose={() => setIsAddingHealthProfile(false)}
            />
          )}
        </>
      )

    case 'detail':
      return (
        <DocumentDetail
          documentId={view.id}
          onEdit={(kind) => navigate({ mode: kind === 'record' ? 'edit-record' : 'edit', id: view.id })}
          onDeleted={() => navigate({ mode: 'list' })}
          onBack={backToList}
          onOpenDocument={(id) => navigate({ mode: 'detail', id })}
        />
      )

    case 'create':
      return (
        <DocumentForm
          initialValues={view.initialValues}
          variant={view.initialValues?.formVariant}
          onSaved={(id) => {
            onCreated?.(id)
            navigate({ mode: 'detail', id })
          }}
          onCancel={backToList}
        />
      )

    case 'create-record':
      return (
        <RecordForm
          kind={view.kind}
          onSaved={(id) => {
            onCreated?.(id)
            navigate({ mode: 'detail', id })
          }}
          onCancel={backToList}
        />
      )

    case 'edit':
      return (
        <DocumentForm
          documentId={view.id}
          onSaved={(id) => navigate({ mode: 'detail', id })}
          onCancel={() => navigate({ mode: 'detail', id: view.id })}
        />
      )

    case 'edit-record':
      return (
        <RecordForm
          documentId={view.id}
          onSaved={(id) => navigate({ mode: 'detail', id })}
          onCancel={() => navigate({ mode: 'detail', id: view.id })}
        />
      )
  }
}

interface VaultListProps {
  initialFilter?: VaultFilterId
  onBack: () => void
  onSelect: (id: number) => void
  onAdd: (choice: AddRecordChoice) => void
  onAddHealthProfile: () => void
}

function VaultList({ initialFilter, onBack, onSelect, onAdd, onAddHealthProfile }: VaultListProps) {
  const [activeFilter, setActiveFilter] = useState<VaultFilterId | null>(initialFilter ?? null)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const documents = useLiveQuery(() => db.documents.toArray(), [])

  const filtered = useMemo(() => {
    if (!documents) return undefined
    return documents
      .filter((doc) => matchesFilter(doc, activeFilter))
      .sort((a, b) => {
        const weightDiff =
          STATUS_SORT_WEIGHT[getExpiryStatus(a.expiryDate)] - STATUS_SORT_WEIGHT[getExpiryStatus(b.expiryDate)]
        return weightDiff !== 0 ? weightDiff : a.title.localeCompare(b.title)
      })
  }, [documents, activeFilter])

  return (
    <div className="space-y-4">
      <BackButton onClick={onBack} />

      <h1 className="text-xl font-semibold text-gray-100">Vault</h1>

      <CategoryFilterGrid
        active={activeFilter}
        onChange={setActiveFilter}
        count={filtered?.length ?? 0}
      />

      <div className="flex flex-wrap gap-2">
        <ActionButton size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setIsSheetOpen(true)} className="clip-chamfer rounded-none">
          Add Record
        </ActionButton>
        <ActionButton
          size="sm"
          variant="secondary"
          icon={<HeartPulse className="h-4 w-4" />}
          onClick={onAddHealthProfile}
          className="clip-chamfer rounded-none"
        >
          Add Health Note
        </ActionButton>
      </div>

      {isSheetOpen && (
        <AddRecordSheet
          onChoose={(choice) => {
            setIsSheetOpen(false)
            onAdd(choice)
          }}
          onClose={() => setIsSheetOpen(false)}
        />
      )}

      {filtered === undefined && <p className="py-8 text-center text-sm text-gray-500">Loading…</p>}

      {filtered?.length === 0 && (
        <div className="flex flex-col items-center gap-2 border border-dashed border-vault py-12 text-center">
          <p className="text-sm font-medium text-gray-300">No records here yet</p>
          <p className="text-sm text-gray-500">Add one to start tracking it.</p>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {filtered?.map((doc) => (
          <li key={doc.id}>
            <button
              type="button"
              onClick={() => onSelect(doc.id)}
              className="clip-chamfer-sm w-full bg-vault-card border border-vault flex items-center gap-3 p-3 text-left hover:border-accent-cyan/50 transition"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-gray-100">{doc.title}</span>
                  {doc.isImportantForEmergency && (
                    <span title="Important for emergency" aria-label="Important for emergency">
                      🚨
                    </span>
                  )}
                </div>
                <p className="truncate text-sm text-gray-500">
                  {doc.category}
                  {doc.documentNumber ? ` · ${doc.documentNumber}` : ''}
                </p>
              </div>
              <ExpiryBadge expiryDate={doc.expiryDate} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
