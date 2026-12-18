import { useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Camera, FileText, FolderOpen, X } from 'lucide-react'
import { ActionButton } from '../ui/ActionButton'
import { ATTACHMENT_ACCEPT, fileToAttachment, isPdf, useObjectUrls } from '../../utils/attachments'

interface AttachmentFieldProps {
  attachments: Blob[]
  onAdd: (blobs: Blob[], firstImage?: File) => void
  onRemove: (index: number) => void
  disabled?: boolean
  hint?: string
}

function formatKb(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`
}

/** Camera capture + multi-file picker (images and PDFs) with removable thumbnails. `onAdd` also receives the first image File so callers can run OCR on it. */
export function AttachmentField({ attachments, onAdd, onRemove, disabled, hint }: AttachmentFieldProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const stableBlobs = useMemo(() => attachments, [attachments])
  const urls = useObjectUrls(stableBlobs)

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = '' // allow re-selecting the same file later
    if (files.length === 0) return
    setError(null)

    const blobs: Blob[] = []
    let skipped = 0
    for (const file of files) {
      try {
        const blob = await fileToAttachment(file)
        if (blob) blobs.push(blob)
        else skipped++
      } catch {
        skipped++
      }
    }
    if (skipped > 0) setError(`${skipped} file(s) could not be added — only photos and PDFs are supported.`)
    if (blobs.length > 0) onAdd(blobs, files.find((f) => f.type.startsWith('image/')))
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFiles}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple
        className="hidden"
        onChange={handleFiles}
      />
      <div className="grid grid-cols-2 gap-2">
        <ActionButton
          type="button"
          variant="secondary"
          icon={<Camera className="h-4 w-4" />}
          onClick={() => cameraInputRef.current?.click()}
          disabled={disabled}
          className="justify-center py-3 text-sm font-semibold clip-chamfer rounded-none"
        >
          Open Camera
        </ActionButton>
        <ActionButton
          type="button"
          variant="secondary"
          icon={<FolderOpen className="h-4 w-4" />}
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          className="justify-center py-3 text-sm font-semibold clip-chamfer rounded-none"
        >
          Photos / PDFs
        </ActionButton>
      </div>
      <p className="text-xs text-gray-500">
        {hint ?? 'Attach as many photos or PDFs as you need. Everything stays on this device.'}
      </p>

      {error && (
        <p className="border border-accent-amber/30 bg-accent-amber/10 px-3 py-2 text-xs text-accent-amber" role="alert">
          {error}
        </p>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {attachments.map((blob, index) => (
            <div key={index} className="relative h-24 w-24">
              {isPdf(blob) ? (
                <div className="flex h-24 w-24 flex-col items-center justify-center gap-1 border border-vault bg-[color:var(--bg-surface)] text-gray-300 clip-chamfer-sm">
                  <FileText className="h-7 w-7" />
                  <span className="font-mono text-[10px]">PDF</span>
                </div>
              ) : (
                urls[index] && (
                  <img src={urls[index]} alt={`Attachment ${index + 1}`} className="h-24 w-24 border border-vault object-cover clip-chamfer-sm" />
                )
              )}
              <span className="absolute bottom-1 left-1 rounded-full border border-vault bg-vault-base/90 px-1.5 py-0.5 font-mono text-[9px] text-accent-mint">
                {formatKb(blob.size)}
              </span>
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={`Remove attachment ${index + 1}`}
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-vault bg-vault-base text-gray-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
