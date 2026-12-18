import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Check, Copy, Phone } from 'lucide-react'
import { db } from '../../db'
import { ActionButton } from '../ui/ActionButton'
import { BackButton } from '../ui/BackButton'
import { DataField } from '../ui/DataField'
import { StatusBadge } from '../ui/StatusBadge'
import { ExpiryBadge } from './ExpiryBadge'
import { EmergencyMedicalCard } from '../health/EmergencyMedicalCard'
import { EmergencyHealthModal } from '../health/EmergencyHealthModal'
import { RecordCard } from '../records/RecordCard'
import { isRecordKind } from '../../utils/recordSchemas'
import { AttachmentGallery } from '../attachments/AttachmentGallery'
import { getAttachments } from '../../utils/attachments'
import { ContinuityDossierCard } from '../financial/ContinuityDossierCard'
import { ContinuityDossierModal } from '../financial/ContinuityDossierModal'
import { PhysicalAssetCard } from '../safe/PhysicalAssetCard'
import { PhysicalAssetModal } from '../safe/PhysicalAssetModal'

interface DocumentDetailProps {
  documentId: number
  /** `record` routes to the schema-driven record form; `document` to the generic form. */
  onEdit: (kind: 'document' | 'record') => void
  onDeleted: () => void
  onBack: () => void
  /** Jumps to a related record (e.g. a vehicle's linked insurance policy). */
  onOpenDocument?: (id: number) => void
}

export function DocumentDetail({ documentId, onEdit, onDeleted, onBack, onOpenDocument }: DocumentDetailProps) {
  const doc = useLiveQuery(() => db.documents.get(documentId), [documentId])
  const [isEditingDossier, setIsEditingDossier] = useState(false)
  const [copied, setCopied] = useState(false)
  const attachments = useMemo(() => (doc ? getAttachments(doc) : []), [doc])

  const handleDelete = async () => {
    if (!doc) return
    const confirmed = window.confirm(`Delete "${doc.title}"? This cannot be undone.`)
    if (!confirmed) return
    await db.documents.delete(doc.id)
    onDeleted()
  }

  const handleCopyReference = async () => {
    if (!doc?.documentNumber) return
    await navigator.clipboard.writeText(doc.documentNumber)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (doc === undefined) {
    return <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
  }

  if (doc === null) {
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center">
        <p className="text-sm font-medium text-gray-300">This document no longer exists.</p>
        <ActionButton variant="secondary" onClick={onBack}>
          Back to list
        </ActionButton>
      </div>
    )
  }

  const hasOwnCard = doc.recordType !== undefined
  const openEdit =
    isRecordKind(doc.recordType)
      ? () => onEdit('record')
      : hasOwnCard
        ? () => setIsEditingDossier(true)
        : () => onEdit('document')

  return (
    <div className="flex flex-col gap-5">
      <BackButton onClick={onBack} />

      {!hasOwnCard && (
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-gray-100">{doc.title}</h1>
              {doc.isImportantForEmergency && (
                <span title="Marked important for emergency access">
                  <StatusBadge status="emergency" />
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500">{doc.category}</p>
          </div>
          <ExpiryBadge expiryDate={doc.expiryDate} />
        </div>
      )}

      <AttachmentGallery attachments={attachments} title={doc.title} />

      {doc.recordType === 'health_profile' && <EmergencyMedicalCard doc={doc} />}
      {isRecordKind(doc.recordType) && (
        <RecordCard doc={{ ...doc, recordType: doc.recordType }} onOpenDocument={onOpenDocument} />
      )}
      {doc.recordType === 'continuity_dossier' && <ContinuityDossierCard doc={doc} />}
      {doc.recordType === 'physical_asset' && <PhysicalAssetCard doc={doc} />}

      {!hasOwnCard && (
        <>
          <div className="clip-chamfer bg-vault-card border border-vault p-4 flex flex-col gap-3">
            {doc.documentNumber && (
              <div className="flex items-center justify-between gap-2 border border-vault bg-[color:var(--bg-surface)] px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-base font-bold text-gray-100">
                  {doc.documentNumber}
                </span>
                <button
                  type="button"
                  onClick={handleCopyReference}
                  aria-label="Copy reference number"
                  className="shrink-0 text-gray-400 hover:text-accent-cyan-bright"
                >
                  {copied ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-accent-mint">
                      <Check className="h-3.5 w-3.5" />
                      COPIED
                    </span>
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <DataField label="Holder Name" value={doc.holderName} />
              <DataField label="Issued Date" value={doc.issuedDate ?? undefined} />
              <DataField label="Expiry Date" value={doc.expiryDate ?? undefined} />
            </div>
          </div>

          {doc.supportContact && (
            <ActionButton
              type="button"
              variant="secondary"
              icon={<Phone className="h-4 w-4" />}
              onClick={() => {
                window.location.href = `tel:${doc.supportContact}`
              }}
              className="clip-chamfer rounded-none justify-center border-accent-mint/40 text-accent-mint"
            >
              Call {doc.supportContact}
            </ActionButton>
          )}

          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-gray-500">Notes</span>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-200">{doc.notes || '—'}</p>
          </div>
        </>
      )}

      <div className="mt-2 flex gap-2">
        <ActionButton onClick={openEdit} className="flex-1 clip-chamfer rounded-none">
          Edit
        </ActionButton>
        <ActionButton variant="danger" onClick={handleDelete} className="flex-1 clip-chamfer rounded-none">
          Delete
        </ActionButton>
      </div>

      {isEditingDossier && doc.recordType === 'health_profile' && (
        <EmergencyHealthModal
          documentId={doc.id}
          onSaved={() => setIsEditingDossier(false)}
          onClose={() => setIsEditingDossier(false)}
        />
      )}

      {isEditingDossier && doc.recordType === 'continuity_dossier' && (
        <ContinuityDossierModal
          documentId={doc.id}
          defaultCategory={doc.category}
          onSaved={() => setIsEditingDossier(false)}
          onClose={() => setIsEditingDossier(false)}
        />
      )}

      {isEditingDossier && doc.recordType === 'physical_asset' && (
        <PhysicalAssetModal
          documentId={doc.id}
          onSaved={() => setIsEditingDossier(false)}
          onClose={() => setIsEditingDossier(false)}
        />
      )}
    </div>
  )
}
