import { barStep, isFib, logicalAtTime } from '../../utils/chartDrawings'
import { formatVolumeAxis } from '../../utils/chartFormat'
import { EDGE, FAINT, RIGHT, SOFT, TEXT, drawLive, drawScale, tagRoom, write } from '../../utils/drawShareCard'
import { volumeProfile } from '../../utils/indicators'
import { PULSE, paintPulse, plot } from '../../utils/pulseChart'
import { chartPrice } from '../../utils/shareCard'
import { paintDrawing } from '../chart/drawingPaint'

/**
 * A share card's chart with the reader's own drawings and indicators on it.
 *
 * In the browser only: links are drawn on the server, which has neither.
 */

/** The foot of the chart, where the dates go beneath. */
const FLOOR = 480
const TOP = 238
const STRIP = { y: 418, h: 62 }

/** How much larger a drawing's lines and words are here than on the chart. */
const ZOOM = 1.3

/** How far past the candles the scale will stretch, as a share of their range. */
const STRETCH = 0.25

const extent = (candles) => [Math.min(...candles.map((c) => c.low)), Math.max(...candles.map((c) => c.high))]

/** The scale's furthest reach for these candles. */
function limits(candles) {
  const [low, high] = extent(candles)
  const more = (high - low) * STRETCH
  return [low - more, high + more]
}

/** Whether any of a drawing can be on a card showing these candles. */
export function reaches({ tool, points }, candles) {
  const [from, to] = [candles[0].time, candles.at(-1).time + barStep(candles)]
  const [low, high] = limits(candles)
  const times = points.map((p) => p.time)
  const prices = points.map((p) => p.price)
  const inTime = Math.min(...times) <= to && Math.max(...times) >= from
  const inPrice = Math.min(...prices) <= high && Math.max(...prices) >= low
  if (tool === 'hline') return inPrice
  if (tool === 'vline') return inTime
  // These run on to the right of where they were placed, and can come back into range.
  if (tool === 'ray' || isFib(tool)) return Math.min(...times) <= to
  return inTime && inPrice
}

/** Prices just past the candles that the scale should still take in. */
function nearby(candles, drawings, overlays) {
  const [low, high] = limits(candles)
  const [from, to] = [candles[0].time, candles.at(-1).time]
  const inside = (time) => time >= from && time <= to
  const prices = [
    ...drawings.flatMap((d) => d.points.filter((p) => d.tool === 'hline' || inside(p.time)).map((p) => p.price)),
    ...overlays.flatMap((s) => s.lines.flatMap((l) => l.points.filter((p) => inside(p.time)).map((p) => p.value))),
  ]
  return prices.filter((v) => v >= low && v <= high)
}

/** A study's line, a stretch at a time: its colour can change along the way. */
function strokeLine(ctx, { points, color, width, dashed }, xOf, yOf) {
  ctx.save()
  ctx.lineWidth = width * 1.35
  ctx.lineCap = dashed ? 'butt' : 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash(dashed ? [7, 6] : [])
  for (let i = 0; i < points.length - 1;) {
    const ink = points[i].color || color
    ctx.beginPath()
    ctx.moveTo(xOf(points[i].time), yOf(points[i].value))
    do {
      i += 1
      ctx.lineTo(xOf(points[i].time), yOf(points[i].value))
    } while (i < points.length - 1 && (points[i].color || color) === ink)
    if (ink === 'transparent') continue
    ctx.strokeStyle = ink
    ctx.shadowColor = ink
    ctx.shadowBlur = 14
    ctx.stroke()
  }
  ctx.restore()
}

/** The wash between two edges, in the colour of whichever is on top. */
function fillBetween(ctx, points, xOf, yOf, [over, under], strength) {
  ctx.save()
  ctx.globalAlpha = strength
  for (let i = 0; i < points.length - 1; i += 1) {
    const [p, q] = [points[i], points[i + 1]]
    ctx.fillStyle = p.a >= p.b ? over : under
    ctx.beginPath()
    ctx.moveTo(xOf(p.at), yOf(p.a))
    ctx.lineTo(xOf(q.at) + 0.4, yOf(q.a))
    ctx.lineTo(xOf(q.at) + 0.4, yOf(q.b))
    ctx.lineTo(xOf(p.at), yOf(p.b))
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** What lies under the candles: a cloud, a pair of bands, or volume by price. */
function paintUnder(ctx, { overlays, profile }, candles, p, xAt, xOf) {
  for (const { kind, cloud, lines, inks } of overlays) {
    if (kind === 'ichimoku') {
      const points = cloud.filter((c) => c.a !== null && c.b !== null).map((c) => ({ at: c.index, a: c.a, b: c.b }))
      fillBetween(ctx, points, xAt, p.yOf, [inks.up, inks.down], 0.16)
    } else if (kind === 'bollinger' || kind === 'vwap') {
      const [, upper, lower] = lines
      const points = upper.points.map((u, i) => ({ at: u.time, a: u.value, b: lower.points[i].value }))
      fillBetween(ctx, points, xOf, p.yOf, [inks.line, inks.line], 0.08)
    }
  }
  const volume = profile && volumeProfile(candles, profile.rows, profile.area)
  if (!volume || !(volume.peak > 0)) return
  ctx.save()
  volume.bins.forEach((bin, i) => {
    let x = p.box.x
    const [y, tall] = [p.yOf(bin.to), Math.max(1, p.yOf(bin.from) - p.yOf(bin.to) - 1)]
    ctx.globalAlpha = i >= volume.low && i <= volume.high ? 0.3 : 0.14
    for (const side of ['up', 'down']) {
      const wide = (bin[side] / volume.peak) * p.box.w * 0.22
      ctx.fillStyle = profile.inks[side]
      ctx.fillRect(x, y, wide, tall)
      x += wide
    }
  })
  ctx.restore()
}

function paintOverlays(ctx, overlays, p, xOf) {
  for (const { lines } of overlays) {
    for (const line of lines) {
      if (!line.dots) {
        strokeLine(ctx, line, xOf, p.yOf)
        continue
      }
      for (const point of line.points) {
        ctx.fillStyle = point.color || line.color
        ctx.beginPath()
        ctx.arc(xOf(point.time), p.yOf(point.value), 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

function paintDrawings(ctx, drawings, { history, unit }, p, xAt) {
  const { box } = p
  const size = { width: box.w / ZOOM, height: (p.foot - box.y) / ZOOM }
  const yAt = (price) => (p.yOf(price) - box.y) / ZOOM
  const env = {
    cover: () => {},
    yAt,
    format: (price) => chartPrice(price, unit),
    candles: history,
    formatVolume: formatVolumeAxis,
    top: 0,
  }
  ctx.translate(box.x, box.y)
  ctx.scale(ZOOM, ZOOM)
  for (const drawing of drawings) {
    const points = drawing.points.map(({ time, price }) => ({ x: (xAt(logicalAtTime(history, time)) - box.x) / ZOOM, y: yAt(price) }))
    ctx.save()
    // Each is drawn as the chart's own layer leaves the canvas, not the card.
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    paintDrawing(ctx, drawing, points, size, 'rest', env)
    ctx.restore()
  }
}

/** The first study with a scale of its own, on a strip under the candles. */
function paintStrip(ctx, { label, lines, bands = [], inks }, box, slot, xOf) {
  const { y: top, h } = STRIP
  const values = lines.flatMap((l) => l.points.map((v) => v.value))
  if (lines.some((l) => l.bars)) values.push(0)
  // One level is a line to cross and may be off the scale; a pair is always in view.
  let low = Math.min(...values, ...(bands.length > 1 || bands[0] === 0 ? bands : []))
  let high = Math.max(...values, ...(bands.length > 1 || bands[0] === 0 ? bands : []))
  if (high === low) [low, high] = [low - 1, high + 1]
  const yOf = (v) => top + 6 + ((high - v) / (high - low)) * (h - 12)
  const seen = bands.filter((b) => b >= low && b <= high)

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(box.x, top, box.w, h, 9)
  ctx.fillStyle = 'rgba(150, 185, 235, 0.055)'
  ctx.fill()
  ctx.clip()
  if (seen.length > 1) {
    ctx.globalAlpha = 0.08
    ctx.fillStyle = inks.line
    ctx.fillRect(box.x, yOf(seen[0]), box.w, yOf(seen.at(-1)) - yOf(seen[0]))
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = 'rgba(150, 185, 235, 0.2)'
  for (const level of new Set([seen[0], seen.at(-1)])) if (level !== undefined) ctx.fillRect(box.x, yOf(level), box.w, 1)
  for (const line of lines) {
    if (!line.bars) {
      strokeLine(ctx, line, xOf, yOf)
      continue
    }
    const wide = Math.max(1, slot * 0.6)
    for (const { time, value, color } of line.points) {
      ctx.fillStyle = color
      ctx.fillRect(xOf(time) - wide / 2, Math.min(yOf(value), yOf(0)), wide, Math.max(1, Math.abs(yOf(value) - yOf(0))))
    }
  }

  // What it is and where it stands, on a dark ground so no line runs through it.
  const lead = lines.find((l) => !l.bars)
  const now = lead.print(lead.points.at(-1).value)
  ctx.font = '700 14px Inter, system-ui, sans-serif'
  const named = ctx.measureText(label).width
  ctx.fillStyle = 'rgba(6, 11, 22, 0.82)'
  ctx.beginPath()
  ctx.roundRect(box.x + 6, top + 5, named + ctx.measureText(now).width + 26, 22, 7)
  ctx.fill()
  write(ctx, label, box.x + 14, top + 21, { weight: 700, size: 14, color: lead.color })
  write(ctx, now, box.x + 22 + named, top + 21, { weight: 700, size: 14, color: TEXT })
  ctx.restore()

  if (seen.length > 1) for (const level of [seen[0], seen.at(-1)]) {
    write(ctx, String(level).replace('-', '−'), RIGHT, Math.min(top + h, Math.max(top + 11, yOf(level) + 5)), { size: 14, color: FAINT, align: 'right' })
  }
}

/** Which colour is which, in a row over the chart. */
function paintKey(ctx, items) {
  let x = EDGE + 5
  items.forEach(([label, color], i) => {
    ctx.font = '600 15px Inter, system-ui, sans-serif'
    const left = items.length - i
    // Room is kept for "+3 more" for as long as there could be any.
    if (x === Infinity) return
    if (x + ctx.measureText(label).width + 14 > RIGHT - (left > 1 ? 80 : 0)) {
      write(ctx, `+${left} more`, x - 4, 229, { weight: 600, size: 15, color: FAINT })
      x = Infinity
      return
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, 224, 4.5, 0, Math.PI * 2)
    ctx.fill()
    x += 32 + write(ctx, label, x + 11, 229, { weight: 600, size: 15, color: SOFT })
  })
}

/** Only the bars on the card, and no study that has nothing on them. */
function inWindow(studies, from) {
  return studies
    .map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, points: l.points.filter((p) => p.time >= from) })) }))
    .filter((s) => s.lines.some((l) => l.points.length))
}

export function paintSetup(ctx, card) {
  const { candles, unit, setup: { history, sides, drawings, studies } } = card
  const first = history.length - candles.length
  const overlays = inWindow(studies?.overlays || [], candles[0].time)
  const [strip] = inWindow(studies?.panes || [], candles[0].time).filter((s) => s.lines.some((l) => !l.bars && l.points.length))
  const profile = studies?.profile

  const now = chartPrice(candles.at(-1).close, unit)
  const key = [
    ...overlays.map(({ label, inks }) => [label, inks.line || inks.up]),
    ...(profile ? [[profile.label, profile.inks.line]] : []),
  ]
  const top = TOP + (key.length ? 10 : 0)
  const box = { x: EDGE, y: top, w: RIGHT - EDGE - tagRoom(ctx, now), h: (strip ? STRIP.y - 12 : FLOOR) - top }
  const p = plot(candles, box, 'candles', !strip, nearby(candles, drawings, overlays))
  const end = p.points.at(-1)
  // Drawings and clouds are placed by bar, which can be a part of one or none at all.
  const xAt = (logical) => p.xOf(logical - first)
  const bar = new Map(candles.map((c, i) => [c.time, p.xOf(i)]))
  const xOf = (time) => bar.get(time)

  drawScale(ctx, { ...p, floor: FLOOR }, (value) => chartPrice(value, unit), { end: RIGHT, clearOf: end[1] })
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y - 6, box.w, p.foot - box.y + 10)
  ctx.clip()
  paintUnder(ctx, { overlays, profile }, candles, p, xAt, xOf)
  ctx.restore()
  paintPulse(ctx, p, PULSE, { size: 1.5, volume: !strip, sides })
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y - 6, box.w, p.foot - box.y + 10)
  ctx.clip()
  paintOverlays(ctx, overlays, p, xOf)
  paintDrawings(ctx, drawings, { history, unit }, p, xAt)
  ctx.restore()
  if (strip) paintStrip(ctx, strip, box, p.slot, xOf)
  paintKey(ctx, key)
  drawLive(ctx, end, now, RIGHT, PULSE)
}
