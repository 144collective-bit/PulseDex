import { useId } from 'react'
import { plot, smoothPath } from '../../utils/pulseChart'

/** Drawn in this box and stretched to fit; the strokes keep their own width. */
const [W, H] = [300, 80]
/** Width and strength of each stroke: a soft light, then the thin line itself. */
const STROKES = [[7, 0.07], [4, 0.13], [1.6, 1]]

/**
 * A thin line, or bars, with a faint glow. The Glow style's own small chart.
 *
 * @param {number[]} values           Oldest first.
 * @param {[number, string][]} stops  Colours along the line, or down the bars.
 * @param {string} label              What it shows, for someone who cannot see it.
 */
export default function PulseLine({ values, stops, bars = false, label }) {
  const id = useId()
  const p = plot(values.map((close) => ({ close })), { x: 0, y: 5, w: W, h: bars ? H - 5 : H - 10 }, bars ? 'bars' : 'line')
  const line = bars ? '' : smoothPath(p.points)

  return (
    <svg className="mini-pulse" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x2={bars ? 0 : W} y2={bars ? H : 0}>
        {stops.map(([at, color]) => <stop key={at} offset={at} stopColor={color} />)}
      </linearGradient>
      {bars
        ? p.data.map(({ close }, i) => {
          const y = Math.min(p.yOf(close), H - 1.5)
          return <rect key={i} x={p.xOf(i) - p.slot * 0.3} y={y} width={p.slot * 0.6} height={H - y} fill={`url(#${id})`} />
        })
        : STROKES.map(([width, opacity]) => <path key={width} d={line} stroke={`url(#${id})`} strokeWidth={width} opacity={opacity} />)}
    </svg>
  )
}
