import { CARD, DOWN_TEXT, EDGE, FAINT, INK, RIGHT, SOFT, TEXT, UP, drawBackdrop, drawBrand, drawFrame, fitted, font, gradient, write } from './drawShareCard.js'
import { axisDate } from './shareCard.js'

/** The share image for one of the Home board's totals. */

const COLORS = { cap: ['#00e5ff', '#00ff9d'], volume: ['#d946ef', '#8b5cf6'], liquidity: ['#3b9dff', '#00e5ff'], change: ['#00ff9d', '#00e5ff'] }
const FALL = ['#ff4d6d', '#d946ef']
const PLOT = { left: EDGE, right: 640, top: 300, bottom: 560 }
const LIST = { left: 706, top: 128, bottom: 598 }

function drawHeadline(ctx, card, [from, to]) {
  ctx.save()
  ctx.letterSpacing = '2.4px'
  write(ctx, card.label.toUpperCase(), EDGE, 146, { weight: 700, size: 17, color: from })
  ctx.letterSpacing = '-3.5px'
  ctx.textAlign = 'left'
  const shown = fitted(ctx, card.value, PLOT.right - EDGE, 800, 92, 56)
  ctx.fillStyle = gradient(ctx, [EDGE, 0, EDGE + ctx.measureText(shown).width, 0], [[0, '#fff'], [0.55, '#fff'], [1, to]])
  ctx.shadowColor = from
  ctx.shadowBlur = 60
  ctx.fillText(shown, EDGE - 3, 232)
  ctx.restore()
  ctx.textAlign = 'left'
  ctx.fillStyle = SOFT
  ctx.fillText(fitted(ctx, card.about, PLOT.right - EDGE, 500, 18, 14), EDGE, 266)
}

function drawPlot(ctx, { series, times, chart }, [from, to]) {
  const { left, right, top, bottom } = PLOT
  const bars = chart === 'bars'
  let high = Math.max(...series)
  let low = bars ? 0 : Math.min(...series)
  if (high === low) [high, low] = [high + 1, low - 1]
  const y = (v) => top + ((high - v) / (high - low)) * (bottom - top)
  const x = (i) => left + (i / (series.length - 1)) * (right - left - 14)

  ctx.fillStyle = 'rgba(148, 180, 220, 0.09)'
  for (let i = 0; i < 4; i += 1) ctx.fillRect(left, top + ((bottom - top) * i) / 3, right - left, 1)

  ctx.save()
  ctx.shadowColor = from
  if (bars) {
    const step = (right - left) / series.length
    ctx.fillStyle = gradient(ctx, [0, top, 0, bottom], [[0, from], [1, `${to}55`]])
    ctx.shadowBlur = 18
    ctx.beginPath()
    series.forEach((v, i) => {
      const tall = Math.max(2, bottom - y(v))
      const wide = Math.max(1, step * 0.66)
      ctx.roundRect(left + step * i + (step - wide) / 2, bottom - tall, wide, tall, [Math.min(4, wide / 2), Math.min(4, wide / 2), 0, 0])
    })
    ctx.fill()
  } else {
    const trace = () => {
      ctx.beginPath()
      series.forEach((v, i) => ctx.lineTo(x(i), y(v)))
    }
    trace()
    ctx.lineTo(x(series.length - 1), bottom)
    ctx.lineTo(left, bottom)
    ctx.fillStyle = gradient(ctx, [0, top, 0, bottom], [[0, `${from}55`], [1, `${from}00`]])
    ctx.fill()
    trace()
    ctx.strokeStyle = gradient(ctx, [left, 0, right, 0], [[0, to], [1, from]])
    ctx.lineWidth = 3.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowBlur = 34
    ctx.stroke()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(x(series.length - 1), y(series.at(-1)), 6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  const ends = times.map((time) => ({ time }))
  write(ctx, axisDate(times[0], ends), left, bottom + 26, { size: 14, color: FAINT })
  write(ctx, axisDate(times.at(-1), ends), right, bottom + 26, { size: 14, color: FAINT, align: 'right' })
}

/** Who holds what, for a total that has no history to draw. */
function drawRing(ctx, { parts }) {
  const [x, y, r] = [(PLOT.left + PLOT.right) / 2, 442, 118]
  const gap = parts.length > 1 ? 0.035 : 0
  let at = -Math.PI / 2
  ctx.save()
  ctx.lineWidth = 34
  parts.forEach(({ share, tint }) => {
    const turn = (share / 100) * Math.PI * 2
    ctx.strokeStyle = tint
    ctx.shadowColor = tint
    ctx.shadowBlur = 26
    ctx.beginPath()
    ctx.arc(x, y, r, at + gap / 2, at + Math.max(gap / 2 + 0.012, turn - gap / 2))
    ctx.stroke()
    at += turn
  })
  ctx.restore()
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
    ctx.fillStyle = part.tint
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
    ctx.fillStyle = moved ? tone : part.tint
    ctx.beginPath()
    ctx.roundRect(from, y + 14, Math.max(7, (end - from) * part.size), 7, 3.5)
    ctx.fill()
  })
}

/**
 * @param {CanvasRenderingContext2D} ctx  Already scaled.
 * @param {object} card  From marketCard.
 * @param {{wordmark, logos}} art  Loaded pictures, or null for each.
 */
export function paintMarketCard(ctx, card, { wordmark, logos }, newCanvas) {
  const falling = card.accent === 'change' && card.value.startsWith('-')
  const colors = falling ? FALL : COLORS[card.accent]
  drawBackdrop(ctx, null, CARD.width, newCanvas)
  drawFrame(ctx, CARD.width)
  drawBrand(ctx, wordmark, Date.now())
  drawHeadline(ctx, card, colors)
  if (card.chart) drawPlot(ctx, card, colors)
  else if (card.accent === 'liquidity') drawRing(ctx, card)
  else write(ctx, 'Price history is not available right now', (PLOT.left + PLOT.right) / 2, 430, { weight: 600, size: 20, color: FAINT, align: 'center' })
  drawParts(ctx, card, logos)
  write(ctx, card.chart ? `Core PulseChain tokens, last ${card.span}` : 'Core PulseChain tokens', EDGE, 638, { size: 16, color: SOFT })
  write(ctx, 'pulsedex.net', RIGHT, 638, { weight: 700, size: 16, align: 'right' })
}
