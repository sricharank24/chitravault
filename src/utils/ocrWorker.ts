import * as Tesseract from 'tesseract.js'
import { extractAadhaar, extractPan, extractVehicleRc } from './idParsers'
import type { VehicleRcFields } from './idParsers'

/**
 * On-device OCR plumbing. Tesseract.js already runs the engine in its own Web Worker, so recognition never
 * blocks the UI thread. Everything it needs — the worker script, the WASM core and the English model — is
 * served from this app's own origin (public/tesseract, copied by scripts/copy-ocr-assets.mjs); nothing is
 * fetched from a CDN, which is also what lets scanning work offline.
 */

/** Longest edge (px) of the image handed to Tesseract; also the storage size for attachments (see imageCompressor). */
export const MAX_EDGE = 1600
/** The idle worker holds ~100MB of WASM memory, so it is released shortly after the last scan. */
const IDLE_TERMINATE_MS = 30_000
const SCANNABLE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export type OcrProgress = (progress: number, status: string) => void

export const isScannableImage = (file: Blob) => SCANNABLE_TYPES.includes(file.type)

// Probe for WebAssembly SIMD support (the standard minimal module from wasm-feature-detect).
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])
const hasSimd = () => typeof WebAssembly === 'object' && WebAssembly.validate(SIMD_PROBE)

function assetUrl(file: string): string {
  // Absolute: the worker is started from a blob URL, where relative paths don't resolve.
  return new URL(`${import.meta.env.BASE_URL}tesseract/${file}`, window.location.href).href
}

/** Worker options that point every download at this app's own files. */
export function localOcrOptions(logger?: (message: { progress: number; status: string }) => void) {
  return {
    workerPath: assetUrl('worker.min.js'),
    corePath: assetUrl(hasSimd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'),
    langPath: assetUrl('').replace(/\/$/, ''),
    gzip: true,
    logger,
  }
}

/** A one-off local worker; the caller must terminate it. */
export function createLocalOcrWorker(onProgress?: OcrProgress) {
  return Tesseract.createWorker('eng', undefined, localOcrOptions((m) => onProgress?.(m.progress, m.status)))
}

// --- Preprocessing -------------------------------------------------------------

async function decode(image: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      // 'from-image' applies the EXIF rotation phone cameras record, so a portrait shot isn't read sideways.
      return await createImageBitmap(image, { imageOrientation: 'from-image' })
    } catch {
      // Fall through to the <img> decoder.
    }
  }
  const url = URL.createObjectURL(image)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Downscales to at most 1600px on the long edge, converts to grayscale and stretches the contrast so the
 * text separates from glossy / unevenly lit cards. Tesseract does its own binarisation, so a hard
 * threshold is deliberately not applied (it tends to erase faint digits on shadowed photos).
 */
export async function preprocessForOcr(image: Blob): Promise<Blob> {
  const source = await decode(image)
  const width = 'naturalWidth' in source ? source.naturalWidth : source.width
  const height = 'naturalHeight' in source ? source.naturalHeight : source.height
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.drawImage(source, 0, 0, w, h)
  if ('close' in source) source.close()
  return enhanceCanvasForOcr(canvas)
}

/**
 * Grayscale + contrast-stretch a canvas in place and encode it as PNG for Tesseract. Exported so a
 * rasterized PDF page (drawn onto a canvas by a PDF renderer, if one is added) can take the same path.
 */
export function enhanceCanvasForOcr(canvas: HTMLCanvasElement): Promise<Blob> {
  const w = canvas.width
  const h = canvas.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return Promise.reject(new Error('Canvas unavailable'))
  const frame = ctx.getImageData(0, 0, w, h)
  const px = frame.data
  const histogram = new Uint32Array(256)
  for (let i = 0; i < px.length; i += 4) {
    const gray = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])
    px[i] = px[i + 1] = px[i + 2] = gray
    histogram[gray]++
  }
  // Stretch between the 1st and 99th percentile of brightness.
  const total = w * h
  const percentile = (fraction: number, from: 0 | 255) => {
    const step = from === 0 ? 1 : -1
    let seen = 0
    for (let level = from; level >= 0 && level <= 255; level += step) {
      seen += histogram[level]
      if (seen >= total * fraction) return level
    }
    return 255 - from
  }
  const low = percentile(0.01, 0)
  const high = percentile(0.01, 255)
  if (high - low > 16) {
    const span = high - low
    for (let i = 0; i < px.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.round(((px[i] - low) * 255) / span)))
      px[i] = px[i + 1] = px[i + 2] = v
    }
  }
  ctx.putImageData(frame, 0, 0)

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))), 'image/png'))
}

// --- Shared worker lifecycle -----------------------------------------------------

let workerPromise: Promise<Tesseract.Worker> | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let activeScans = 0
let progressListener: OcrProgress | null = null
let queue: Promise<unknown> = Promise.resolve()

function getWorker(): Promise<Tesseract.Worker> {
  workerPromise ??= createLocalOcrWorker((p, s) => progressListener?.(p, s)).catch((error) => {
    workerPromise = null // let the next scan retry instead of caching the failure
    throw error
  })
  return workerPromise
}

/** Terminates the shared worker (unless a scan is running). Safe to call at any time, e.g. when the drawer closes. */
export function disposeOcrWorker(): void {
  clearTimeout(idleTimer)
  if (activeScans > 0 || !workerPromise) return
  const pending = workerPromise
  workerPromise = null
  void pending.then((worker) => worker.terminate()).catch(() => undefined)
}

export interface IdScanResult {
  /** `XXXX XXXX XXXX`, checksum-verified. */
  aadhaar: string | null
  /** `ABCDE1234F`. */
  pan: string | null
  /** Vehicle RC fields (registration number, chassis, fuel, validity); each null when not found. */
  rc: VehicleRcFields
  rawText: string
}

/**
 * Reads an ID photo locally and returns any verified Aadhaar / PAN number in it. Scans run one at a time
 * on a single shared worker, which is released after 30 idle seconds.
 */
export function scanIdImage(image: Blob, onProgress?: OcrProgress): Promise<IdScanResult> {
  const run = async (): Promise<IdScanResult> => {
    activeScans++
    clearTimeout(idleTimer)
    progressListener = onProgress ?? null
    try {
      const prepared = await preprocessForOcr(image).catch(() => image) // an undecodable image still gets a raw attempt
      const worker = await getWorker()
      const { data } = await worker.recognize(prepared)
      const rawText = data.text ?? ''
      return { aadhaar: extractAadhaar(rawText), pan: extractPan(rawText), rc: extractVehicleRc(rawText), rawText }
    } finally {
      progressListener = null
      activeScans--
      idleTimer = setTimeout(disposeOcrWorker, IDLE_TERMINATE_MS)
    }
  }
  const result = queue.then(run, run)
  queue = result.catch(() => undefined)
  return result
}
