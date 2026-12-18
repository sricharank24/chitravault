import { useRef } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Download } from 'lucide-react'

interface Props {
  /** Plain text the QR encodes: readable by any phone camera with no app and no network. */
  text: string
}

const TIPS = ['Lock-Screen Wallpaper', 'Wallet behind Driving Licence', "Helmet / Parent's Bag"]

/** Renders the QR to a lock-screen sized PNG and downloads it. */
async function saveLockScreenImage(svg: SVGSVGElement) {
  const W = 1170, H = 2532
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#0A0C10'
  ctx.fillRect(0, 0, W, H)
  const svgUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('qr'))
      img.src = svgUrl
    })
    const size = 760, x = (W - size) / 2, y = 1000
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x - 40, y - 40, size + 80, size + 80)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, x, y, size, size)
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#F43F5E'
  ctx.font = 'bold 64px sans-serif'
  ctx.fillText('EMERGENCY - SCAN ME', W / 2, 900)
  ctx.fillStyle = '#D4D4D8'
  ctx.font = '40px sans-serif'
  ctx.fillText('Blood group, ICE contact, cashless helpline', W / 2, 1890)
  ctx.fillText('Works offline with any phone camera', W / 2, 1950)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'kosh-emergency-lockscreen.png'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function OfflineEmergencyQrCard({ text }: Props) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <section className="flex flex-col gap-3 card-obsidian p-3">
      <div>
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-rose-400">Offline Emergency QR Card</h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Works if your phone is dead or locked—any phone camera can scan this offline to view your Blood Group, ICE Contact, and Cashless TPA Helpline
        </p>
      </div>
      <div ref={box} className="mx-auto rounded p-3" style={{ background: '#fff' }}>
        <QRCodeSVG value={text} size={200} level="M" />
      </div>
      <button
        type="button"
        onClick={() => {
          const svg = box.current?.querySelector('svg')
          if (svg) void saveLockScreenImage(svg as SVGSVGElement)
        }}
        className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-rose-500 bg-rose-950/30 px-3 font-mono text-xs font-bold uppercase tracking-wider text-rose-300 touch-manipulation"
      >
        <Download className="h-4 w-4" /> Save Lock-Screen Image
      </button>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-zinc-400">
        {TIPS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p className="font-mono text-[10px] text-zinc-500">Anyone who scans it can read this text, so it holds only what responders need.</p>
    </section>
  )
}
