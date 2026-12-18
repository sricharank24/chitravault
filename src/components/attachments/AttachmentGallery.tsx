import { useMemo, useState } from 'react'
import { FileText, X } from 'lucide-react'
import { isPdf, useObjectUrls } from '../../utils/attachments'
import { useBackLayer } from '../../utils/backNavigation';

interface AttachmentGalleryProps {
  attachments: Blob[]
  title: string
}

/** Thumbnail strip for a record's attachments. Images open in a lightbox; PDFs open in an embedded viewer. */
export function AttachmentGallery({ attachments, title }: AttachmentGalleryProps) {
  const blobs = useMemo(() => attachments, [attachments])
  const urls = useObjectUrls(blobs)
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  useBackLayer(openIndex !== null, () => setOpenIndex(null))

  if (blobs.length === 0) return null

  const openBlob = openIndex !== null ? blobs[openIndex] : undefined
  const openUrl = openIndex !== null ? urls[openIndex] : undefined

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {blobs.map((blob, index) => (
          <button
            key={index}
            type="button"
            onClick={() => setOpenIndex(index)}
            aria-label={`View ${isPdf(blob) ? 'PDF' : 'photo'} ${index + 1} of ${title}`}
            className="h-28 w-28 shrink-0 overflow-hidden border border-vault clip-chamfer-sm"
          >
            {isPdf(blob) ? (
              <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[color:var(--bg-surface)] text-gray-300">
                <FileText className="h-8 w-8" />
                <span className="font-mono text-xs">PDF {index + 1}</span>
              </span>
            ) : (
              urls[index] && <img src={urls[index]} alt={`Scanned copy ${index + 1} of ${title}`} className="h-full w-full object-cover" />
            )}
          </button>
        ))}
      </div>

      {openBlob && openUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setOpenIndex(null)}
        >
          <button
            type="button"
            onClick={() => setOpenIndex(null)}
            aria-label="Close preview"
            className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          {isPdf(openBlob) ? (
            <object
              data={openUrl}
              type="application/pdf"
              className="h-full w-full max-w-3xl" style={{ background: '#fff' }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="p-4 text-sm text-black" onClick={(e) => e.stopPropagation()}>
                This browser can't display PDFs inline.{' '}
                <a href={openUrl} download={`${title}.pdf`} className="underline">
                  Download the PDF
                </a>
              </p>
            </object>
          ) : (
            <img
              src={openUrl}
              alt={`Scanned copy of ${title}`}
              className="max-h-full max-w-full rounded-lg object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>
      )}
    </>
  )
}
