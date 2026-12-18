import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { db, DOCUMENT_CATEGORIES, type DocumentCategory } from '../../db'
import { ActionButton } from '../ui/ActionButton'
import { BackButton } from '../ui/BackButton'
import { scanDocumentImage } from '../../utils/ocrExtractor'
import { getAttachments } from '../../utils/attachments'
import { AttachmentField } from '../attachments/AttachmentField'

interface DocumentFormProps {
  documentId?: number
  /** Pre-fills fields when creating a new document (e.g. from the onboarding checklist). Ignored when editing. */
  initialValues?: Partial<Pick<FormState, 'title' | 'category' | 'insuranceKind' | 'holderName'>>
  /** Swaps in human-friendly labels/placeholders for a specific document flavor. */
  variant?: 'health-insurance'
  onSaved: (id: number) => void
  onCancel: () => void
}

const FIELD_LABELS: Record<'default' | 'health-insurance', { title: string; titlePlaceholder: string; documentNumber: string }> = {
  default: {
    title: 'Title',
    titlePlaceholder: 'e.g. Passport',
    documentNumber: 'Reference / ID Number',
  },
  'health-insurance': {
    title: 'Health Insurance Provider',
    titlePlaceholder: 'e.g. Star Health, HDFC Ergo',
    documentNumber: 'Policy / TPA ID Number',
  },
}

const inputClass =
  'w-full rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]'
const labelClass = 'text-sm font-medium text-gray-400'

interface FormState {
  title: string
  category: DocumentCategory
  documentNumber: string
  holderName: string
  supportContact: string
  issuedDate: string
  expiryDate: string
  notes: string
  isImportantForEmergency: boolean
  attachments: Blob[]
  /** Tags an Insurance-category document for the Context Lenses / Emergency HUD. Not user-editable here. */
  insuranceKind?: 'health' | 'motor' | 'life'
  /** Only shown for the health-insurance variant — the TPA/insurer emergency helpline. */
  emergencyPhone: string
}

const EMPTY_FORM: FormState = {
  title: '',
  category: DOCUMENT_CATEGORIES[0],
  documentNumber: '',
  holderName: '',
  supportContact: '',
  issuedDate: '',
  expiryDate: '',
  notes: '',
  isImportantForEmergency: false,
  attachments: [],
  insuranceKind: undefined,
  emergencyPhone: '',
}

export function DocumentForm({ documentId, initialValues, variant, onSaved, onCancel }: DocumentFormProps) {
  const isEditing = documentId !== undefined
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM, ...initialValues })
  const labels = FIELD_LABELS[variant ?? 'default']
  const [isLoading, setIsLoading] = useState(isEditing)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [scanProgress, setScanProgress] = useState(0)
  const [scanStatus, setScanStatus] = useState('')
  const [scanError, setScanError] = useState<string | null>(null)

  useEffect(() => {
    if (documentId === undefined) {
      // initialValues is intentionally excluded from deps: callers (e.g. the
      // onboarding checklist) pass a fresh object each render, and it should
      // only seed the form once, when switching into create mode.
      setForm({ ...EMPTY_FORM, ...initialValues })
      setIsLoading(false)
      return
    }

    let isActive = true
    setIsLoading(true)
    db.documents.get(documentId).then((doc) => {
      if (!isActive || !doc) return
      setForm({
        title: doc.title,
        category: doc.category,
        documentNumber: doc.documentNumber,
        holderName: doc.holderName ?? '',
        supportContact: doc.supportContact ?? '',
        issuedDate: doc.issuedDate ?? '',
        expiryDate: doc.expiryDate ?? '',
        notes: doc.notes,
        isImportantForEmergency: doc.isImportantForEmergency,
        attachments: getAttachments(doc),
        insuranceKind: doc.insuranceKind,
        emergencyPhone: doc.emergencyPhone ?? '',
      })
      setIsLoading(false)
    })

    return () => {
      isActive = false
    }
  }, [documentId])

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleAttachmentsAdded = async (blobs: Blob[], firstImage?: File) => {
    setScanError(null)
    setForm((prev) => ({ ...prev, attachments: [...prev.attachments, ...blobs] }))
    if (!firstImage) return

    setIsScanning(true)
    setScanProgress(0)
    setScanStatus('Starting…')

    try {
      // OCR reads the original file (not the compressed copy) for best accuracy.
      const { suggestions } = await scanDocumentImage(firstImage, (progress, status) => {
        setScanProgress(progress)
        setScanStatus(status)
      })
      setForm((prev) => ({
        ...prev,
        title: suggestions.title ?? prev.title,
        category: suggestions.category ?? prev.category,
        documentNumber: suggestions.documentNumber ?? prev.documentNumber,
        issuedDate: suggestions.issuedDate ?? prev.issuedDate,
        expiryDate: suggestions.expiryDate ?? prev.expiryDate,
      }))
    } catch {
      setScanError('Could not read this image automatically. You can still fill in the details manually.')
    } finally {
      setIsScanning(false)
    }
  }

  const removeAttachment = (index: number) => {
    setForm((prev) => ({ ...prev, attachments: prev.attachments.filter((_, i) => i !== index) }))
    setScanError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!form.title.trim()) {
      setError('Title is required.')
      return
    }

    setIsSaving(true)
    setError(null)

    try {
      const now = new Date().toISOString()
      const payload = {
        title: form.title.trim(),
        category: form.category,
        documentNumber: form.documentNumber.trim(),
        holderName: form.holderName.trim() || undefined,
        supportContact: form.supportContact.trim() || undefined,
        issuedDate: form.issuedDate || null,
        expiryDate: form.expiryDate || null,
        notes: form.notes.trim(),
        isImportantForEmergency: form.isImportantForEmergency,
        attachments: form.attachments,
        imageBlob: undefined,
        insuranceKind: form.insuranceKind,
        emergencyPhone: form.emergencyPhone.trim(),
        updatedAt: now,
      }

      const savedId =
        documentId === undefined
          ? await db.documents.add({ ...payload, createdAt: now })
          : await db.documents.update(documentId, payload).then(() => documentId)

      setForm(EMPTY_FORM)
      setIsSaving(false)
      onSaved(savedId)
    } catch {
      setError('Something went wrong while saving. Please try again.')
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
  }

  return (
    <form onSubmit={handleSubmit} className="relative flex flex-col gap-4">
      {isScanning && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-vault-base/90 text-center backdrop-blur-sm">
          <Loader2 className="h-8 w-8 animate-spin text-accent-cyan" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-gray-100">Scanning document locally…</p>
            <p className="text-xs text-gray-400">
              {scanStatus || 'Working'} · {Math.round(scanProgress * 100)}%
            </p>
          </div>
          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-vault-card border border-vault">
            <div
              className="h-full rounded-full bg-accent-cyan transition-all"
              style={{ width: `${Math.round(scanProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      <BackButton onClick={onCancel} />

      <h1 className="text-xl font-semibold text-gray-100">
        {isEditing ? 'Edit Document' : 'Add Document'}
      </h1>

      {error && (
        <p className="rounded-none border border-accent-crimson/30 bg-accent-crimson/10 px-3 py-2 text-sm text-accent-crimson" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <AttachmentField
          attachments={form.attachments}
          onAdd={handleAttachmentsAdded}
          onRemove={removeAttachment}
          disabled={isScanning}
          hint="Attachments are optional. Photos are compressed and text-scanned entirely on this device — nothing ever leaves the browser."
        />
        {scanError && (
          <p className="border border-accent-amber/30 bg-accent-amber/10 px-3 py-2 text-xs text-accent-amber" role="alert">
            {scanError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="title" className={labelClass}>
          {labels.title}
        </label>
        <input
          id="title"
          type="text"
          required
          value={form.title}
          onChange={(e) => updateField('title', e.target.value)}
          className={inputClass}
          placeholder={labels.titlePlaceholder}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="category" className={labelClass}>
          Category
        </label>
        <select
          id="category"
          value={form.category}
          onChange={(e) => updateField('category', e.target.value as DocumentCategory)}
          className={inputClass}
        >
          {DOCUMENT_CATEGORIES.map((category) => (
            <option key={category} value={category} className="bg-vault-card">
              {category}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="documentNumber" className={labelClass}>
          {labels.documentNumber}
        </label>
        <input
          id="documentNumber"
          type="text"
          value={form.documentNumber}
          onChange={(e) => updateField('documentNumber', e.target.value)}
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="holderName" className={labelClass}>
          Holder Name
        </label>
        <input
          id="holderName"
          type="text"
          value={form.holderName}
          onChange={(e) => updateField('holderName', e.target.value)}
          className={inputClass}
          placeholder="e.g. Family member's name"
        />
      </div>

      <div className="flex flex-col gap-1">
          <label htmlFor="supportContact" className={labelClass}>
            {variant === 'health-insurance' ? 'Cashless Emergency Contact' : 'Support / Technician Contact'}
          </label>
          <input
            id="supportContact"
            type="tel"
            value={form.supportContact}
            onChange={(e) => updateField('supportContact', e.target.value)}
            className={inputClass}
            placeholder="e.g. 1800-XXX-XXXX"
          />
        </div>

      {variant === 'health-insurance' && (
        <div className="flex flex-col gap-1">
          <label htmlFor="emergencyPhone" className={labelClass}>
            TPA / Emergency Helpline Number
          </label>
          <input
            id="emergencyPhone"
            type="tel"
            value={form.emergencyPhone}
            onChange={(e) => updateField('emergencyPhone', e.target.value)}
            className={inputClass}
            placeholder="e.g. 1800-XXX-XXXX"
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="issuedDate" className={labelClass}>
            Issued Date
          </label>
          <input
            id="issuedDate"
            type="date"
            value={form.issuedDate}
            onChange={(e) => updateField('issuedDate', e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="expiryDate" className={labelClass}>
            Expiry Date
          </label>
          <input
            id="expiryDate"
            type="date"
            value={form.expiryDate}
            onChange={(e) => updateField('expiryDate', e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="notes" className={labelClass}>
          Notes
        </label>
        <textarea
          id="notes"
          rows={3}
          value={form.notes}
          onChange={(e) => updateField('notes', e.target.value)}
          className={inputClass}
        />
      </div>

      <label className="flex items-center gap-2 text-sm font-medium text-gray-300">
        <input
          type="checkbox"
          checked={form.isImportantForEmergency}
          onChange={(e) => updateField('isImportantForEmergency', e.target.checked)}
          className="h-4 w-4 rounded-none border-vault bg-[color:var(--bg-surface)] text-accent-cyan focus:ring-[color:var(--accent-gold)]"
        />
        Important for emergency access
      </label>

      <div className="mt-2 flex gap-2">
        <ActionButton type="submit" disabled={isSaving} className="flex-1 clip-chamfer rounded-none">
          {isSaving ? 'Saving…' : 'Save'}
        </ActionButton>
        <ActionButton
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={isSaving}
          className="flex-1"
        >
          Cancel
        </ActionButton>
      </div>
    </form>
  )
}
