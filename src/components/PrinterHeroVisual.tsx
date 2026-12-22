import { useEffect, useState } from 'react'

interface PrinterHeroVisualProps {
  compact?: boolean
}

interface PerimeterPoint {
  x: number
  y: number
  coordX: number
  coordY: number
}

// Isometric perimeter path running strictly along the wall centerline of the top face
// (safely outside the inner bore, never crossing the center cavity)
const PERIMETER_VERTICES: PerimeterPoint[] = [
  { x: 140, y: 73.5, coordX: 175, coordY: 215 }, // Top corner
  { x: 175, y: 85.0, coordX: 215, coordY: 175 }, // Right corner
  { x: 140, y: 96.5, coordX: 175, coordY: 135 }, // Front corner
  { x: 105, y: 85.0, coordX: 135, coordY: 175 }, // Left corner
]

function samplePerimeter(tRaw: number): PerimeterPoint {
  const t = ((tRaw % 1) + 1) % 1
  const scaled = t * 4
  const seg = Math.floor(scaled) % 4
  const local = scaled - Math.floor(scaled)
  const a = PERIMETER_VERTICES[seg]
  const b = PERIMETER_VERTICES[(seg + 1) % 4]
  return {
    x: a.x + (b.x - a.x) * local,
    y: a.y + (b.y - a.y) * local,
    coordX: a.coordX + (b.coordX - a.coordX) * local,
    coordY: a.coordY + (b.coordY - a.coordY) * local,
  }
}

interface TelemetryState {
  phase: number
  layer: number
}

const INITIAL_TELEMETRY: TelemetryState = {
  phase: 0.18,
  layer: 72,
}

const LOOP_SECONDS = 4.4
const TRAIL_SEGMENTS = 14
const TRAIL_SPAN = 0.24

export function PrinterHeroVisual({ compact = false }: PrinterHeroVisualProps) {
  const [telemetry, setTelemetry] = useState<TelemetryState>(INITIAL_TELEMETRY)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) return

    let rafId = 0
    const start = performance.now()
    let lastCommit = 0

    const tick = (now: number) => {
      if (now - lastCommit >= 33) {
        lastCommit = now
        const elapsedSec = (now - start) / 1000
        const loops = elapsedSec / LOOP_SECONDS
        const phase = loops % 1
        const layer = 48 + (Math.floor(loops) % 72)
        setTelemetry({ phase, layer })
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  const tip = samplePerimeter(telemetry.phase)
  const progress = telemetry.layer / 120

  // Cooling extrusion trail behind nozzle strictly along perimeter edges
  const trailSteps = Array.from({ length: TRAIL_SEGMENTS }, (_, idx) => {
    const t0 = telemetry.phase - ((idx + 1) / TRAIL_SEGMENTS) * TRAIL_SPAN
    const t1 = telemetry.phase - (idx / TRAIL_SEGMENTS) * TRAIL_SPAN
    const p0 = samplePerimeter(t0)
    const p1 = samplePerimeter(t1)
    const heat = 1 - idx / TRAIL_SEGMENTS // 1 = freshly extruded at nozzle, 0 = cooled to part wall
    return { p0, p1, heat }
  })

  // Synchronize gantry rail Y with current nozzle tip Y so nozzle physically touches the active layer
  const gantryY = tip.y - 38

  return (
    <div
      className="lc-chamber relative select-none overflow-hidden border text-[#f1f0ec]"
      style={{ borderColor: 'var(--lc-chamber-border)', borderRadius: '2px' }}
    >
      {/* Instrument header bar */}
      <div
        className="flex items-center justify-between border-b px-3.5 py-2 font-mono text-[10px] tracking-wider uppercase"
        style={{
          borderColor: 'var(--lc-chamber-border)',
          backgroundColor: 'var(--lc-chamber-surface)',
        }}
      >
        <span className="inline-flex items-center gap-2 text-[#f1f0ec]">
          <span className="h-1.5 w-1.5 bg-[#f04e18]" />
          COREXY-350
        </span>
        <span className="text-[#9b9da3]">0.20mm · 240°C / 70°C</span>
      </div>

      {/* Isometric 3D Printer Chamber */}
      <div className={compact ? 'px-3 py-2.5' : 'px-4 py-4'}>
        <svg
          viewBox="0 0 280 170"
          className={`w-full ${compact ? 'h-32' : 'h-44 sm:h-48'}`}
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="lcPlateGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#23252a" />
              <stop offset="100%" stopColor="#16181c" />
            </linearGradient>
            <linearGradient id="lcPartTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f05a28" />
              <stop offset="100%" stopColor="#cc3d0e" />
            </linearGradient>
            <linearGradient id="lcPartLeft" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b5340a" />
              <stop offset="100%" stopColor="#7c2105" />
            </linearGradient>
            <linearGradient id="lcPartRight" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#df4614" />
              <stop offset="100%" stopColor="#9c2b08" />
            </linearGradient>
          </defs>

          {/* Outer Z-column chassis frame */}
          <path
            d="M36 16 L244 16 L244 122 M36 16 L36 122"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1"
          />
          {/* Rear vertical Z leadscrew guides */}
          <line x1="60" y1="16" x2="60" y2="108" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="2 3" />
          <line x1="220" y1="16" x2="220" y2="108" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="2 3" />

          {/* Heated PEI Build Plate */}
          <polygon
            points="140,88 242,121 140,155 38,121"
            fill="url(#lcPlateGrad)"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="1"
          />
          <polygon
            points="38,121 140,155 140,160 38,126"
            fill="#141518"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="0.8"
          />
          <polygon
            points="140,155 242,121 242,126 140,160"
            fill="#1d1f24"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="0.8"
          />

          {/* Build Plate Coordinate Grid */}
          <g stroke="rgba(255,255,255,0.075)" strokeWidth="0.75">
            <line x1="89" y1="104.5" x2="191" y2="138" />
            <line x1="114.5" y1="96.2" x2="216.5" y2="129.5" />
            <line x1="63.5" y1="112.7" x2="165.5" y2="146.5" />
            <line x1="191" y1="104.5" x2="89" y2="138" />
            <line x1="165.5" y1="96.2" x2="63.5" y2="129.5" />
            <line x1="216.5" y1="112.7" x2="114.5" y2="146.5" />
          </g>

          <text x="42" y="143" fill="#696c73" fontSize="8" fontFamily="JetBrains Mono, monospace">
            X+
          </text>
          <text x="226" y="143" fill="#696c73" fontSize="8" fontFamily="JetBrains Mono, monospace">
            Y+
          </text>

          {/* Grounded 3D Printed Mechanical Housing */}
          <g>
            <polygon points="140,104 190,120 140,136 90,120" fill="rgba(0,0,0,0.55)" />
            <polygon points="94,85 140,100 140,134 94,119" fill="url(#lcPartLeft)" />
            <polygon points="140,100 186,85 186,119 140,134" fill="url(#lcPartRight)" />
            <polygon points="140,70 186,85 140,100 94,85" fill="url(#lcPartTop)" />

            {/* Precision horizontal layer striations */}
            <g stroke="rgba(255,255,255,0.18)" strokeWidth="0.65">
              <polyline points="94,93 140,108 186,93" />
              <polyline points="94,101 140,116 186,101" />
              <polyline points="94,109 140,124 186,109" />
              <polyline points="94,117 140,132 186,117" />
            </g>

            {/* Recessed hollow inner cavity (never crossed by extrusion) */}
            <polygon
              points="140,77 160,83.5 140,90 120,83.5"
              fill="#151618"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="0.8"
            />
            {/* Inner cavity depth edges */}
            <line x1="140" y1="77" x2="140" y2="87" stroke="rgba(255,255,255,0.12)" strokeWidth="0.7" />

            {/* Subtle laid perimeter guide groove */}
            <polygon
              points="140,73.5 175,85 140,96.5 105,85"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="0.7"
            />

            {/* Cooling freshly-extruded molten filament bead along the perimeter */}
            {trailSteps.map((seg, idx) => (
              <line
                key={idx}
                x1={seg.p0.x}
                y1={seg.p0.y}
                x2={seg.p1.x}
                y2={seg.p1.y}
                stroke={seg.heat > 0.6 ? '#ffd2be' : '#ff7b47'}
                strokeWidth={1.6 + seg.heat * 1.1}
                strokeLinecap="round"
                opacity={0.18 + seg.heat * 0.82}
              />
            ))}

            {/* Molten bead directly under nozzle tip */}
            <circle cx={tip.x} cy={tip.y} r="2.1" fill="#ffe1d1" />
          </g>

          {/* Synchronized CoreXY X-Gantry Rails tracking Y */}
          <g transform={`translate(0, ${gantryY - 40})`}>
            <line x1="36" y1="38" x2="244" y2="38" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
            <line x1="36" y1="43" x2="244" y2="43" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
            <rect x="33" y="35" width="5" height="11" fill="#2c2f35" />
            <rect x="242" y="35" width="5" height="11" fill="#2c2f35" />
          </g>

          {/* CoreXY Toolhead Carriage with nozzle tip physically touching (tip.x, tip.y) */}
          <g transform={`translate(${tip.x}, ${tip.y})`}>
            {/* Carriage body (centered at x=0, spanning y=-49 to y=-25) */}
            <rect
              x="-14"
              y="-49"
              width="28"
              height="24"
              rx="1"
              fill="#23252a"
              stroke="rgba(255,255,255,0.42)"
              strokeWidth="1"
            />
            {/* Status bar & part-cooling fan */}
            <rect x="-9" y="-44" width="18" height="3" fill="#f04e18" />
            <circle cx="0" cy="-33" r="4.5" fill="#111214" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
            {/* Silicone sock / heatblock (y=-25 to y=-14) */}
            <rect x="-5" y="-25" width="10" height="7" fill="#4b5563" />
            <rect x="-4" y="-18" width="8" height="6" fill="#9ca3af" />
            {/* Heater cartridge glow accent */}
            <rect x="-4" y="-14" width="8" height="2" fill="#f04e18" />
            {/* Machined brass nozzle touching exact active layer surface at (0, 0) */}
            <polygon points="-3.2,-12 3.2,-12 1.2,-2 -1.2,-2" fill="#d97706" />
            <polygon points="-1.2,-2 1.2,-2 0,0" fill="#fbbf24" />
          </g>
        </svg>
      </div>

      {/* Synchronized Axis Readout Strip */}
      <div
        className="grid grid-cols-4 divide-x border-t font-mono text-[10px]"
        style={{
          borderColor: 'var(--lc-chamber-border)',
          backgroundColor: 'var(--lc-chamber-surface)',
        }}
      >
        <div className="px-2.5 py-2" style={{ borderColor: 'var(--lc-chamber-border)' }}>
          <span className="block text-[9px] text-[#696c73]">X / Y</span>
          <span className="text-[#f1f0ec] tabular-nums">
            {tip.coordX.toFixed(0)}·{tip.coordY.toFixed(0)}
          </span>
        </div>
        <div className="px-2.5 py-2" style={{ borderColor: 'var(--lc-chamber-border)' }}>
          <span className="block text-[9px] text-[#696c73]">ШАР</span>
          <span className="text-[#f1f0ec] tabular-nums">
            {String(telemetry.layer).padStart(3, '0')}/120
          </span>
        </div>
        <div className="px-2.5 py-2" style={{ borderColor: 'var(--lc-chamber-border)' }}>
          <span className="block text-[9px] text-[#696c73]">ОБЛАСТЬ</span>
          <span className="text-[#f1f0ec]">350³ мм</span>
        </div>
        <div className="px-2.5 py-2 text-right" style={{ borderColor: 'var(--lc-chamber-border)' }}>
          <span className="block text-[9px] text-[#696c73]">ДОПУСК</span>
          <span className="text-[#f04e18]">±0.2 мм</span>
        </div>
      </div>

      {/* Thin mechanical layer progress rule */}
      <div className="h-[2px] w-full bg-[#24262b]">
        <div
          className="h-full bg-[#f04e18] transition-[width] duration-150"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
    </div>
  )
}
