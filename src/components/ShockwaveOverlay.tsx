import { useEffect, useRef, useState } from 'react'

const DURATION_MS = 650
const COLORS = ['#34d399', '#22d3ee', '#6ee7b7', '#67e8f9']

interface Particle {
  angle: number
  speed: number
  size: number
  color: string
}

function Shockwave({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return onDone()

    const dpr = window.devicePixelRatio || 1
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    const maxRadius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * 0.55
    const particles: Particle[] = Array.from({ length: 30 + Math.floor(Math.random() * 11) }, () => ({
      angle: Math.random() * Math.PI * 2,
      speed: 0.55 + Math.random() * 0.45,
      size: 1.5 + Math.random() * 2.5,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    }))

    const start = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const t = Math.min((now - start) / DURATION_MS, 1)
      const eased = 1 - (1 - t) ** 3 // ease-out: fast burst, soft finish
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'

      ctx.shadowBlur = 18
      ctx.shadowColor = '#34d399'
      ctx.strokeStyle = `rgba(52, 211, 153, ${0.9 * (1 - t)})`
      ctx.lineWidth = 3 * (1 - t) + 0.5
      ctx.beginPath()
      ctx.arc(x, y, eased * maxRadius, 0, Math.PI * 2)
      ctx.stroke()

      ctx.shadowColor = '#22d3ee'
      ctx.strokeStyle = `rgba(34, 211, 238, ${0.5 * (1 - t)})`
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, eased * maxRadius * 0.72, 0, Math.PI * 2)
      ctx.stroke()

      for (const p of particles) {
        const distance = eased * maxRadius * p.speed
        ctx.shadowColor = p.color
        ctx.fillStyle = p.color
        ctx.globalAlpha = 1 - t
        ctx.fillRect(x + Math.cos(p.angle) * distance, y + Math.sin(p.angle) * distance, p.size, p.size)
      }
      ctx.globalAlpha = 1

      if (t < 1) frame = requestAnimationFrame(draw)
      else onDone()
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
    // The animation is seeded once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <canvas ref={canvasRef} className="h-full w-full" />
}

/**
 * A full-screen, click-through emerald/cyan shockwave ring with glowing data
 * shards. `fire` mounts it at a point (defaults to screen centre) and it
 * unmounts itself when the 650ms animation ends. Skipped entirely for users
 * who prefer reduced motion.
 */
export function useShockwave() {
  const [wave, setWave] = useState<{ key: number; x: number; y: number } | null>(null)

  const fire = (origin?: { x: number; y: number }) => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    setWave({ key: Date.now(), x: origin?.x ?? window.innerWidth / 2, y: origin?.y ?? window.innerHeight / 2 })
  }

  const overlay = wave && (
    <div className="pointer-events-none fixed inset-0 z-[9999]" aria-hidden="true">
      <Shockwave key={wave.key} x={wave.x} y={wave.y} onDone={() => setWave(null)} />
    </div>
  )

  return { fire, overlay }
}
