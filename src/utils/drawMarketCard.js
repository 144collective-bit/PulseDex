import { CARD, DOWN, DOWN_TEXT, EDGE, FAINT, INK, RIGHT, SOFT, TEXT, UP, drawBackdrop, drawBrand, drawFrame, drawLive, drawScale, fitted, font, gradient, tagRoom, write } from './drawShareCard.js'
import { FALLING, FLOW, PULSE, paintPulse, plot } from './pulseChart.js'
import { metricText } from './shareCard.js'

/** The share image for one of the Home board's totals. */

const COLORS = { cap: PULSE, volume: FLOW, liquidity: PULSE, change: PULSE }
const PLOT = { x: EDGE, y: 306, w: 608, h: 258 }
/** The smallest part, in percent, with room for its name beside the ring. */
const NAMED = 3
const LIST = { left: 706, top: 128, bottom: 598 }

function drawHeadline(ctx, card, [from, to]) {
  ctx.save()
  ctx.letterSpacing = '2.4px'
  write(ctx, card.label.toUpperCase(), EDGE, 146, { weight: 700, size: 17, color: from })
  ctx.letterSpacing = '-3.5px'
  ctx.textAlign = 'left'
  const shown = fitted(ctx, card.value, PLOT.w, 800, 92, 56)
  ctx.fillStyle = gradient(ctx, [EDGE, 0, EDGE + ctx.measureText(shown).width, 0], [[0, '#fff'], [0.55, '#fff'], [1, to]])
  ctx.shadowColor = from
  ctx.shadowBlur = 60
  ctx.fillText(shown, EDGE - 3, 232)
  ctx.restore()
  ctx.textAlign = 'left'
  ctx.fillStyle = SOFT
  ctx.fillText(fitted(ctx, card.about, PLOT.w, 500, 18, 14), EDGE, 266)
}

function drawPlot(ctx, { points, chart, accent }, colors) {
  const bars = chart === 'bars'
  const label = (v) => metricText(accent, v)
  // The chart's own latest figure: over 7 days it is not the headline's.
  const now = label(points.at(-1).close)
  const p = plot(points, { ...PLOT, w: PLOT.w - (bars ? 74 : tagRoom(ctx, now)) }, chart)
  const end = p.points.at(-1)
  const right = PLOT.x + PLOT.w
  drawScale(ctx, p, label, { end: right, clearOf: bars ? null : end[1] })
  paintPulse(ctx, p, colors, { size: 1.5 })
  if (!bars) drawLive(ctx, end, now, right, colors)
}

/** Who holds what, for a total that has no history to draw. */
function drawRing(ctx, { parts }) {
  const [x, y, r] = [PLOT.x + PLOT.w / 2, 446, 104]
  const gap = parts.length > 1 ? 0.06 : 0
  let at = -Math.PI / 2
  parts.forEach(({ symbol, share, tint, stops }) => {
    const part = share / 100
    const turn = part * Math.PI * 2
    const paint = ctx.createConicGradient(at, x, y)
    stops.forEach(([stop, color]) => paint.addColorStop(stop * part, color))
    ctx.save()
    ctx.lineWidth = 34
    ctx.strokeStyle = paint
    ctx.shadowColor = tint
    ctx.shadowBlur = 26
    ctx.beginPath()
    ctx.arc(x, y, r, at + gap / 2, at + Math.max(gap / 2 + 0.012, turn - gap / 2))
    ctx.stroke()
    ctx.restore()
    if (share >= NAMED) {
      const middle = at + turn / 2
      const [dx, dy] = [Math.cos(middle), Math.sin(middle)]
      const align = Math.abs(dx) < 0.3 ? 'center' : dx > 0 ? 'left' : 'right'
      write(ctx, symbol, x + dx * (r + 30), y + dy * (r + 32) + 6, { weight: 700, size: 17, align })
    }
    at += turn
  })
  if (!parts.length) return
  write(ctx, parts[0].symbol, x, y + 2, { weight: 800, size: 34, align: 'center' })
  write(ctx, `holds ${parts[0].note}`, x, y + 30, { size: 17, color: SOFT, align: 'center' })
}

function drawParts(ctx, { parts, accent }, logos) {
  const { left, top, bottom } = LIST
  ctx.beginPath()
  ctx.roundRect(left - 24, top - 14, RIGHT - left + 24, bottom - top + 14, 22)
  ctx.fillStyle = gradient(ctx, [0, top, 0, bottom], [[0, 'rgba(255, 255, 255, 0.08)'], [1, 'rgba(255, 255, 255, 0.02)']])
  ctx.fill()
  ctx.strokeStyle = 'rgba(160, 195, 240, 0.17)'
  ctx.lineWidth = 1
  ctx.stroke()

  const row = (bottom - top) / Math.max(parts.length, 6)
  const end = RIGHT - 24
  parts.forEach((part, i) => {
    const y = top + row * i + row / 2 - 6
    const mark = { x: left + 22, r: 22 }
    ctx.save()
    ctx.fillStyle = gradient(ctx, [left, y + mark.r, left + mark.r * 2, y - mark.r], part.stops)
    ctx.shadowColor = part.tint
    ctx.shadowBlur = 22
    ctx.beginPath()
    ctx.arc(mark.x, y, mark.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(mark.x, y, mark.r - 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.clip()
    const logo = logos[i]
    if (logo) {
      const by = ((mark.r - 2) * 2) / Math.min(logo.width, logo.height)
      ctx.drawImage(logo, mark.x - (logo.width * by) / 2, y - (logo.height * by) / 2, logo.width * by, logo.height * by)
    } else {
      write(ctx, part.symbol.slice(0, 1), mark.x, y + 7, { weight: 800, size: 20, color: part.tint, align: 'center' })
    }
    ctx.restore()

    const from = left + 60
    const moved = accent === 'change'
    const tone = part.down ? DOWN_TEXT : UP
    write(ctx, part.symbol, from, y + 1, { weight: 800, size: 21 })
    ctx.font = font(500, 15)
    const note = ctx.measureText(part.note).width
    write(ctx, part.note, end, y, { size: 15, color: SOFT, align: 'right' })
    write(ctx, part.shown, end - note - 12, y + 1, { weight: 700, size: 21, color: moved ? tone : TEXT, align: 'right' })

    ctx.fillStyle = 'rgba(160, 195, 240, 0.12)'
    ctx.beginPath()
    ctx.roundRect(from, y + 14, end - from, 7, 3.5)
    ctx.fill()
    const long = Math.max(7, (end - from) * part.size)
    ctx.save()
    const lit = part.down ? DOWN : UP
    ctx.fillStyle = moved ? lit : gradient(ctx, [from, 0, from + long, 0], part.stops)
    ctx.shadowColor = moved ? lit : part.tint
    ctx.shadowBlur = 16
    ctx.beginPath()
    ctx.roundRect(from, y + 14, long, 7, 3.5)
    ctx.fill()
    ctx.restore()
  })
}

/**
 * @param {CanvasRenderingContext2D} ctx  Already scaled.
 * @param {object} card  From marketCard.
 * @param {{wordmark, logos}} art  Loaded pictures, or null for each.
 */
export function paintMarketCard(ctx, card, { wordmark, logos }, newCanvas) {
  const falling = card.accent === 'change' && card.value.startsWith('-')
  const colors = falling ? FALLING : COLORS[card.accent]
  drawBackdrop(ctx, null, CARD.width, newCanvas)
  drawFrame(ctx, CARD.width)
  drawBrand(ctx, wordmark, Date.now())
  drawHeadline(ctx, card, colors)
  if (card.chart) drawPlot(ctx, card, colors)
  else if (card.accent === 'liquidity') drawRing(ctx, card)
  else write(ctx, 'Price history is not available right now', PLOT.x + PLOT.w / 2, 430, { weight: 600, size: 20, color: FAINT, align: 'center' })
  drawParts(ctx, card, logos)
  write(ctx, card.chart ? `Core PulseChain tokens, last ${card.span}` : 'Core PulseChain tokens', EDGE, 638, { size: 16, color: SOFT })
  write(ctx, 'pulsedex.net', RIGHT, 638, { weight: 700, size: 16, align: 'right' })
}
