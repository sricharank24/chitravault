import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Loader2 } from 'lucide-react'
import { db, type VaultDocument } from '../../db'
import { ActionButton } from '../ui/ActionButton'
import { BackButton } from '../ui/BackButton'
import { FlowToggle } from '../ui/FlowToggle'
import { AttachmentField } from '../attachments/AttachmentField'
import { getAttachments } from '../../utils/attachments'
import { scanDocumentImage } from '../../utils/ocrExtractor'
import {
  buildRecordFields,
  emptyFormValues,
  isRecordKind,
  readFormValues,
  RECORD_SCHEMAS,
  type FieldDef,
  type RecordKind,
} from '../../utils/recordSchemas'

interface RecordFormProps {
  /** Required when creating; when editing, the record's own type is used. */
  kind?: RecordKind
  /** Present when editing an existing record. */
  documentId?: number
  /** Seeds fields (keyed by schema field id) when creating — e.g. a household member's name as the holder. Ignored when editing. */
  initialValues?: Record<string, string>
  onSaved: (id: number) => void
  onCancel: () => void
}

const inputClass =
  'w-full rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]'
const labelClass = 'text-sm font-medium text-gray-400'

/**
 * Fast-save form shared by every structured record type: the mandatory fields
 * and the primary Save button come first (10–15 seconds to a saved record);
 * everything else is tucked into a collapsed "enrich later" section.
 */
export function RecordForm({ kind: kindProp, documentId, initialValues, onSaved, onCancel }: RecordFormProps) {
  const isEditing = documentId !== undefined
  const [kind, setKind] = useState<RecordKind | undefined>(kindProp)
  const [values, setValues] = useState<Record<string, string>>(() =>
    kindProp ? { ...emptyFormValues(RECORD_SCHEMAS[kindProp]), ...initialValues } : {},
  )
  const [attachments, setAttachments] = useState<Blob[]>([])
  const [isLoading, setIsLoading] = useState(isEditing)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [optionalOpen, setOptionalOpen] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [scanProgress, setScanProgress] = useState(0)
  const [scanNote, setScanNote] = useState<string | null>(null)

  const vehicles = useLiveQuery(() => db.documents.where('recordType').equals('vehicle_rc').toArray(), [])
  const members = useLiveQuery(() => db.documents.where('recordType').equals('household_member').toArray(), [])

  useEffect(() => {
    if (documentId === undefined) return
    let isActive = true
    db.documents.get(documentId).then((doc) => {
      if (!isActive) return
      if (doc && isRecordKind(doc.recordType)) {
        const docSchema = RECORD_SCHEMAS[doc.recordType]
        const loaded = readFormValues(doc, docSchema)
        setKind(doc.recordType)
        setValues(loaded)
        setAttachments(getAttachments(doc))
        setOptionalOpen(docSchema.fields.some((f) => !f.required && loaded[f.key]) || getAttachments(doc).length > 0)
      }
      setIsLoading(false)
    })
    return () => {
      isActive = false
    }
  }, [documentId])

  const schema = kind ? RECORD_SCHEMAS[kind] : undefined
  const setValue = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }))

  const handleAttachmentsAdded = async (blobs: Blob[], firstImage?: File) => {
    if (!schema) return
    setScanNote(null)
    setAttachments((prev) => [...prev, ...blobs])
    if (!firstImage) return

    setIsScanning(true)
    setScanProgress(0)
    try {
      const { suggestions } = await scanDocumentImage(firstImage, (progress) => setScanProgress(progress))
      // Only fill the number and expiry, and never overwrite something already typed.
      const numberField = schema.fields.find((f) => f.column === 'documentNumber')
      const expiryField = schema.fields.find((f) => f.column === 'expiryDate')
      setValues((prev) => ({
        ...prev,
        ...(numberField && !prev[numberField.key] && suggestions.documentNumber ? { [numberField.key]: suggestions.documentNumber } : {}),
        ...(expiryField && !prev[expiryField.key] && suggestions.expiryDate ? { [expiryField.key]: suggestions.expiryDate } : {}),
      }))
    } catch {
      setScanNote('Could not read this image automatically. Fill in the details manually.')
    } finally {
      setIsScanning(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!schema) return
    const missing = schema.fields.filter((f) => f.required && !(values[f.key] ?? '').trim())
    if (missing.length > 0) {
      setError(`Required: ${missing.map((f) => f.label).join(', ')}.`)
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      const now = new Date().toISOString()
      const existing = documentId !== undefined ? await db.documents.get(documentId) : undefined
      const { title, documentNumber, expiryDate, columns, details } = buildRecordFields(schema, values, existing)
      const payload = {
        ...columns,
        title,
        documentNumber,
        expiryDate,
        category: schema.category,
        issuedDate: existing?.issuedDate ?? null,
        notes: existing?.notes ?? '',
        isImportantForEmergency: schema.emergency ?? existing?.isImportantForEmergency ?? false,
        recordType: schema.kind,
        ...(schema.insuranceKind ? { insuranceKind: schema.insuranceKind } : {}),
        details: Object.keys(details).length > 0 ? details : undefined,
        ...(schema.attachment ? { attachments, imageBlob: undefined } : {}),
        updatedAt: now,
      } as Omit<VaultDocument, 'id' | 'createdAt'>

      const savedId =
        documentId === undefined
          ? await db.documents.add({ ...payload, createdAt: now } as VaultDocument)
          : await db.documents.update(documentId, payload).then(() => documentId)

      // Motor policies and vehicles reference each other: keep the vehicle's
      // `linkedInsuranceId` (shown on its detail card) in step with the policy.
      if (schema.kind === 'motor_insurance') {
        const previous = Number(existing?.details?.linkedVehicleId) || undefined
        const next = Number(details.linkedVehicleId) || undefined
        if (previous && previous !== next) {
          const old = await db.documents.get(previous)
          if (old?.linkedInsuranceId === savedId) await db.documents.update(previous, { linkedInsuranceId: undefined })
        }
        if (next) await db.documents.update(next, { linkedInsuranceId: savedId })
      }

      setValues(emptyFormValues(schema))
      setAttachments([])
      setIsSaving(false)
      onSaved(savedId)
    } catch {
      setError('Something went wrong while saving. Please try again.')
      setIsSaving(false)
    }
  }

  if (isLoading) return <p className="py-8 text-center text-sm text-gray-500">Loading…</p>
  if (!schema) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton onClick={onCancel} />
        <p className="py-8 text-center text-sm text-gray-500">This record could not be opened.</p>
      </div>
    )
  }

  const renderField = (field: FieldDef) => {
    const id = `rec-${field.key}`
    const value = values[field.key] ?? ''
    const common = { id, required: field.required, className: inputClass }
    let control
    if (field.type === 'select') {
      control = (
        <select {...common} value={value} onChange={(e) => setValue(field.key, e.target.value)}>
          <option value="" className="bg-vault-card">
            —
          </option>
          {field.options?.map((option) => (
            <option key={option} value={option} className="bg-vault-card">
              {option}
            </option>
          ))}
        </select>
      )
    } else if (field.type === 'vehicle') {
      control = (
        <select {...common} value={value} onChange={(e) => setValue(field.key, e.target.value)}>
          <option value="" className="bg-vault-card">
            None
          </option>
          {vehicles?.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id} className="bg-vault-card">
              {vehicle.vehicleName ?? vehicle.title}
              {vehicle.documentNumber ? ` · ${vehicle.documentNumber}` : ''}
            </option>
          ))}
        </select>
      )
    } else if (field.type === 'textarea') {
      control = (
        <textarea
          {...common}
          rows={3}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => setValue(field.key, e.target.value)}
        />
      )
    } else if (field.type === 'member') {
      // Free text, with the saved household roster offered as suggestions.
      const listId = `${id}-members`
      control = (
        <>
          <input
            {...common}
            type="text"
            list={listId}
            value={value}
            placeholder={field.placeholder ?? (members?.length ? 'Pick a family member or type a name' : undefined)}
            onChange={(e) => setValue(field.key, e.target.value)}
          />
          <datalist id={listId}>
            {members?.map((member) => (
              <option
                key={member.id}
                value={field.withRelationship && member.details?.relationship ? `${member.title} · ${member.details.relationship}` : member.title}
              />
            ))}
          </datalist>
        </>
      )
    } else if (field.type === 'checkbox') {
      return (
        <label key={field.key} className="flex items-center gap-2 text-sm font-medium text-gray-300">
          <input
            type="checkbox"
            checked={value === 'true'}
            onChange={(e) => setValue(field.key, e.target.checked ? 'true' : '')}
            className="h-4 w-4 rounded-none border-vault bg-[color:var(--bg-surface)] text-accent-cyan focus:ring-[color:var(--accent-gold)]"
          />
          {field.label}
        </label>
      )
    } else {
      control = (
        <input
          {...common}
          type={field.type === 'number' ? 'number' : (field.type ?? 'text')}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          min={field.type === 'number' ? 0 : undefined}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => setValue(field.key, e.target.value)}
        />
      )
    }
    return (
      <div key={field.key} className="flex flex-col gap-1">
        <label htmlFor={id} className={labelClass}>
          {field.label}
          {field.required && <span className="text-accent-crimson"> *</span>}
        </label>
        {control}
        {field.cashflow && (
          <FlowToggle
            value={values.flowType === 'incoming' ? 'incoming' : 'outgo'}
            onChange={(next) => setValue('flowType', next)}
            disabled={!value.trim()}
          />
        )}
      </div>
    )
  }

  const mandatory = schema.fields.filter((f) => f.required)
  const optional = schema.fields.filter((f) => !f.required)

  return (
    <form onSubmit={handleSubmit} className="relative flex flex-col gap-4">
      {isScanning && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-vault-base/90 text-center backdrop-blur-sm">
          <Loader2 className="h-8 w-8 animate-spin text-accent-cyan" />
          <p className="text-sm font-semibold text-gray-100">Scanning locally… {Math.round(scanProgress * 100)}%</p>
        </div>
      )}

      <BackButton onClick={onCancel} />

      <h1 className="text-xl font-semibold text-gray-100">
        {isEditing ? 'Edit' : 'Add'} {schema.label}
      </h1>

      {error && (
        <p className="rounded-none border border-accent-crimson/30 bg-accent-crimson/10 px-3 py-2 text-sm text-accent-crimson" role="alert">
          {error}
        </p>
      )}

      {mandatory.map(renderField)}

      <ActionButton type="submit" disabled={isSaving || isScanning} className="clip-chamfer rounded-none w-full">
        {isSaving ? 'Saving…' : '[ Save Record ]'}
      </ActionButton>

      <details
        className="group border border-vault bg-vault-card/40"
        open={optionalOpen}
        onToggle={(e) => setOptionalOpen(e.currentTarget.open)}
      >
        <summary className="cursor-pointer select-none list-none p-3 font-mono text-xs uppercase tracking-wider text-accent-cyan touch-manipulation">
          <span className="group-open:hidden">+</span>
          <span className="hidden group-open:inline">−</span> Optional Details (Enrich Later)
        </summary>
        <div className="flex flex-col gap-4 p-3 pt-1">
          {optional.map(renderField)}
          {schema.attachment && (
            <>
              <AttachmentField
                attachments={attachments}
                onAdd={handleAttachmentsAdded}
                onRemove={(index) => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                disabled={isScanning}
                hint="Scan or upload the document (photos or PDFs) to auto-fill the number and expiry."
              />
              {scanNote && (
                <p className="border border-accent-amber/30 bg-accent-amber/10 px-3 py-2 text-xs text-accent-amber" role="alert">
                  {scanNote}
                </p>
              )}
            </>
          )}
        </div>
      </details>
    </form>
  )
}
