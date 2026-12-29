/**
 * How each drawing looks: light on glass.
 *
 * A line is a bright core with a soft bloom round it, its colour running from
 * one anchor to the other. Fills are washes that fade away from their edge, and
 * figures sit together on one card rather than as loose labels.
 *
 * The bloom is a few wide, faint strokes rather than a canvas shadow. Shadows
 * are blurred again on every frame, and a chart repaints on every pointer move.
 */

import {
  FIB_PRIORITY,
  GOLDEN_ZONE,
  LINE_STYLES,
  channelOffset,
  fibPrices,
  fibSpan,
  isFib,
  measureStats,
  noteBox,
  positionStats,
  spreadLabels,
} from '../../utils/chartDrawings'
import { formatDuration } from '../../utils/chartFormat'

export const FONT = "'JetBrains Mono', ui-monospace, monospace"
export const GAIN = '#00ff9d'
export const LOSS = '#f43f5e'
const GOLD = '#fbbf24'
const INK = '#e8eef8'
const MUTED = '#8b9bb4'

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const alpha = (hex, a) => `rgba(${channels(hex).join(',')},${a})`
const lighten = (hex, by) => `rgb(${channels(hex).map((c) => Math.round(c + (255 - c) * by)).join(',')})`

/** Colour running from one point to another. A gradient of no length paints nothing. */
function along(ctx, a, b, stops) {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return stops.at(-1)[1]
  const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
  for (const [at, color] of stops) g.addColorStop(at, color)
  return g
}

/** A line's colour: its pair if it has one, else itself warming towards white. */
const inkOf = (ctx, a, b, { color, color2 }) =>
  along(ctx, a, b, [[0, color], [1, color2 || lighten(color, 0.3)]])

/** Stroke the current path as light. `glow` is how lit it is: 0 for none. */
function strokeLit(ctx, ink, width, { dash = null, glow = 1 } = {}) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = ink
  for (const [spread, strength] of [[11, 0.045], [5, 0.11]]) {
    ctx.globalAlpha = Math.min(1, strength * glow)
    ctx.lineWidth = width + spread
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.lineWidth = width
  if (dash) ctx.setLineDash(dash)
  ctx.stroke()
  // The hot centre of the tube. Below this width it would be all there is.
  if (!dash && width >= 1.5) {
    ctx.globalAlpha = 0.42
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = width * 0.32
    ctx.stroke()
  }
  ctx.restore()
}

function trace(ctx, a, b) {
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
}

function boxOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }
}

function traceBox(ctx, a, b, radius = 4) {
  const r = boxOf(a, b)
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(radius, r.w / 2, r.h / 2))
}

/** A wash strongest at one edge and nearly gone at the other. */
function wash(ctx, a, b, from, to, strong, weak) {
  ctx.fillStyle = along(ctx, from, to, [[0, strong], [1, weak]])
  const r = boxOf(a, b)
  ctx.fillRect(r.x, r.y, r.w, r.h)
}

function arrowHead(ctx, tip, tail, color, width) {
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x)
  const size = 7 + width * 2
  ctx.save()
  ctx.translate(tip.x, tip.y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(2, 0)
  ctx.lineTo(-size, -size * 0.5)
  ctx.lineTo(-size * 0.7, 0)
  ctx.lineTo(-size, size * 0.5)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function drawHandles(ctx, points, colorAt) {
  ctx.save()
  points.forEach((p, i) => {
    const color = colorAt(i)
    const ring = (r, fill) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
    }
    ring(10, alpha(color, 0.16))
    ring(5.5, color)
    ring(3.9, '#0a0f18')
    ring(1.7, '#ffffff')
  })
  ctx.restore()
}

/** One dark glass panel, lit along its top edge. */
export function glass(ctx, x, y, w, h, radius, accent) {
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 4
  ctx.fillStyle = along(ctx, { x, y }, { x, y: y + h }, [[0, 'rgba(24,33,50,0.95)'], [1, 'rgba(9,13,21,0.95)']])
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.lineWidth = 1
  ctx.strokeStyle = along(ctx, { x, y }, { x, y: y + h }, [[0, alpha(accent, 0.6)], [1, 'rgba(255,255,255,0.1)']])
  ctx.beginPath()
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius)
  ctx.stroke()
  ctx.restore()
}

const PAD = 10

/**
 * A card of figures, in columns, kept on the plot.
 *
 * Drawings run off the edges all the time; a figure that goes with them is one
 * the reader has to scroll to find. `place` is told the size and says where.
 */
function card(ctx, rows, place, { accent, size, env }) {
  ctx.save()
  const fontOf = (cell) => `${cell.big ? 700 : 600} ${cell.big ? 14 : 10.5}px ${FONT}`
  const widthOf = (cell) => {
    ctx.font = fontOf(cell)
    return ctx.measureText(cell.text).width
  }
  const columns = []
  for (const row of rows) {
    if (row.length > 1) row.forEach((cell, i) => { columns[i] = Math.max(columns[i] || 0, widthOf(cell)) })
  }
  const table = columns.reduce((sum, c) => sum + c, 0) + Math.max(0, columns.length - 1) * 10
  const inner = Math.max(table, ...rows.filter((r) => r.length === 1).map((r) => widthOf(r[0])))
  const heights = rows.map((r) => (r.some((c) => c.big) ? 20 : 15))
  const w = Math.ceil(inner) + PAD * 2
  const h = heights.reduce((a, b) => a + b, 0) + 12

  const at = place(w, h)
  const x = Math.round(Math.max(4, Math.min(size.width - w - 4, at.x)))
  const y = Math.round(Math.max(env.top, Math.min(size.height - h - 4, at.y)))
  env.cover(x, y, w, h)
  glass(ctx, x, y, w, h, 9, accent)

  ctx.textBaseline = 'middle'
  let line = y + 6
  rows.forEach((row, r) => {
    let left = x + PAD
    row.forEach((cell, i) => {
      ctx.font = fontOf(cell)
      ctx.fillStyle = cell.color || INK
      // Figures line up on the right of their column; names on the left.
      ctx.textAlign = i > 0 ? 'right' : 'left'
      ctx.fillText(cell.text, i > 0 ? left + columns[i] : left, line + heights[r] / 2 + 0.5)
      left += (columns[i] || 0) + 10
    })
    line += heights[r]
  })
  ctx.restore()
}

const signed = (n) => (n >= 0 ? '+' : '−')
const percent = (share) => `${(share * 100).toFixed(2)}%`
const moveColor = (n) => (n >= 0 ? GAIN : LOSS)

/** What a line covers: how far, how much, over how many candles. */
function lineCard(ctx, drawing, pts, env, size) {
  const { change, pct, bars } = measureStats(drawing.points, env.candles)
  const rows = [
    [{ text: `${signed(change)}${Math.abs(pct ?? 0).toFixed(2)}%`, color: moveColor(change), big: true }],
    [{ text: `${signed(change)}${env.format(Math.abs(change))}${bars === null ? '' : `, ${bars} bars`}`, color: MUTED }],
  ]
  const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
  // Under the falling side of the line, so it never lies across it.
  const rising = (pts[1].y - pts[0].y) * (pts[1].x - pts[0].x) < 0
  card(ctx, rows, (w) => ({ x: rising ? mid.x + 14 : mid.x - w - 14, y: mid.y + 12 }), {
    accent: drawing.color, size, env,
  })
}

function paintNote(ctx, drawing, at, lit) {
  const box = noteBox(drawing.text, at)
  ctx.save()
  ctx.beginPath()
  ctx.arc(at.x, at.y, 7, 0, Math.PI * 2)
  ctx.fillStyle = alpha(drawing.color, 0.2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(at.x, at.y, 2.6, 0, Math.PI * 2)
  ctx.fillStyle = drawing.color
  ctx.fill()
  glass(ctx, box.x, box.y, box.width, box.height, 7, drawing.color)
  if (lit) {
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.width, box.height, 7)
    strokeLit(ctx, drawing.color, 1, { glow: 1.6 })
  }
  ctx.font = `600 12px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillStyle = inkOf(ctx, box, { x: box.x + box.width, y: box.y }, drawing)
  ctx.fillText(drawing.text, box.x + 8, box.y + box.height / 2 + 0.5)
  ctx.restore()
}

function paintFib(ctx, drawing, pts, width, glow, env, size) {
  const levels = fibPrices(drawing.tool, drawing.points, drawing.levels)
    .map((l) => ({ ...l, y: env.yAt(l.price) }))
    .filter((l) => l.y !== null)
  const { from, to } = fibSpan(pts)
  const left = { x: from, y: 0 }
  const right = { x: to, y: 0 }

  levels.forEach((l, i) => {
    const next = levels[i + 1]
    if (!next) return
    wash(ctx, { x: from, y: l.y }, { x: to, y: next.y }, left, right,
      alpha(next.color, drawing.fill), alpha(next.color, drawing.fill * 0.3))
  })

  // Where a pullback most often turns, and so where the eye should land.
  const zone = GOLDEN_ZONE.map((level) => levels.find((l) => l.level === level))
  if (drawing.tool === 'fib' && zone.every(Boolean)) {
    const [a, b] = zone
    wash(ctx, { x: from, y: a.y }, { x: to, y: b.y }, left, right, alpha(GOLD, 0.34), alpha(GOLD, 0.1))
  }

  for (const l of levels) {
    const golden = drawing.tool === 'fib' && GOLDEN_ZONE.includes(l.level)
    trace(ctx, { x: from, y: l.y }, { x: to, y: l.y })
    strokeLit(ctx, along(ctx, left, right, [[0, l.color], [1, alpha(l.color, 0.55)]]),
      Math.max(1, width - 0.5), { glow: golden ? glow * 1.5 : glow * 0.7 })
  }

  // Tags stand clear of the levels, each joined to its own by a thread.
  const seen = levels.filter((l) => l.y > -10 && l.y < size.height + 10)
  const placed = spreadLabels(
    seen.map((l) => ({ ...l, rank: FIB_PRIORITY.indexOf(l.level) })), 17, env.top + 9, size.height - 11
  )
  ctx.save()
  ctx.font = `600 10.5px ${FONT}`
  ctx.textBaseline = 'middle'
  const text = (l) => `${l.level}  ${env.format(l.price)}`
  const w = Math.max(0, ...placed.map((l) => ctx.measureText(text(l)).width)) + 14
  const x = Math.max(4, Math.min(to + 14, size.width - w - 4))
  for (const l of placed) {
    if (x > to) {
      ctx.beginPath()
      ctx.moveTo(to, l.y)
      ctx.bezierCurveTo(to + 8, l.y, x - 8, l.at, x, l.at)
      ctx.strokeStyle = alpha(l.color, 0.6)
      ctx.lineWidth = 1
      ctx.stroke()
    }
    env.cover(x, l.at - 7.5, w, 15)
    ctx.beginPath()
    ctx.roundRect(x, l.at - 7.5, w, 15, 4)
    ctx.fillStyle = 'rgba(9,13,21,0.9)'
    ctx.fill()
    ctx.fillStyle = alpha(l.color, 0.16)
    ctx.fill()
    ctx.fillStyle = l.color
    ctx.fillRect(x, l.at - 4.5, 2, 9)
    ctx.fillText(text(l), x + 8, l.at + 0.5)
  }
  ctx.restore()
}

function paintMeasure(ctx, drawing, pts, glow, env, size) {
  const { change, pct, bars, seconds, volume } = measureStats(drawing.points, env.candles)
  const color = moveColor(change)
  const [a, b] = pts
  wash(ctx, a, b, { x: 0, y: b.y }, { x: 0, y: a.y }, alpha(color, 0.26), alpha(color, 0.05))
  traceBox(ctx, a, b)
  strokeLit(ctx, alpha(color, 0.75), 1, { glow })

  // Which way it went, down the middle.
  const mid = (a.x + b.x) / 2
  if (Math.abs(b.y - a.y) > 24) {
    trace(ctx, { x: mid, y: a.y }, { x: mid, y: b.y })
    strokeLit(ctx, color, 1.2, { glow: 0.6 })
    arrowHead(ctx, { x: mid, y: b.y }, { x: mid, y: a.y }, color, 1)
  }

  const traded = env.formatVolume(volume)
  const rows = [
    [{ text: `${signed(change)}${Math.abs(pct ?? 0).toFixed(2)}%`, color, big: true }],
    [{ text: `${signed(change)}${env.format(Math.abs(change))}` }],
    [{ text: `${bars === null ? '' : `${bars} bars, `}${formatDuration(seconds)}`, color: MUTED }],
    ...(traded ? [[{ text: `Volume ${traded}`, color: MUTED }]] : []),
  ]
  card(ctx, rows, (w, h) => ({ x: mid - w / 2, y: b.y <= a.y ? b.y - h - 8 : b.y + 8 }), {
    accent: color, size, env,
  })
}

function paintPosition(ctx, drawing, pts, glow, env, size) {
  const [entry, target, stop] = pts
  const { reward, risk, ratio } = positionStats(drawing.points)
  const corner = { x: target.x, y: entry.y }
  const { fill } = drawing

  const side = (edge, color) => {
    wash(ctx, { x: entry.x, y: edge.y }, corner, { x: 0, y: edge.y }, { x: 0, y: entry.y },
      alpha(color, Math.min(0.6, fill * 2.2)), alpha(color, fill * 0.5))
    trace(ctx, { x: entry.x, y: edge.y }, edge)
    strokeLit(ctx, along(ctx, entry, corner, [[0, alpha(color, 0.5)], [1, color]]), 1.5, { glow })
  }
  side(target, GAIN)
  side(stop, LOSS)
  trace(ctx, entry, corner)
  strokeLit(ctx, INK, 1.2, { glow: 0.5, dash: [5, 4] })

  const priced = (name, price, tail, color) => [
    { text: name, color: MUTED }, { text: env.format(price) }, { text: tail, color },
  ]
  const [at, goal, out] = drawing.points
  const rows = [
    [{
      text: `${drawing.tool === 'long' ? 'Long' : 'Short'}  ${ratio === null ? 'no risk set' : `${ratio.toFixed(2)} : 1`}`,
      color: drawing.tool === 'long' ? GAIN : LOSS, big: true,
    }],
    priced('Target', goal.price, `+${percent(reward)}`, GAIN),
    priced('Entry', at.price, '', MUTED),
    priced('Stop', out.price, `−${percent(risk)}`, LOSS),
  ]
  const [near, far] = [Math.min(entry.x, target.x), Math.max(entry.x, target.x)]
  card(ctx, rows, (w, h) => {
    const y = entry.y - h / 2
    if (far + w + 12 < size.width) return { x: far + 10, y }
    if (near - w - 10 > 4) return { x: near - w - 10, y }
    // Over the shape itself, on the target's side and clear of the entry handle.
    return { x: (near + far - w) / 2, y: target.y < entry.y ? entry.y - h - 14 : entry.y + 14 }
  }, { accent: drawing.tool === 'long' ? GAIN : LOSS, size, env })
}

/** Where a ray from `a` through `b` leaves the plot, whichever way it points. */
function extendRay(a, b, { width, height }) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0) return { x: b.x, y: dy === 0 ? b.y : dy > 0 ? height : 0 }
  const x = dx > 0 ? Math.max(width, b.x) : Math.min(0, b.x)
  return { x, y: b.y + (dy / dx) * (x - b.x) }
}

/** The points each shape needs before there is anything to draw. */
const MIN_POINTS = { hline: 1, vline: 1, text: 1, long: 3, short: 3 }

/** Tools whose handles take the colours of what they mean. */
const HANDLE_COLORS = {
  long: [INK, GAIN, LOSS], short: [INK, GAIN, LOSS], fib: [INK, INK], fibext: [INK, INK, INK], measure: [INK, INK],
}

/**
 * Paint one drawing. Shared by the saved set and the one being drawn.
 *
 * `mode` is 'rest', 'hover', 'selected' or 'ghost'; `beat`, from 0 to 1, is how
 * far the light that greets a new drawing has run along it.
 *
 * The guard is not defensive padding: a shape mid-draw has fewer points than
 * its finished form, so between the first click and the second a trend line
 * arrives here with one. Reaching for the missing second point threw inside
 * the library's own render loop, which took the whole page down rather than
 * skipping a frame.
 */
export function paintDrawing(ctx, drawing, pts, size, mode, env, beat = null) {
  const ghost = mode === 'ghost'
  const live = ghost || mode === 'selected'
  if (pts.length < (MIN_POINTS[drawing.tool] ?? 2)) {
    if (ghost) drawHandles(ctx, pts.slice(0, 1), () => drawing.color)
    return
  }

  const { width, height } = size
  const glow = { rest: 1, hover: 2.1, selected: 1.8, ghost: 1.2 }[mode]
  const weight = (drawing.width || 1.5) + (mode === 'selected' ? 0.4 : 0)
  // A shape being placed is always dashed, whatever style it will end up with.
  const dash = ghost ? [6, 5] : LINE_STYLES.find((l) => l.id === drawing.lineStyle)?.dash || null
  const [a, b, c] = pts
  const { tool, color } = drawing
  const colorAt = (i) => HANDLE_COLORS[tool]?.[i] || (i === 1 && drawing.color2) || color

  const line = (from, to, ink = inkOf(ctx, from, to, drawing)) => {
    trace(ctx, from, to)
    strokeLit(ctx, ink, weight, { dash, glow })
    if (beat !== null) runLight(ctx, from, to, beat, weight)
  }

  if (tool === 'hline') {
    line({ x: 0, y: a.y }, { x: width, y: a.y })
  } else if (tool === 'vline') {
    line({ x: a.x, y: 0 }, { x: a.x, y: height })
  } else if (tool === 'ray') {
    const end = extendRay(a, b, size)
    // Coloured over the stretch that was drawn; the rest carries on in the last.
    line(a, end, inkOf(ctx, a, b, drawing))
  } else if (tool === 'channel') {
    if (c) {
      const offset = channelOffset(pts)
      const [a2, b2] = [a, b].map((p) => ({ x: p.x, y: p.y + offset }))
      ctx.save()
      ctx.beginPath()
      for (const p of [a, b, b2, a2]) ctx.lineTo(p.x, p.y)
      ctx.closePath()
      ctx.fillStyle = along(ctx, a, b, [[0, alpha(color, drawing.fill * 0.6)], [1, alpha(drawing.color2 || color, drawing.fill * 1.3)]])
      ctx.fill()
      // The middle of the channel, where price tends to pause.
      const middle = [a, b].map((p) => ({ x: p.x, y: p.y + offset / 2 }))
      trace(ctx, ...middle)
      ctx.setLineDash([3, 5])
      ctx.lineWidth = 1
      ctx.globalAlpha = 0.55
      ctx.strokeStyle = inkOf(ctx, a, b, drawing)
      ctx.stroke()
      ctx.restore()
      line(a2, b2)
    }
    line(a, b)
  } else if (tool === 'text') {
    paintNote(ctx, drawing, a, mode === 'selected' || mode === 'hover')
  } else if (tool === 'rect') {
    traceBox(ctx, a, b)
    ctx.fillStyle = along(ctx, a, b, [[0, alpha(color, drawing.fill * 1.4)], [1, alpha(drawing.color2 || color, drawing.fill * 0.5)]])
    ctx.fill()
    strokeLit(ctx, inkOf(ctx, a, b, drawing), weight, { dash, glow })
    if (beat !== null) {
      ctx.save()
      traceBox(ctx, a, b)
      strokeBeat(ctx, a, b, beat, weight)
      ctx.restore()
    }
  } else if (tool === 'measure') {
    paintMeasure(ctx, drawing, pts, glow, env, size)
  } else if (tool === 'long' || tool === 'short') {
    paintPosition(ctx, drawing, pts, glow, env, size)
  } else if (isFib(tool)) {
    for (const [from, to] of [[a, b], [b, c]]) {
      if (!to) continue
      trace(ctx, from, to)
      strokeLit(ctx, alpha('#e8eef8', 0.55), 1, { dash: [3, 4], glow: 0 })
    }
    paintFib(ctx, drawing, pts, weight, glow, env, size)
  } else {
    line(a, b)
    if (Math.hypot(b.x - a.x, b.y - a.y) > 12) {
      if (drawing.ends === 'arrow' || drawing.ends === 'both') arrowHead(ctx, b, a, drawing.color2 || lighten(color, 0.3), weight)
      if (drawing.ends === 'both') arrowHead(ctx, a, b, color, weight)
    }
  }

  if (live && ['trend', 'ray', 'channel'].includes(tool)) lineCard(ctx, drawing, pts, env, size)
  if (live) drawHandles(ctx, pts, colorAt)
}

/** The light itself, as a stroke of whatever path is current. */
function strokeBeat(ctx, a, b, beat, weight) {
  const head = beat * 1.4 - 0.2
  const clamp = (n) => Math.min(1, Math.max(0, n))
  ctx.strokeStyle = along(ctx, a, b, [
    [clamp(head - 0.2), 'rgba(255,255,255,0)'],
    [clamp(head), `rgba(255,255,255,${head > 0 && head < 1 ? 1 : 0})`],
    [clamp(head + 0.06), 'rgba(255,255,255,0)'],
  ])
  ctx.lineCap = 'round'
  for (const [spread, strength] of [[8, 0.22], [1, 0.95]]) {
    ctx.globalAlpha = strength
    ctx.lineWidth = weight + spread
    ctx.stroke()
  }
}

function runLight(ctx, a, b, beat, weight) {
  ctx.save()
  trace(ctx, a, b)
  strokeBeat(ctx, a, b, beat, weight)
  ctx.restore()
}
