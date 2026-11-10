// Copies the on-device OCR engine (worker, WASM core, English model) into public/tesseract/
// so the app never fetches any of it from a CDN. Runs before dev and build.
import fs from 'node:fs'
import path from 'node:path'

const out = path.resolve('public/tesseract')
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]

fs.mkdirSync(out, { recursive: true })
for (const [from, to] of files) {
  const source = path.resolve(from)
  const target = path.join(out, to)
  if (!fs.existsSync(source)) {
    console.error(`copy-ocr-assets: missing ${from} — run "npm install" first.`)
    process.exit(1)
  }
  const stale = !fs.existsSync(target) || fs.statSync(target).size !== fs.statSync(source).size
  if (stale) fs.copyFileSync(source, target)
}
console.log('✅ OCR assets ready in public/tesseract')
