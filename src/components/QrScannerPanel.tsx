import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import jsQR from 'jsqr'
import { Upload, X } from 'lucide-react'
import { useBackLayer } from '../utils/backNavigation'

interface QrScannerPanelProps {
  onResult: (data: string) => void
  onClose: () => void
  title?: string
}

// Minimal typing for the native BarcodeDetector (not in lib.dom for every TS version).
interface NativeBarcodeDetector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>
}
type NativeBarcodeDetectorCtor = new (options?: { formats?: string[] }) => NativeBarcodeDetector

/** The browser's own QR detector when it has one (fast, on-device); jsQR covers everything else. */
function createNativeDetector(): NativeBarcodeDetector | null {
  const Ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector
  try {
    return Ctor ? new Ctor({ formats: ['qr_code'] }) : null
  } catch {
    return null
  }
}

/** Decodes whatever QR code is present in a single ImageData frame, or null if none is found. */
function decodeImageData(imageData: ImageData): string | null {
  return jsQR(imageData.data, imageData.width, imageData.height)?.data ?? null
}

/** Camera-based QR scanner with an image-upload fallback — both paths decode via the same jsQR routine, so behavior is identical regardless of browser camera support. */
export function QrScannerPanel({ onResult, onClose, title = 'Scan Recovery QR' }: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const frameRef = useRef<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  useBackLayer(true, onClose)

  useEffect(() => {
    let isActive = true
    const native = createNativeDetector()

    async function tick() {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (native && video && video.readyState === video.HAVE_ENOUGH_DATA) {
        try {
          const found = (await native.detect(video))[0]?.rawValue
          if (found && isActive) {
            onResult(found)
            return
          }
        } catch {
          // Detector failed on this frame: fall through to jsQR below.
        }
      }
      if (!isActive) return
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const data = decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height))
          if (data) {
            onResult(data)
            return
          }
        }
      }
      frameRef.current = requestAnimationFrame(() => void tick())
    }

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!isActive) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }
        void tick()
      } catch {
        setError('Camera unavailable — use "Upload QR Image" below instead.')
      }
    }

    start()

    return () => {
      isActive = false
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [onResult])

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.drawImage(bitmap, 0, 0)
      const data = decodeImageData(ctx.getImageData(0, 0, canvas.width, canvas.height))
      if (data) {
        onResult(data)
      } else {
        setError('No QR code found in that image.')
      }
    } catch {
      setError('Could not read that image.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95">
      <div className="flex items-center justify-between border-b border-vault bg-vault-base px-4 py-3">
        <span className="text-sm font-semibold text-gray-100">{title}</span>
        <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-100">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden bg-black">
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
        <canvas ref={canvasRef} className="hidden" />
      </div>

      <div className="flex flex-col gap-2 border-t border-vault bg-vault-base px-4 py-3">
        {error && <p className="text-left text-xs text-accent-amber">{error}</p>}
        <label className="flex w-full cursor-pointer items-center justify-center gap-2 clip-chamfer rounded-none border border-vault bg-vault-card py-2.5 text-sm font-medium text-gray-200 hover:border-accent-cyan/40">
          <Upload className="h-4 w-4" />
          Upload QR Image
          <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
        </label>
      </div>
    </div>
  )
}
