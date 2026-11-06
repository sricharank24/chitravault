import { useState } from 'react'
import type { RefObject } from 'react'

/**
 * Shared "disintegrate / reconstruct" effect for Household Radar rows — a
 * tactical, angular shard tear across the row's own footprint, not a
 * colorful radial burst. Used by both cadence and document rows so the two
 * item kinds animate identically.
 */

export const SHARD_DURATION_MS = 250
const GLITCH_DURATION_MS = 120

// Zinc / muted amber / phosphor green only — no cyan, no rainbow confetti.
const TACTICAL_SHARD_COLORS = ['#71717a', '#a1a1aa', '#52525b', '#f59e0b', '#22c55e']

export interface Shard {
  id: number
  originX: number
  originY: number
  dx: number
  dy: number
  rotation: number
  width: number
  height: number
  color: string
}

/** Shards bias toward the horizontal axis — a tear across the row, not a radial burst. */
function createShards(width: number, height: number): Shard[] {
  const count = 30 + Math.floor(Math.random() * 11) // 30–40
  return Array.from({ length: count }, (_, i) => {
    const goingRight = Math.random() > 0.5
    const baseAngle = goingRight ? 0 : Math.PI
    const angle = baseAngle + (Math.random() - 0.5) * (Math.PI / 4) // ±22.5°
    const distance = 24 + Math.random() * 56

    return {
      id: i,
      originX: Math.random() * width,
      originY: Math.random() * height,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.3, // flatten vertical drift — stay on the row axis
      rotation: (Math.random() - 0.5) * 50,
      width: 2 + Math.random() * 3,
      height: 1 + Math.random(),
      color: TACTICAL_SHARD_COLORS[i % TACTICAL_SHARD_COLORS.length],
    }
  })
}

export function useRowBurst(rowRef: RefObject<HTMLDivElement | null>) {
  const [shards, setShards] = useState<Shard[]>([])
  const [direction, setDirection] = useState<'out' | 'in'>('out')
  const [isTriggered, setIsTriggered] = useState(false)
  const [isGlitching, setIsGlitching] = useState(false)

  const burst = (dir: 'out' | 'in', onSettled: () => void | Promise<void>) => {
    const rect = rowRef.current?.getBoundingClientRect()
    const width = rect?.width ?? 300
    const height = rect?.height ?? 40

    setDirection(dir)
    setShards(createShards(width, height))
    setIsTriggered(false)
    requestAnimationFrame(() => setIsTriggered(true))

    if (dir === 'out') {
      setIsGlitching(true)
      setTimeout(() => setIsGlitching(false), GLITCH_DURATION_MS)
    }

    // Delay the underlying write until the burst finishes so the row isn't
    // yanked into the other section mid-animation by a live query.
    setTimeout(() => {
      setShards([])
      void onSettled()
    }, SHARD_DURATION_MS)
  }

  return { shards, direction, isTriggered, isGlitching, burst }
}

interface RowBurstOverlayProps {
  shards: Shard[]
  direction: 'out' | 'in'
  isTriggered: boolean
}

export function RowBurstOverlay({ shards, direction, isTriggered }: RowBurstOverlayProps) {
  if (shards.length === 0) return null

  return (
    <div className="pointer-events-none absolute inset-0">
      {shards.map((shard) => {
        const centered = `translate(${shard.originX}px, ${shard.originY}px) rotate(0deg)`
        const torn = `translate(${shard.originX + shard.dx}px, ${shard.originY + shard.dy}px) rotate(${shard.rotation}deg)`
        const pre = direction === 'out' ? centered : torn
        const post = direction === 'out' ? torn : centered
        return (
          <span
            key={shard.id}
            className="absolute left-0 top-0"
            style={{
              width: `${shard.width}px`,
              height: `${shard.height}px`,
              backgroundColor: shard.color,
              transitionProperty: 'transform, opacity',
              transitionDuration: `${SHARD_DURATION_MS}ms`,
              transitionTimingFunction: 'ease-out',
              transform: isTriggered ? post : pre,
              opacity: isTriggered ? 0 : 1,
            }}
          />
        )
      })}
    </div>
  )
}

/** The 120ms mechanical recoil + horizontal scanline flicker, shown only while a row is being checked off. */
export function RowGlitchScanline() {
  return (
    <span className="animate-scanline-flicker pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-accent-amber" />
  )
}
