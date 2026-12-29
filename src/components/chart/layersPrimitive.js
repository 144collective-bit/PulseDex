/**
 * What is painted behind and around the candles rather than plotted: the
 * Ichimoku cloud, the volume profile, the liquidity map and the trade marks.
 *
 * One primitive for all four, on the same terms as the drawing layer: state
 * arrives through a ref the owner mutates, and `refresh` asks for a repaint.
 */

import { volumeProfile } from '../../utils/indicators'
import { depthBands, depthTo } from '../../utils/liquidityDepth'
import { formatUsd } from '../../utils/formatters'
import { priceView } from './drawingPrimitive'

const FONT = "'JetBrains Mono', ui-monospace, monospace"
const GREEN = '0,255,157'
const RED = '244,63,94'

/** Moves worth putting a figure on, as a share of the price. */
const STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2]

function paintCloud(ctx, cloud, xAt, yAt) {
  for (let i = 1; i < cloud.length; i += 1) {
    const p = cloud[i - 1]
    const q = cloud[i]
    const [x1, x2] = [xAt(p.index), xAt(q.index)]
    if (x2 < 0) continue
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
}

function paintProfile(ctx, candles, range, yAt, width) {
  const shown = candles.slice(Math.max(0, Math.floor(range.from)), Math.max(0, Math.ceil(range.to) + 1))
  const profile = volumeProfile(shown, 36)
  if (!profile?.peak) return
  const full = width * 0.24
  profile.bins.forEach((b, i) => {
    const top = yAt(b.to)
    const bottom = yAt(b.from)
    if (top === null || bottom === null) return
    const h = Math.max(1, bottom - top - 1)
    const up = (b.up / profile.peak) * full
    const strength = i === profile.poc ? 0.42 : 0.2
    ctx.fillStyle = `rgba(${GREEN},${strength})`
    ctx.fillRect(0, top, up, h)
    ctx.fillStyle = `rgba(${RED},${strength})`
    ctx.fillRect(up, top, (b.down / profile.peak) * full, h)
  })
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

export function createLayersPrimitive(stateRef) {
  let chart = null
  let series = null
  let requestUpdate = null

  const paintWith = (fn) => ({
    draw(target) {
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const state = stateRef.current
        const range = chart?.timeScale().getVisibleLogicalRange()
        const width = chart?.timeScale().width()
        if (!series || !range || !(width > 0)) return
        const xAt = (i) => ((i - range.from) / (range.to - range.from)) * width
        context.save()
        fn(context, state, { xAt, range, size: mediaSize, yAt: (p) => series.priceToCoordinate(p) })
        context.restore()
      })
    },
  })

  const behind = paintWith((ctx, state, { xAt, yAt, range, size }) => {
    if (state.cloud?.length) paintCloud(ctx, state.cloud, xAt, yAt)
    if (state.profile) paintProfile(ctx, state.candles, range, yAt, size.width)
    if (state.depth) paintDepth(ctx, state.depth, priceView(series, state.scale), size)
  })
  const above = paintWith((ctx, state, { xAt, yAt, size }) => {
    if (state.marks?.length) paintTrades(ctx, state.marks, state.candles, xAt, yAt, size)
  })

  const views = [
    { renderer: () => behind, zOrder: () => 'bottom' },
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
