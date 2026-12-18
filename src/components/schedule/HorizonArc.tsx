import { useRef } from 'react'
import { HORIZONS, segmentForAngle, type HorizonId } from '../../utils/horizons'

interface Props {
  active: HorizonId
  counts: Record<HorizonId, number>
  /** Date window of the active horizon, e.g. "Nov 26 – Dec 25". */
  hubWindow: string
  /** Medallion total, already formatted (and masked by the eye toggle) by the caller; empty when there is none. */
  hubTotal: string
  hubCount: number
  hubLabel: string
  onSelect: (id: HorizonId) => void
}

const CX = 160
const CY = 145
const R_OUT = 138
const R_IN = 88
const GAP = 1.4 // degrees between sectors

/** Sector label lines. Always horizontal; the longer ones wrap onto two lines so they fit inside the sector. */
const LABEL_LINES: Record<HorizonId, string[]> = {
  overdue: ['OVERDUE'],
  current: ['CURRENT', 'CYCLE'],
  next: ['NEXT', 'CYCLE'],
  year: ['THIS YEAR'],
}

const rad = (deg: number) => (deg * Math.PI) / 180
const pt = (r: number, deg: number) => [CX + r * Math.cos(rad(deg)), CY - r * Math.sin(rad(deg))] as const

function wedge(from: number, to: number): string {
  const [x1, y1] = pt(R_OUT, from)
  const [x2, y2] = pt(R_OUT, to)
  const [x3, y3] = pt(R_IN, to)
  const [x4, y4] = pt(R_IN, from)
  return `M ${x1} ${y1} A ${R_OUT} ${R_OUT} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${R_IN} ${R_IN} 0 0 0 ${x4} ${y4} Z`
}

/** Style of one sector (theme variables, see index.css): smoked glass, red-tinted overdue, champagne gold when selected. */
function sectorStyle(id: HorizonId, isActive: boolean, count: number) {
  if (isActive) return { fill: 'var(--dial-on-fill)', stroke: 'var(--dial-on-stroke)', width: 1.5, label: 'var(--dial-on-label)', count: 'var(--dial-on-count)' }
  if (id === 'overdue' && count > 0) return { fill: 'var(--dial-od-fill)', stroke: 'var(--dial-od-stroke)', width: 1, label: 'var(--dial-od-text)', count: 'var(--dial-od-text)' }
  return { fill: 'var(--dial-in-fill)', stroke: 'var(--dial-in-stroke)', width: 1, label: 'var(--dial-in-label)', count: 'var(--dial-in-count)' }
}

/**
 * Obsidian watch-bezel dial: four smoked-glass sectors, fine radial ticks, a recessed medallion in the middle.
 * Tap a sector or drag across the arc; every change ticks the haptic motor.
 */
export function HorizonArc({ active, counts, hubWindow, hubTotal, hubCount, hubLabel, onSelect }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)
  const last = useRef<HorizonId>(active)
  last.current = active

  const pick = (id: HorizonId) => {
    if (last.current === id) return
    last.current = id
    navigator.vibrate?.(8)
    onSelect(id)
  }

  const fromPointer = (clientX: number, clientY: number) => {
    const box = svg.current?.getBoundingClientRect()
    if (!box) return
    const scale = 320 / box.width // the SVG scales uniformly
    const dx = (clientX - box.left) * scale - CX
    const dy = CY - (clientY - box.top) * scale
    // A tap on the medallion is not a selection; a drag that wanders into it keeps its sector.
    if (!dragging.current && Math.hypot(dx, dy) < R_IN - 6) return
    const angle = dy <= 0 ? (dx < 0 ? 180 : 0) : (Math.atan2(dy, dx) * 180) / Math.PI
    pick(HORIZONS[segmentForAngle(angle)].id)
  }

  // "Nov 26 – Dec 25 • ₹4,31,801" on one line when it fits the medallion, otherwise window and total on two.
  const joined = hubTotal ? `${hubWindow} • ${hubTotal}` : hubWindow
  const sub = joined.length <= 27 ? [joined] : [hubWindow, hubTotal].filter(Boolean)

  const activeIndex = Math.max(0, HORIZONS.findIndex((h) => h.id === active))
  const orb = pt(R_OUT, 180 - (activeIndex + 0.5) * 45)

  const onKey = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    pick(HORIZONS[Math.min(HORIZONS.length - 1, Math.max(0, activeIndex + step))].id)
  }

  // Medallion rim: the top half of the circle, in champagne gold.
  const [rx1, ry1] = pt(R_IN - 8, 180)
  const [rx2, ry2] = pt(R_IN - 8, 0)

  return (
    <div className="relative mx-auto w-full max-w-[380px] select-none" style={{ background: 'radial-gradient(70% 80% at 50% 100%, var(--dial-glow) 0%, transparent 70%)' }}>
      <svg
        ref={svg}
        viewBox="0 0 320 152"
        role="slider"
        tabIndex={0}
        aria-label="Schedule time window"
        aria-valuemin={0}
        aria-valuemax={HORIZONS.length - 1}
        aria-valuenow={activeIndex}
        aria-valuetext={hubLabel}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = false
          fromPointer(e.clientX, e.clientY)
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX, e.clientY)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        className="block h-auto w-full touch-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--accent-gold)]"
      >
        <defs>
          <radialGradient id="kosh-medallion" cx="0.5" cy="0" r="1">
            <stop offset="0%" style={{ stopColor: 'var(--dial-med-from)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--dial-med-to)' }} />
          </radialGradient>
          <filter id="kosh-orb-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {HORIZONS.map((h, i) => {
          const start = 180 - i * 45
          const isActive = h.id === active
          const s = sectorStyle(h.id, isActive, counts[h.id])
          const [lx, ly] = pt((R_OUT + R_IN) / 2, start - 22.5)
          const lines = LABEL_LINES[h.id]
          // Block of label lines + count, centred on the sector's mid-point.
          const top = ly - ((lines.length * 11 + 20) / 2) + 9
          return (
            <g key={h.id}>
              <path d={wedge(start - GAP / 2, start - 45 + GAP / 2)} style={{ fill: s.fill, stroke: s.stroke }} strokeWidth={s.width} />
              {Array.from({ length: 8 }, (_, t) => {
                const a = start - 5 * (t + 1)
                const [x1, y1] = pt(R_IN + 3, a)
                const [x2, y2] = pt(R_IN + 10, a)
                return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: isActive ? 'var(--dial-tick-on)' : 'var(--dial-tick)' }} strokeWidth={1} strokeLinecap="round" pointerEvents="none" />
              })}
              <text textAnchor="middle" fontSize="10" fontWeight="600" letterSpacing="0.6" style={{ fill: s.label }} pointerEvents="none">
                {lines.map((line, n) => (
                  <tspan key={line} x={lx} y={top + n * 11}>
                    {line}
                  </tspan>
                ))}
              </text>
              <text x={lx} y={top + lines.length * 11 + 14} textAnchor="middle" fontSize="17" fontWeight="700" style={{ fill: s.count, fontVariantNumeric: 'tabular-nums' }} pointerEvents="none">
                {counts[h.id]}
              </text>
            </g>
          )
        })}

        {/* Glowing indicator orb on the active sector's outer rim. */}
        <circle cx={orb[0]} cy={orb[1]} r={5} style={{ fill: 'var(--dial-orb)' }} filter="url(#kosh-orb-glow)" pointerEvents="none" />

        {/* Recessed medallion. */}
        <circle cx={CX} cy={CY} r={R_IN - 8} fill="url(#kosh-medallion)" pointerEvents="none" />
        <path d={`M ${rx1} ${ry1} A ${R_IN - 8} ${R_IN - 8} 0 0 1 ${rx2} ${ry2}`} fill="none" style={{ stroke: 'var(--dial-med-rim)' }} strokeWidth={1} pointerEvents="none" />
        <text x={CX} y={CY - 54} textAnchor="middle" fontSize="10" fontWeight="600" letterSpacing="1.2" style={{ fill: 'var(--dial-hub-title)' }} pointerEvents="none">
          {hubLabel}
        </text>
        <text x={CX} y={CY - 27} textAnchor="middle" fontSize="26" fontWeight="700" style={{ fill: 'var(--dial-hub-count)', fontVariantNumeric: 'tabular-nums' }} pointerEvents="none">
          {hubCount}
        </text>
        <text textAnchor="middle" fontSize="11" style={{ fill: 'var(--dial-hub-sub)', fontVariantNumeric: 'tabular-nums' }} pointerEvents="none">
          {sub.map((line, n) => (
            <tspan key={n} x={CX} y={CY - 10 + n * 12}>
              {line}
            </tspan>
          ))}
        </text>
      </svg>
    </div>
  )
}
