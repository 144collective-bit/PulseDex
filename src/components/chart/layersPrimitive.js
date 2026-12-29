/**
 * What is painted behind and around the candles rather than plotted: the
 * Ichimoku cloud, the washes between bands, the volume profile, the liquidity
 * map and the trade marks.
 *
 * One primitive for them all, on the same terms as the drawing layer: state
 * arrives through a ref the owner mutates, and `refresh` asks for a repaint.
 */

import { volumeProfile } from '../../utils/indicators'
import { depthBands, depthTo } from '../../utils/liquidityDepth'
import { formatUsd } from '../../utils/formatters'
import { barScale } from '../../utils/chartScale'
import { priceView } from './drawingPrimitive'

const FONT = "'JetBrains Mono', ui-monospace, monospace"
const GREEN = '0,255,157'
const RED = '244,63,94'

/** Moves worth putting a figure on, as a share of the price. */
const STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2]

/** One edge of a band, joined up only where neighbouring bars both have it. */
function strokeEdge(ctx, points, valueOf, xAt, yAt, width, color) {
  ctx.beginPath()
  let from = null
  for (const p of points) {
    const x = xAt(p.index)
    const y = valueOf(p) === null || x < -40 || x > width + 40 ? null : yAt(valueOf(p))
    if (y !== null) {
      if (from === p.index - 1) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    from = y === null ? null : p.index
  }
  ctx.lineWidth = 1
  ctx.strokeStyle = color
  ctx.stroke()
}

function paintCloud(ctx, cloud, xAt, yAt, width) {
  for (let i = 1; i < cloud.length; i += 1) {
    const p = cloud[i - 1]
    const q = cloud[i]
    if ([p.a, p.b, q.a, q.b].includes(null)) continue
    const [x1, x2] = [xAt(p.index), xAt(q.index)]
    if (x2 < 0 || x1 > width) continue
    const [a1, a2, b1, b2] = [p.a, q.a, p.b, q.b].map(yAt)
    if ([a1, a2, b1, b2].some((y) => y === null)) continue
    ctx.fillStyle = `rgba(${q.a >= q.b ? GREEN : RED},0.1)`
    ctx.beginPath()
    ctx.moveTo(x1, a1)
    ctx.lineTo(x2, a2)
    ctx.lineTo(x2, b2)
    ctx.lineTo(x1, b1)
    ctx.fill()
  }
  strokeEdge(ctx, cloud, (p) => p.a, xAt, yAt, width, `rgba(${GREEN},0.5)`)
  strokeEdge(ctx, cloud, (p) => p.b, xAt, yAt, width, `rgba(${RED},0.5)`)
}

/** Fill between two lines that run over the same bars, ending at the last. */
function paintWash(ctx, { color, upper, lower }, count, range, xAt, yAt) {
  const offset = count - upper.length
  const first = Math.max(offset, Math.floor(range.from) - 1)
  const last = Math.min(count - 1, Math.ceil(range.to) + 1)
  if (last <= first) return
  ctx.beginPath()
  for (let i = first; i <= last; i += 1) {
    const y = yAt(upper[i - offset].value)
    if (y !== null) ctx.lineTo(xAt(i), y)
  }
  for (let i = last; i >= first; i -= 1) {
    const y = yAt(lower[i - offset].value)
    if (y !== null) ctx.lineTo(xAt(i), y)
  }
  ctx.fillStyle = `rgba(${color},0.08)`
  ctx.fill()
}

/**
 * Volume by price, over whatever is on screen.
 *
 * Rows inside the value area are the bright ones, and a line runs out from the
 * busiest. The full width of a row is what traded there, bought and sold.
 */
function paintProfile(ctx, { candles, profile: { rows, area }, format }, range, yAt, width) {
  const shown = candles.slice(Math.max(0, Math.floor(range.from)), Math.max(0, Math.ceil(range.to) + 1))
  const profile = volumeProfile(shown, rows, area)
  if (!profile?.peak) return
  const full = width * 0.24
  profile.bins.forEach((b, i) => {
    const top = yAt(b.to)
    const bottom = yAt(b.from)
    if (top === null || bottom === null) return
    const h = Math.max(1, bottom - top - 1)
    const up = (b.up / profile.peak) * full
    const strength = i >= profile.low && i <= profile.high ? 0.34 : 0.13
    ctx.fillStyle = `rgba(${GREEN},${strength})`
    ctx.fillRect(0, top, up, h)
    ctx.fillStyle = `rgba(${RED},${strength})`
    ctx.fillRect(up, top, (b.down / profile.peak) * full, h)
  })

  const busiest = profile.bins[profile.poc]
  const price = (busiest.from + busiest.to) / 2
  const y = yAt(price)
  if (y === null) return
  ctx.strokeStyle = 'rgba(251,191,36,0.75)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, y)
  ctx.lineTo(width, y)
  ctx.stroke()
  ctx.font = `600 10px ${FONT}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(8,11,17,0.9)'
  const text = `Most traded ${format(price)}`
  ctx.strokeText(text, 6, y - 2)
  ctx.fillStyle = '#fbbf24'
  ctx.fillText(text, 6, y - 2)
}

function paintDepth(ctx, depth, view, { width, height }) {
  const { segments, price } = depth
  const top = view.coordinateToPrice(0)
  const bottom = view.coordinateToPrice(height)
  if (top === null || bottom === null || !(top > bottom)) return

  const bands = depthBands(segments, price, Math.max(0, bottom), top, 56)
  const peak = Math.max(...bands.map((b) => b.usd), 0)
  if (!(peak > 0)) return

  const full = width * 0.3
  for (const b of bands) {
    const y1 = view.priceToCoordinate(b.to)
    const y2 = view.priceToCoordinate(b.from)
    if (y1 === null || y2 === null) continue
    const w = Math.max(1, (b.usd / peak) * full)
    const fade = ctx.createLinearGradient(width - w, 0, width, 0)
    const c = b.side === 'support' ? GREEN : RED
    fade.addColorStop(0, `rgba(${c},0.12)`)
    fade.addColorStop(1, `rgba(${c},0.42)`)
    ctx.fillStyle = fade
    ctx.fillRect(width - w, y1, w, Math.max(1, y2 - y1 - 1))
  }

  // What it costs to get there, at the moves people ask about.
  ctx.font = `600 10px ${FONT}`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (const sign of [1, -1]) {
    let last = view.priceToCoordinate(price)
    for (const step of STEPS) {
      const ratio = 1 + sign * step
      if (ratio <= 0) break
      const y = view.priceToCoordinate(price * ratio)
      if (y === null || y < 10 || y > height - 10) continue
      if (last !== null && Math.abs(y - last) < 26) continue
      last = y
      const text = `${sign > 0 ? '+' : '−'}${step * 100}%  ${formatUsd(depthTo(segments, ratio), 1)}`
      const w = ctx.measureText(text).width
      ctx.fillStyle = 'rgba(8,11,17,0.78)'
      ctx.beginPath()
      ctx.roundRect(width - w - 14, y - 8, w + 10, 16, 4)
      ctx.fill()
      ctx.fillStyle = sign > 0 ? '#ff8fa3' : '#5dffc0'
      ctx.fillText(text, width - 9, y + 0.5)
    }
  }
}

function paintTrades(ctx, marks, candles, xAt, yAt, { width, height }) {
  const peak = Math.max(...marks.map((m) => m.usd))
  const labelled = new Set([...marks].sort((a, b) => b.usd - a.usd).slice(0, 5))
  ctx.font = `600 10px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const m of marks) {
    const x = xAt(m.index)
    if (x < -20 || x > width + 20) continue
    const buy = m.side === 'buy'
    const edge = yAt(buy ? candles[m.index].low : candles[m.index].high)
    if (edge === null) continue
    // By area, so twice the money looks like twice the mark.
    const r = 3 + Math.sqrt(m.usd / peak) * 7
    const y = Math.max(r + 2, Math.min(height - r - 2, edge + (buy ? r + 5 : -r - 5)))
    const c = buy ? GREEN : RED
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(${c},0.32)`
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = `rgb(${c})`
    ctx.stroke()
    if (labelled.has(m)) {
      ctx.fillStyle = buy ? '#5dffc0' : '#ff8fa3'
      ctx.fillText(m.usd >= 1000 ? formatUsd(m.usd, 1) : `$${Math.round(m.usd)}`, x, y + (buy ? r + 8 : -r - 8))
    }
  }
}

/**
 * How wide the library draws a candle, in device pixels.
 *
 * Its own sum, repeated because it is not exported: the shading has to land on
 * the body and nowhere else.
 */
function bodyWidth(spacing, ratio) {
  if (spacing >= 2.5 && spacing <= 4) return Math.floor(3 * ratio)
  const share = 1 - (0.2 * Math.atan(Math.max(4, spacing) - 4)) / (Math.PI * 0.5)
  const wide = Math.max(Math.floor(ratio), Math.min(Math.floor(spacing * share * ratio), Math.floor(spacing * ratio)))
  return wide >= 2 && Math.floor(ratio) % 2 !== wide % 2 ? wide - 1 : wide
}

/** Light from above on each candle's body: a bright lip, a shaded foot. */
function shadeCandles({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr }, candles, { spacing, range, xAt }, yAt) {
  const width = bodyWidth(spacing, hr)
  const from = Math.max(0, Math.floor(range.from))
  const to = Math.min(candles.length - 1, Math.ceil(range.to))
  for (let i = from; i <= to; i += 1) {
    const { open, close } = candles[i]
    const [a, b] = [yAt(Math.max(open, close)), yAt(Math.min(open, close))]
    if (a === null || b === null) continue
    const top = Math.round(a * vr)
    const height = Math.round(b * vr) - top + 1
    if (height < 4) continue
    const left = Math.round(xAt(i) * hr) - Math.floor(width / 2)
    const light = ctx.createLinearGradient(0, top, 0, top + height)
    light.addColorStop(0, 'rgba(255,255,255,0.34)')
    light.addColorStop(0.35, 'rgba(255,255,255,0)')
    light.addColorStop(1, 'rgba(4,10,24,0.42)')
    ctx.fillStyle = light
    ctx.fillRect(left, top, width, height)
  }
}

/** Below this the bodies are too thin to be anything but a colour. */
const SHADED_FROM = 5

export function createLayersPrimitive(stateRef) {
  let chart = null
  let series = null
  let requestUpdate = null

  const paintWith = (fn) => ({
    draw(target) {
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const state = stateRef.current
        const bars = barScale(chart?.timeScale())
        if (!series || !bars) return
        const { xAt, range } = bars
        context.save()
        fn(context, state, { xAt, range, size: mediaSize, yAt: (p) => series.priceToCoordinate(p) })
        context.restore()
      })
    },
  })

  const behind = paintWith((ctx, state, { xAt, yAt, range, size }) => {
    for (const w of state.washes || []) if (w.upper.length) paintWash(ctx, w, state.candles.length, range, xAt, yAt)
    if (state.cloud?.length) paintCloud(ctx, state.cloud, xAt, yAt, size.width)
    if (state.profile) paintProfile(ctx, state, range, yAt, size.width)
    if (state.depth) paintDepth(ctx, state.depth, priceView(series, state.scale), size)
  })
  const above = paintWith((ctx, state, { xAt, yAt, size }) => {
    if (state.marks?.length) paintTrades(ctx, state.marks, state.candles, xAt, yAt, size)
  })

  const shading = {
    draw(target) {
      target.useBitmapCoordinateSpace((scope) => {
        const state = stateRef.current
        const bars = barScale(chart?.timeScale())
        if (!state.shaded || !series || !bars || bars.spacing < SHADED_FROM) return
        scope.context.save()
        shadeCandles(scope, state.candles, bars, (p) => series.priceToCoordinate(p))
        scope.context.restore()
      })
    },
  }

  const views = [
    { renderer: () => behind, zOrder: () => 'bottom' },
    { renderer: () => shading, zOrder: () => 'normal' },
    { renderer: () => above, zOrder: () => 'top' },
  ]

  return {
    attached(param) {
      chart = param.chart
      series = param.series
      requestUpdate = param.requestUpdate
    },
    detached() {
      chart = null
      series = null
      requestUpdate = null
    },
    paneViews: () => views,
    updateAllViews: () => {},
    refresh: () => requestUpdate?.(),
  }
}
