import { useRef } from 'react'
import { HORIZONS, segmentForAngle, type HorizonId } from '../../utils/horizons'

interface Props {
  /** Selected horizon, or null while the "Beyond 365d" pill is showing. */
  active: HorizonId | null
  counts: Record<HorizonId, number>
  /** Hub text: the active horizon's total, already formatted (and masked) by the caller. */
  hubTotal: string
  hubCount: number
  hubLabel: string
  onSelect: (id: HorizonId) => void
}

const CX = 160
const CY = 150
const R_OUT = 140
const R_IN = 92
const GAP = 1.6 // degrees of breathing room between segments

const COLORS: Record<HorizonId, { on: string; off: string }> = {
  overdue: { on: '#F43F5E', off: '#3a1620' },
  d30: { on: '#F59E0B', off: '#33250c' },
  d90: { on: '#E2B866', off: '#2d2615' },
  d365: { on: '#7DD3E8', off: '#13262c' },
}

const rad = (deg: number) => (deg * Math.PI) / 180
const pt = (r: number, deg: number) => [CX + r * Math.cos(rad(deg)), CY - r * Math.sin(rad(deg))] as const

/** Annular wedge between two angles (degrees, 180 = left). */
function wedge(from: number, to: number): string {
  const [x1, y1] = pt(R_OUT, from)
  const [x2, y2] = pt(R_OUT, to)
  const [x3, y3] = pt(R_IN, to)
  const [x4, y4] = pt(R_IN, from)
  return `M ${x1} ${y1} A ${R_OUT} ${R_OUT} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${R_IN} ${R_IN} 0 0 0 ${x4} ${y4} Z`
}

/** Interactive semicircular dial: tap a segment or drag across the arc; each change ticks the haptic motor. */
export function HorizonArc({ active, counts, hubTotal, hubCount, hubLabel, onSelect }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)
  const last = useRef<HorizonId | null>(active)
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
    // Client pixels -> viewBox units (the SVG scales uniformly).
    const scale = 320 / box.width
    const dx = (clientX - box.left) * scale - CX
    const dy = CY - (clientY - box.top) * scale
    const angle = dy <= 0 ? (dx < 0 ? 180 : 0) : (Math.atan2(dy, dx) * 180) / Math.PI
    pick(HORIZONS[segmentForAngle(angle)].id)
  }

  const activeIndex = HORIZONS.findIndex((h) => h.id === active)
  const knobAngle = activeIndex < 0 ? null : 180 - (activeIndex + 0.5) * 45

  const onKey = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    event.preventDefault()
    pick(HORIZONS[Math.min(HORIZONS.length - 1, Math.max(0, (activeIndex < 0 ? 0 : activeIndex) + step))].id)
  }

  return (
    <div className="relative mx-auto w-full max-w-[360px] select-none">
      <svg
        ref={svg}
        viewBox="0 0 320 170"
        role="slider"
        tabIndex={0}
        aria-label="Vault horizon"
        aria-valuemin={0}
        aria-valuemax={HORIZONS.length - 1}
        aria-valuenow={Math.max(0, activeIndex)}
        aria-valuetext={hubLabel}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          fromPointer(e.clientX, e.clientY)
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX, e.clientY)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        className="block h-auto w-full touch-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E2B866]"
      >
        {HORIZONS.map((h, i) => {
          const from = 180 - i * 45 - GAP / 2
          const to = 180 - (i + 1) * 45 + GAP / 2
          const isOn = h.id === active
          const [lx, ly] = pt((R_OUT + R_IN) / 2, 180 - (i + 0.5) * 45)
          return (
            <g key={h.id}>
              <path d={wedge(from, to)} fill={isOn ? COLORS[h.id].on : COLORS[h.id].off} stroke={isOn ? COLORS[h.id].on : 'rgba(255,255,255,0.08)'} strokeWidth={1} opacity={isOn ? 1 : 0.9} />
              <text x={lx} y={ly - 2} textAnchor="middle" fontSize="8.5" fontWeight="700" letterSpacing="0.8" fill={isOn ? '#08090D' : '#a1a1aa'} pointerEvents="none">
                {h.short}
              </text>
              <text x={lx} y={ly + 11} textAnchor="middle" fontSize="12" fontWeight="800" fill={isOn ? '#08090D' : '#e4e4e7'} pointerEvents="none">
                {counts[h.id]}
              </text>
            </g>
          )
        })}
        {knobAngle !== null && (() => {
          const [tx, ty] = pt(R_OUT + 8, knobAngle)
          const [ux, uy] = pt(R_OUT - 4, knobAngle)
          return <path d={`M ${tx} ${ty} L ${ux - 5} ${uy} L ${ux + 5} ${uy} Z`} fill="#F2D28B" />
        })()}
      </svg>
      {/* Hub */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center pb-1 text-center">
        <span className="micro-label text-zinc-500">{hubLabel}</span>
        <span className="font-mono text-2xl font-bold leading-tight text-zinc-50">{hubCount}</span>
        <span className="font-mono text-xs text-[#E2B866]">{hubTotal}</span>
      </div>
    </div>
  )
}
