import { useState } from 'react'

// Single-series daily bar chart: thin bars, recessive axis, hover tooltip.
export default function BarChart({ data, unit, label }: { data: { x: string; y: number }[]; unit: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720
  const H = 200
  const pad = { t: 12, r: 8, b: 26, l: 36 }
  const max = Math.max(1, ...data.map((d) => d.y))
  const nice = Math.ceil(max / 5) * 5 || 5
  const iw = W - pad.l - pad.r
  const ih = H - pad.t - pad.b
  const step = iw / data.length
  const bw = Math.max(3, step - 4)
  const ticks = [0, nice / 2, nice]

  return (
    <figure className="chart" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => {
          const y = pad.t + ih - (t / nice) * ih
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} className="grid" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" className="tick">{t}</text>
            </g>
          )
        })}
        {data.map((d, i) => {
          const h = (d.y / nice) * ih
          const x = pad.l + i * step + (step - bw) / 2
          const y = pad.t + ih - h
          return (
            <g key={d.x} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}>
              <rect x={pad.l + i * step} y={pad.t} width={step} height={ih} fill="transparent" />
              {d.y > 0 && <path className={hover === i ? 'bar hot' : 'bar'} d={`M${x},${pad.t + ih} V${y + Math.min(4, h)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${pad.t + ih} Z`} />}
              {(i % 7 === 0 || (i === data.length - 1 && (data.length - 1) % 7 >= 3)) && (
                <text x={pad.l + i * step + step / 2} y={H - 8} textAnchor="middle" className="tick">
                  {new Date(d.x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </text>
              )}
            </g>
          )
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} className="axis" />
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: `${((pad.l + hover * step + step / 2) / W) * 100}%` }}>
          <strong>{data[hover].y} {unit}</strong>
          <span>{new Date(data[hover].x).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        </div>
      )}
    </figure>
  )
}
