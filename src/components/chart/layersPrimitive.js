/**
 * What is painted behind and around the candles rather than plotted: the volume
 * profile, the liquidity map and the trade marks. What belongs to an indicator
 * is in `studyPaint`.
 *
 * One primitive for them all, on the same terms as the drawing layer: state
 * arrives through a ref the owner mutates, and `refresh` asks for a repaint.
 */

import { volumeProfile } from '../../utils/indicators'
import { depthBands, depthTo } from '../../utils/liquidityDepth'
import { formatUsd } from '../../utils/formatters'
import { barScale } from '../../utils/chartScale'
import { FONT, glass } from './drawingPaint'
import { priceView } from './drawingPrimitive'
import { rgb } from './studyPaint'

/** For words, which need to be paler than what they are about. */
const pale = (hex) => `rgb(${rgb(hex).split(',').map((v) => Math.round(255 - (255 - v) * 0.64)).join(',')})`

/** Moves worth putting a figure on, as a share of the price. */
const STEPS = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2]

/**
 * Volume by price, over whatever is on screen.
 *
 * Rows inside the value area are the bright ones. The full width of a row is
 * what traded there, bought and sold.
 */
function paintProfile(ctx, profile, colors, yAt, width) {
  const full = width * 0.24
  profile.bins.forEach((b, i) => {
    const top = yAt(b.to)
    const bottom = yAt(b.from)
    if (top === null || bottom === null) return
    const h = Math.max(1, bottom - top - 1.5)
    const up = (b.up / profile.peak) * full
    const all = up + (b.down / profile.peak) * full
    if (all < 0.5) return
    const busiest = i === profile.poc
    const strength = busiest ? 0.62 : i >= profile.low && i <= profile.high ? 0.4 : 0.15
    const fill = (ink, from, to) => {
      const wash = ctx.createLinearGradient(0, 0, all, 0)
      wash.addColorStop(0, `rgba(${ink},${strength * 0.35})`)
      wash.addColorStop(1, `rgba(${ink},${strength})`)
      ctx.fillStyle = wash
      ctx.fillRect(from, top, to - from, h)
    }
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(0, top, all, h, [0, Math.min(3, h / 2), Math.min(3, h / 2), 0])
    ctx.clip()
    fill(rgb(colors.up), 0, up)
    fill(rgb(colors.down), up, all)
    ctx.restore()
  })
}

/** The levels a profile is read for, named at the end of each, over the candles. */
function paintProfileLevels(ctx, { busiest, high, low }, colors, yAt, { width, height }) {
  ctx.font = `600 10px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let last = null
  for (const [text, price, color, dash] of [
    ['Most traded', busiest, colors.line, null], ['Value high', high, colors.value, [3, 4]], ['Value low', low, colors.value, [3, 4]],
  ]) {
    const y = yAt(price)
    if (y === null || y < 0 || y > height) continue
    const w = ctx.measureText(text).width + 16
    // A label on top of the one that matters more would hide it.
    const named = last === null || Math.abs(y - last) > 22
    last ??= y
    ctx.save()
    ctx.setLineDash(dash || [])
    ctx.strokeStyle = color
    for (const [thick, strength] of dash ? [[1, 0.55]] : [[7, 0.1], [1.2, 0.85]]) {
      ctx.globalAlpha = strength
      ctx.lineWidth = thick
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(named ? width - w - 8 : width, y)
      ctx.stroke()
    }
    ctx.restore()
    if (!named) continue
    glass(ctx, width - w - 6, y - 9, w, 18, 6, color)
    ctx.fillStyle = color
    ctx.fillText(text, width - w / 2 - 6, y + 0.5)
  }
}

function paintDepth(ctx, depth, sides, view, { width, height }) {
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
    const c = rgb(b.side === 'support' ? sides.up : sides.down)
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
      ctx.fillStyle = pale(sign > 0 ? sides.down : sides.up)
      ctx.fillText(text, width - 9, y + 0.5)
    }
  }
}

function paintTrades(ctx, marks, sides, candles, xAt, yAt, { width, height }) {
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
    const side = buy ? sides.up : sides.down
    const c = rgb(side)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(${c},0.32)`
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = `rgb(${c})`
    ctx.stroke()
    if (labelled.has(m)) {
      ctx.fillStyle = pale(side)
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

  /** The profile of the bars on screen, worked out again only when they change. */
  let made = { key: null, profile: null }
  const profileOf = ({ candles, profile: wanted }, range) => {
    const from = Math.max(0, Math.floor(range.from))
    const to = Math.max(0, Math.ceil(range.to) + 1)
    const key = wanted && [candles, wanted, from, to]
    if (key && made.key?.every((k, i) => k === key[i])) return made.profile
    const found = wanted ? volumeProfile(candles.slice(from, to), wanted.rows, wanted.area) : null
    const at = (i) => (found.bins[i].from + found.bins[i].to) / 2
    made = {
      key,
      profile: found?.peak
        ? { ...found, busiest: at(found.poc), top: found.high, high: at(found.high), low: at(found.low) }
        : null,
    }
    return made.profile
  }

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

  const behind = paintWith((ctx, state, { yAt, range, size }) => {
    const profile = profileOf(state, range)
    if (profile) paintProfile(ctx, profile, state.profileColors, yAt, size.width)
    if (state.depth) paintDepth(ctx, state.depth, state.sides, priceView(series, state.scale), size)
  })
  const above = paintWith((ctx, state, { xAt, yAt, range, size }) => {
    const profile = profileOf(state, range)
    if (profile) paintProfileLevels(ctx, profile, state.profileColors, yAt, size)
    if (state.marks?.length) paintTrades(ctx, state.marks, state.sides, state.candles, xAt, yAt, size)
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
    profile: () => made.profile,
  }
}
