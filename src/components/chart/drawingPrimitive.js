/**
 * The layer that paints drawings onto the price pane.
 *
 * lightweight-charts has no drawing tools - that is the paid product - but it
 * does expose series primitives, which is the supported way to render over a
 * pane with correct time and price coordinates. This is that: one primitive
 * holding every drawing, rather than one per drawing, because each primitive
 * costs a pane view and a renderer and they would all be drawing into the same
 * canvas anyway.
 *
 * State arrives through a mutable ref rather than a constructor argument. The
 * chart outlives any single React render, and rebuilding the primitive on
 * every state change would detach and reattach the layer several times a
 * second while a line is being dragged.
 */

import {
  LINE_STYLES,
  fibPrices,
  fibSpan,
  measureStats,
  noteBox,
  positionStats,
} from '../../utils/chartDrawings'
import { formatDuration } from '../../utils/chartFormat'

const HANDLE_RADIUS = 4

/**
 * Where a stored anchor sits on screen right now.
 *
 * Goes through logical coordinates rather than `timeToCoordinate`, which only
 * answers for times that exist in the loaded data and returns null otherwise -
 * so a trend line anchored off the left edge would vanish as soon as it
 * scrolled out of range, instead of continuing off the side of the chart the
 * way a drawing should. Logical coordinates extrapolate, so the line keeps
 * going and only its visible part is drawn.
 */
export function makeProjector({ chart, series, candles }) {
  const timeScale = chart.timeScale()

  // Times are ascending, so an index lookup is a binary search rather than a
  // map rebuilt on every frame.
  const times = candles?.map((c) => c.time) || []

  const logicalForTime = (time) => {
    if (!times.length) return null

    let lo = 0
    let hi = times.length - 1

    if (time <= times[0]) {
      // Before the data: extrapolate at the spacing of the first two bars.
      const step = times.length > 1 ? times[1] - times[0] : 1
      return step > 0 ? (time - times[0]) / step : 0
    }
    if (time >= times[hi]) {
      const step = times.length > 1 ? times[hi] - times[hi - 1] : 1
      return step > 0 ? hi + (time - times[hi]) / step : hi
    }

    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (times[mid] === time) return mid
      if (times[mid] < time) lo = mid + 1
      else hi = mid - 1
    }

    // Between two bars: interpolate so a drawing does not jump to a candle.
    const before = hi
    const span = times[before + 1] - times[before]
    return span > 0 ? before + (time - times[before]) / span : before
  }

  /*
   * Logical position to pixel, computed rather than asked for.
   *
   * `logicalToCoordinate` is the obvious call and returns 0 for every
   * fractional input - it wants a whole bar index, so every anchor collapsed
   * onto the left edge while its price coordinate stayed perfectly correct.
   * The visible range and the scale's width give the mapping directly, and it
   * is the exact inverse of the one the pointer handlers use to read a
   * position in, so a point drawn at a pixel projects back to that pixel.
   */
  const range = timeScale.getVisibleLogicalRange()
  const width = timeScale.width()
  const span = range ? range.to - range.from : 0

  return (point) => {
    const logical = logicalForTime(point.time)
    if (logical === null) return null

    const y = series.priceToCoordinate(point.price)
    if (y === null) return null

    if (!range || !(span > 0) || !(width > 0)) return null

    return { x: ((logical - range.from) / span) * width, y }
  }
}

/**
 * The series as a drawing sees it: always in price.
 *
 * The scale can be showing market cap, which is the price times the supply.
 * Drawings are stored as prices regardless, so a line drawn on one is in the
 * right place on the other, and still is after tokens are burned.
 */
export function priceView(series, scale = 1) {
  return {
    priceToCoordinate: (price) => series.priceToCoordinate(price * scale),
    coordinateToPrice: (y) => {
      const v = series.coordinateToPrice(y)
      return v === null ? null : v / scale
    },
  }
}

/** Extend a segment to the right edge, for rays and channels. */
function extendRight(a, b, width) {
  const dx = b.x - a.x
  if (dx === 0) return { x: b.x, y: b.y }

  const slope = (b.y - a.y) / dx
  // Only ever extended forwards; a ray drawn right-to-left keeps its end.
  if (dx < 0) return { x: b.x, y: b.y }

  return { x: width, y: b.y + slope * (width - b.x) }
}

function strokeLine(ctx, a, b, color, width, dash = null) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  if (dash) ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.stroke()
  ctx.restore()
}

function drawHandles(ctx, points, color) {
  ctx.save()
  for (const p of points) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, HANDLE_RADIUS, 0, Math.PI * 2)
    ctx.fillStyle = '#0b0f18'
    ctx.fill()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ctx.restore()
}

const FONT = "'JetBrains Mono', ui-monospace, monospace"
const READOUT_HEIGHT = 46
const GAIN = '#00ff9d'
const LOSS = '#f43f5e'

function boxOf(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

function fillBox(ctx, a, b, color, alpha) {
  const r = boxOf(a, b)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.fillRect(r.x, r.y, r.w, r.h)
  ctx.restore()
}

function strokeBox(ctx, a, b, color, width, dash) {
  const r = boxOf(a, b)
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  if (dash) ctx.setLineDash(dash)
  ctx.strokeRect(r.x, r.y, r.w, r.h)
  ctx.restore()
}

/**
 * A label that stays on the plot.
 *
 * Drawings run off the edges all the time; a figure that goes with them is one
 * the reader has to scroll to find.
 */
function pill(ctx, text, x, y, { color = '#e2e8f0', bg = 'rgba(8,11,17,0.88)', align = 'left', size }) {
  ctx.save()
  ctx.font = `600 11px ${FONT}`
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(text).width + 12
  let left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
  left = Math.max(4, Math.min(size.width - w - 4, left))
  // Below the readouts, which would otherwise print through it.
  const top = Math.max(READOUT_HEIGHT, Math.min(size.height - 22, y - 9))
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(left, top, w, 18, 5)
  ctx.fill()
  ctx.fillStyle = color
  ctx.fillText(text, left + 6, top + 9.5)
  ctx.restore()
}

const percent = (share) => `${(share * 100).toFixed(2)}%`

function paintNote(ctx, drawing, at, selected) {
  const box = noteBox(drawing.text, at)
  ctx.save()
  ctx.font = `600 12px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(8,11,17,0.88)'
  ctx.strokeStyle = drawing.color
  ctx.lineWidth = selected ? 1.8 : 1
  ctx.beginPath()
  ctx.roundRect(box.x, box.y, box.width, box.height, 6)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = drawing.color
  ctx.fillText(drawing.text, box.x + 8, box.y + box.height / 2 + 0.5)
  ctx.restore()
}

function paintFib(ctx, drawing, pts, lineWidth, env) {
  const levels = fibPrices(drawing.tool, drawing.points)
    .map((l) => ({ ...l, y: env.yAt(l.price) }))
    .filter((l) => l.y !== null)
  const { from, to } = fibSpan(pts)

  levels.forEach((l, i) => {
    const next = levels[i + 1]
    if (next) fillBox(ctx, { x: from, y: l.y }, { x: to, y: next.y }, next.color, 0.07)
  })

  ctx.save()
  ctx.font = `600 10.5px ${FONT}`
  ctx.textBaseline = 'bottom'
  // Text nearer than a line's height is a smudge; the nearer level gives way.
  let lastY = null
  for (const l of levels) {
    strokeLine(ctx, { x: from, y: l.y }, { x: to, y: l.y }, l.color, Math.max(1, lineWidth - 0.5))
    if (lastY !== null && Math.abs(l.y - lastY) < 12) continue
    lastY = l.y
    const text = `${l.level}  ${env.format(l.price)}`
    const x = Math.max(4, from + 4)
    // Outlined, because it is usually printed on top of candles.
    ctx.strokeStyle = 'rgba(8,11,17,0.9)'
    ctx.lineWidth = 3.5
    ctx.lineJoin = 'round'
    ctx.strokeText(text, x, l.y - 2)
    ctx.fillStyle = l.color
    ctx.fillText(text, x, l.y - 2)
  }
  ctx.restore()
}

function paintMeasure(ctx, drawing, pts, env, size) {
  const { change, pct, bars, seconds } = measureStats(drawing.points, env.barSeconds)
  const color = change >= 0 ? GAIN : LOSS
  fillBox(ctx, pts[0], pts[1], color, 0.14)
  strokeBox(ctx, pts[0], pts[1], color, 1, null)

  const mid = (pts[0].x + pts[1].x) / 2
  const edge = change >= 0 ? pts[1].y - 32 : pts[1].y + 16
  const sign = change >= 0 ? '+' : '−'
  pill(ctx, `${sign}${Math.abs(pct ?? 0).toFixed(2)}%  ${sign}${env.format(Math.abs(change))}`, mid, edge, {
    color, align: 'center', size,
  })
  const count = bars === null ? '' : `${bars} bars, `
  pill(ctx, `${count}${formatDuration(seconds)}`, mid, edge + 19, { align: 'center', size })
}

function paintPosition(ctx, drawing, pts, env, size) {
  const [entry, target, stop] = pts
  const { reward, risk, ratio } = positionStats(drawing.points)
  const corner = { x: target.x, y: entry.y }

  fillBox(ctx, { x: entry.x, y: target.y }, corner, GAIN, 0.16)
  fillBox(ctx, { x: entry.x, y: stop.y }, corner, LOSS, 0.16)
  strokeLine(ctx, { x: entry.x, y: target.y }, target, GAIN, 1.5)
  strokeLine(ctx, { x: entry.x, y: stop.y }, stop, LOSS, 1.5)
  strokeLine(ctx, entry, corner, '#e2e8f0', 1.2)

  const mid = (entry.x + target.x) / 2
  const away = target.y < entry.y ? -1 : 1
  pill(ctx, `Target ${env.format(drawing.points[1].price)}  +${percent(reward)}`, mid, target.y + away * 12, {
    color: GAIN, align: 'center', size,
  })
  pill(ctx, `Stop ${env.format(drawing.points[2].price)}  −${percent(risk)}`, mid, stop.y - away * 12, {
    color: LOSS, align: 'center', size,
  })
  pill(ctx, ratio === null ? 'No risk set' : `Reward ${ratio.toFixed(2)} : 1 risk`, mid, entry.y, {
    align: 'center', size,
  })
}

/** The points each shape needs before there is anything to draw. */
const MIN_POINTS = { hline: 1, vline: 1, text: 1, long: 3, short: 3 }

/**
 * Paint one drawing. Shared by the saved set and the one being drawn.
 *
 * The guard is not defensive padding: a shape mid-draw has fewer points than
 * its finished form, so between the first click and the second a trend line
 * arrives here with one. Reaching for the missing second point threw inside
 * the library's own render loop, which took the whole page down rather than
 * skipping a frame.
 */
function paint(ctx, drawing, pts, size, selected, ghost, env) {
  const { width, height } = size
  if (pts.length < (MIN_POINTS[drawing.tool] ?? 2)) return

  const color = drawing.color
  const lineWidth = (drawing.width || 1.5) + (selected ? 0.8 : 0)
  // A shape being placed is always dashed, whatever style it will end up with.
  const dash = ghost ? [5, 4] : LINE_STYLES.find((l) => l.id === drawing.lineStyle)?.dash || null

  if (drawing.tool === 'hline') {
    strokeLine(ctx, { x: 0, y: pts[0].y }, { x: width, y: pts[0].y }, color, lineWidth, dash)
  } else if (drawing.tool === 'ray') {
    strokeLine(ctx, pts[0], extendRight(pts[0], pts[1], width), color, lineWidth, dash)
  } else if (drawing.tool === 'channel') {
    strokeLine(ctx, pts[0], pts[1], color, lineWidth, dash)

    if (pts[2]) {
      const offset = pts[2].y - pts[0].y
      const a2 = { x: pts[0].x, y: pts[0].y + offset }
      const b2 = { x: pts[1].x, y: pts[1].y + offset }
      strokeLine(ctx, a2, b2, color, lineWidth, dash)

      // A wash between the rails, so the channel reads as a band.
      ctx.save()
      ctx.globalAlpha = 0.1
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      ctx.lineTo(pts[1].x, pts[1].y)
      ctx.lineTo(b2.x, b2.y)
      ctx.lineTo(a2.x, a2.y)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  } else if (drawing.tool === 'vline') {
    strokeLine(ctx, { x: pts[0].x, y: 0 }, { x: pts[0].x, y: height }, color, lineWidth, dash)
  } else if (drawing.tool === 'text') {
    paintNote(ctx, drawing, pts[0], selected)
  } else if (drawing.tool === 'rect') {
    fillBox(ctx, pts[0], pts[1], color, 0.12)
    strokeBox(ctx, pts[0], pts[1], color, lineWidth, dash)
  } else if (drawing.tool === 'measure') {
    paintMeasure(ctx, drawing, pts, env, size)
  } else if (drawing.tool === 'long' || drawing.tool === 'short') {
    paintPosition(ctx, drawing, pts, env, size)
  } else if (drawing.tool === 'fib' || drawing.tool === 'fibext') {
    strokeLine(ctx, pts[0], pts[1], color, 1, [4, 4])
    if (pts[2]) strokeLine(ctx, pts[1], pts[2], color, 1, [4, 4])
    paintFib(ctx, drawing, pts, lineWidth, env)
  } else {
    strokeLine(ctx, pts[0], pts[1], color, lineWidth, dash)
  }

  if (selected) drawHandles(ctx, pts, color)
}

/**
 * A primitive rendering every drawing on the pane.
 *
 * `stateRef.current` carries `{ drawings, draft, selectedId, candles }`; the
 * owner mutates it and calls `requestUpdate()`.
 */
export function createDrawingPrimitive(stateRef) {
  let chart = null
  let series = null
  let requestUpdate = null

  const renderer = {
    draw(target) {
      // Media coordinate space: CSS pixels, matching what the hit-testing and
      // the mouse handlers work in. The bitmap space would need every
      // coordinate scaled by device pixel ratio for no gain here.
      target.useMediaCoordinateSpace((scope) => {
        const state = stateRef.current
        if (!chart || !series || !state) return

        // `context`, not `ctx` - the rendering scope names it in full, and
        // destructuring the wrong key yields undefined rather than an error,
        // so the layer silently drew nothing at all.
        const { context: ctx, mediaSize } = scope
        const view = priceView(series, state.scale)
        const project = makeProjector({ chart, series: view, candles: state.candles })
        const env = {
          yAt: (price) => view.priceToCoordinate(price),
          // Labels are given prices and print what the scale counts.
          format: (price) => state.format(price * state.scale),
          barSeconds: state.barSeconds,
        }

        for (const d of state.hidden ? [] : state.drawings) {
          const pts = d.points.map(project)
          if (pts.some((p) => !p)) continue
          paint(ctx, d, pts, mediaSize, d.id === state.selectedId, false, env)
        }

        /*
         * The one under construction, dashed so it reads as provisional.
         *
         * Its anchors and the point under the pointer are joined only here,
         * for drawing - the draft itself keeps them apart so a click can never
         * mistake the preview for a placed anchor.
         */
        const draft = state.draft
        if (draft?.points?.length) {
          const live = draft.preview ? [...draft.points, draft.preview] : draft.points
          const pts = live.map(project)
          if (!pts.some((p) => !p)) {
            paint(ctx, { ...draft, points: live }, pts, mediaSize, false, true, env)
          }
        }
      })
    },
  }

  const paneView = {
    renderer: () => renderer,
    zOrder: () => 'top',
  }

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
    paneViews: () => [paneView],
    updateAllViews: () => {},
    /** Called by the owner when the drawing state changes. */
    refresh: () => requestUpdate?.(),
  }
}
