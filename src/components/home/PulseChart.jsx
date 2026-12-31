import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { axisDate } from '../../utils/shareCard'
import { niceTicks, paintPulse, plot, smoothPath, tidy } from '../../utils/pulseChart'

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const LABEL = '500 12px Inter, system-ui, sans-serif'
const TAG = '700 12.5px Inter, system-ui, sans-serif'

let ruler = null
/** Room on the right for the figures, the live tag and the dot beside it. */
function gutterFor(text) {
  ruler ??= document.createElement('canvas').getContext('2d')
  ruler.font = TAG
  return Math.max(64, ruler.measureText(text).width + 16 + 18)
}

/** The scale, the dates and the live price tag, around the painted chart. */
function paintFrame(ctx, p, { width, height, format, colors, tagged }) {
  const { box, data, yOf, kind, low, high } = p
  const endY = yOf(data.at(-1).close)
  ctx.font = LABEL
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  niceTicks(low, high, 4).forEach((value) => {
    const y = yOf(value)
    ctx.fillStyle = kind !== 'bars' && value === 0 ? 'rgba(180, 205, 240, 0.35)' : 'rgba(150, 185, 235, 0.1)'
    ctx.fillRect(box.x, Math.round(y), box.w, 1)
    if (tagged && Math.abs(y - endY) < 21) return
    ctx.fillStyle = '#94a7c4'
    ctx.fillText(tidy(format(value)), width - 4, y)
  })

  ctx.fillStyle = '#94a7c4'
  ctx.textAlign = 'center'
  const labels = Math.max(2, Math.min(5, Math.floor(box.w / 110), data.length))
  let said = null
  for (let i = 0; i < labels; i += 1) {
    const at = Math.floor(((i + 0.5) / labels) * data.length)
    const text = axisDate(data[at].time, data)
    if (text !== said) ctx.fillText(text, p.xOf(at), height - 9)
    said = text
  }

  if (!tagged) return
  const text = format(data.at(-1).close)
  ctx.font = TAG
  const wide = ctx.measureText(text).width + 16
  const left = width - wide
  const fill = ctx.createLinearGradient(left, 0, width, 0)
  fill.addColorStop(0, colors[0])
  fill.addColorStop(1, colors[1])
  ctx.save()
  ctx.shadowColor = colors[1]
  ctx.shadowBlur = 18
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(left, endY - 13, wide, 26, 8)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#03110f'
  ctx.textAlign = 'center'
  ctx.fillText(text, left + wide / 2, endY + 0.5)
}

/**
 * The chart in a Home box. It draws itself in, then keeps a heartbeat on the
 * live price. A pointer, a finger or the arrow keys read any moment of it.
 *
 * @param {object[]} data      See plot. `close` is the figure drawn.
 * @param {'line'|'bars'|'candles'} kind
 * @param {[string, string]} colors
 * @param {(v: number) => string} format
 * @param {boolean} [volume]   Draw each point's volume along the foot.
 * @param {(d: object) => [string, string][]} details  Rows for the reading.
 * @param {string} label       What it shows, for someone who cannot see it.
 */
export default function PulseChart({ data, kind, colors, format, volume = false, details, label }) {
  const holder = useRef(null)
  const canvas = useRef(null)
  const arrived = useRef(false)
  const [size, setSize] = useState(null)
  const [at, setAt] = useState(null)
  const [from, to] = colors

  useLayoutEffect(() => {
    const el = holder.current
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const gutter = gutterFor(kind === 'bars' ? '' : format(data.at(-1).close))
  const p = useMemo(() => {
    if (!size?.width) return null
    return plot(data, { x: 12, y: 22, w: size.width - gutter - 12, h: size.height - 22 - 28 }, kind, volume)
  }, [data, kind, size, volume, gutter])

  const write = useRef(format)
  useEffect(() => { write.current = format })

  useEffect(() => {
    if (!p) return undefined
    const sheet = canvas.current
    const sharp = Math.min(3, window.devicePixelRatio || 1)
    sheet.width = Math.round(size.width * sharp)
    sheet.height = Math.round(size.height * sharp)
    const ctx = sheet.getContext('2d')
    let frame = 0
    const draw = (progress) => {
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0)
      ctx.clearRect(0, 0, size.width, size.height)
      paintFrame(ctx, p, { ...size, colors: [from, to], format: write.current, tagged: kind !== 'bars' && progress === 1 })
      paintPulse(ctx, p, [from, to], { progress, volume })
    }
    // Only its first showing is an entrance; a refresh or a resize is not.
    if (arrived.current || isStill()) {
      draw(1)
      return undefined
    }
    let start = 0
    const step = (now) => {
      start ||= now
      const t = Math.min(1, (now - start) / 1100)
      draw(t < 1 ? 1 - (1 - t) ** 3 : 1)
      if (t < 1) frame = requestAnimationFrame(step)
      else arrived.current = true
    }
    draw(0)
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [p, size, from, to, kind, volume])

  const read = (event) => {
    if (!p) return
    const x = event.clientX - holder.current.getBoundingClientRect().left - p.box.x
    const i = kind === 'line' ? Math.round((x / p.box.w) * (data.length - 1)) : Math.floor(x / p.slot)
    setAt(Math.max(0, Math.min(data.length - 1, i)))
  }
  const onKey = (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    setAt((now) => Math.max(0, Math.min(data.length - 1, (now ?? data.length) + by)))
  }

  const shown = p && at !== null && at < data.length ? data[at] : null
  const [x, y] = shown ? p.points[at] : [0, 0]
  const [endX, endY] = p ? p.points.at(-1) : [0, 0]

  return (
    <div
      ref={holder}
      className="pc"
      style={{ '--from': from, '--to': to }}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read it.`}
      tabIndex={0}
      onPointerMove={read}
      onPointerDown={read}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={onKey}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {p && kind === 'line' && (
        <svg className="pc-spark" width={size.width} height={size.height} aria-hidden="true">
          <path d={smoothPath(p.points)} pathLength="100" />
        </svg>
      )}
      {p && kind !== 'bars' && <span className="pc-live" style={{ left: endX, top: endY }} aria-hidden="true" />}
      {shown && (
        <>
          <span className="pc-hair" style={{ left: x, top: p.box.y, height: p.box.h }} aria-hidden="true" />
          {kind !== 'candles' && <span className="pc-dot" style={{ left: x, top: y }} aria-hidden="true" />}
          <div className={`pc-tip ${x > size.width * 0.5 ? 'is-left' : ''}`} style={{ left: x }} role="status">
            <time>{WHEN.format(shown.time * 1000)} UTC</time>
            {details(shown).map(([name, value]) => <p key={name}><span>{name}</span><b>{value}</b></p>)}
          </div>
        </>
      )}
    </div>
  )
}
