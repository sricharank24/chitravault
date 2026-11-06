/**
 * Downscales and re-encodes an image entirely in-browser via an off-screen
 * <canvas> — no network round-trip, no server. Keeps the vault's "air-gapped"
 * guarantee: raw high-res captures never need to leave the device or even
 * touch disk before being compressed.
 */

export interface CompressionOptions {
  maxWidth?: number
  maxHeight?: number
  quality?: number
}

export interface CompressedImage {
  /** A Blob, not base64 — matches the `imageBlob?: Blob` field documents are stored under. */
  blob: Blob
  mimeType: string
  sizeBytes: number
}

const DEFAULT_MAX_WIDTH = 1600
const DEFAULT_MAX_HEIGHT = 1600
const DEFAULT_QUALITY = 0.75
const OUTPUT_MIME_TYPE = 'image/webp'

export async function compressImageToWebP(
  file: File,
  options: CompressionOptions = {}
): Promise<CompressedImage> {
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH
  const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT
  const quality = options.quality ?? DEFAULT_QUALITY

  const dataUrl = await readFileAsDataUrl(file)
  const image = await loadImage(dataUrl)

  const { width, height } = scaleToFit(image.naturalWidth, image.naturalHeight, maxWidth, maxHeight)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable')
  ctx.drawImage(image, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, OUTPUT_MIME_TYPE, quality))
  if (!blob) throw new Error('Failed to encode image as WebP')

  return { blob, mimeType: OUTPUT_MIME_TYPE, sizeBytes: blob.size }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to decode image'))
    image.src = src
  })
}

function scaleToFit(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  const ratio = Math.min(maxWidth / width, maxHeight / height, 1)
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) }
}

