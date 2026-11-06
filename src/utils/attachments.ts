import { useEffect, useState } from 'react'
import type { VaultDocument } from '../db'
import { compressImageToWebP } from './imageCompressor'

export const ATTACHMENT_ACCEPT = 'image/*,application/pdf'
const PDF_MIME = 'application/pdf'

export function isPdf(blob: Blob): boolean {
  return blob.type === PDF_MIME
}

function isPdfFile(file: File): boolean {
  return file.type === PDF_MIME || (!file.type && file.name.toLowerCase().endsWith('.pdf'))
}

/** Every attachment on a record, including the legacy single `imageBlob`. */
export function getAttachments(doc: Pick<VaultDocument, 'attachments' | 'imageBlob'>): Blob[] {
  return doc.attachments ?? (doc.imageBlob ? [doc.imageBlob] : [])
}

/** PDFs are stored untouched as `application/pdf` Blobs; images are compressed to WebP. Returns null for unsupported types. */
export async function fileToAttachment(file: File): Promise<Blob | null> {
  if (isPdfFile(file)) return new Blob([file], { type: PDF_MIME })
  if (file.type.startsWith('image/')) return (await compressImageToWebP(file)).blob
  return null
}

/** Object URLs for a list of blobs, revoked automatically when the list changes or the component unmounts. */
export function useObjectUrls(blobs: Blob[]): string[] {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const created = blobs.map((blob) => URL.createObjectURL(blob))
    setUrls(created)
    return () => created.forEach((url) => URL.revokeObjectURL(url))
  }, [blobs])
  return urls
}
