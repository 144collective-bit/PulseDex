import { useId } from 'react'
import { plot, smoothPath } from '../../utils/pulseChart'

/** Drawn in this box and stretched to fit; the strokes keep their own width. */
const [W, H] = [300, 80]

/**
 * A small glowing line, or bars, with a beat on the latest point. The Home
 * board's own version of the chart its cards and tiles open into.
 *
 * @param {number[]} values           Oldest first.
 * @param {[number, string][]} stops  Colours along the line, or down the bars.
 * @param {string} label              What it shows, for someone who cannot see it.
 */
export default function PulseLine({ values, stops, bars = false, label }) {
  const id = useId()
  // The line stops short of the edge, so its last point has room to beat.
  const p = plot(values.map((close) => ({ close })), bars ? { x: 0, y: 4, w: W, h: H - 4 } : { x: 0, y: 12, w: W * 0.955, h: H - 26 }, bars ? 'bars' : 'line')
  const line = bars ? '' : smoothPath(p.points)
  const [endX, endY] = p.points.at(-1)

  return (
    <div className="mini-pulse" role="img" aria-label={label} style={{ '--end': stops.at(-1)[1] }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" x2={bars ? 0 : endX} y2={bars ? H : 0}>
            {stops.map(([at, color]) => <stop key={at} offset={at} stopColor={color} />)}
          </linearGradient>
          <linearGradient id={`${id}f`} x2="0" y2="1"><stop stopColor="#fff" stopOpacity="0.42" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          {/* Fades out towards the last point as well as downwards, so it has no edge. */}
          <linearGradient id={`${id}e`}><stop offset="0.72" stopOpacity="0" /><stop offset="0.955" /></linearGradient>
          <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <rect width={W} height={H} fill={`url(#${id}f)`} />
            <rect width={W} height={H} fill={`url(#${id}e)`} />
          </mask>
        </defs>
        {bars ? (
          p.data.map(({ close }, i) => {
            const y = Math.min(p.yOf(close), H - 1.5)
            return <rect key={i} x={p.xOf(i) - p.slot * 0.34} y={y} width={p.slot * 0.68} height={H - y} fill={`url(#${id}c)`} style={{ '--i': i }} />
          })
        ) : (
          <>
            <path d={`${line}V${H}H0Z`} fill={`url(#${id}c)`} mask={`url(#${id}m)`} />
            <g className="mini-pulse-line" stroke={`url(#${id}c)`}>
              {[[13, 0.05], [9.5, 0.07], [6.5, 0.12], [4.5, 0.18], [2.25, 1]].map(([width, opacity]) => <path key={width} d={line} strokeWidth={width} opacity={opacity} />)}
            </g>
            <path className="mini-pulse-spark" d={line} pathLength="100" />
          </>
        )}
      </svg>
      {!bars && <i className="mini-pulse-dot" style={{ left: `${(endX / W) * 100}%`, top: `${(endY / H) * 100}%` }} aria-hidden="true" />}
    </div>
  )
}
