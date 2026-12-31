import { formatCryptoPrice, formatPercent } from './formatters.js'
import { PULSE, niceTicks, paintPulse, plot, tidy } from './pulseChart.js'
import { axisDate, cardStamp, chartPrice, drawableUrl, intervalName } from './shareCard.js'

/** The share image: 16:9, as X and Telegram show it, at twice the size. */
export const CARD = { width: 1200, height: 675, scale: 2 }

export const EDGE = 48
export const RIGHT = CARD.width - EDGE
const CHART = { x: EDGE, y: 240, h: 240 }

export const INK = '#050a15'
export const TEXT = '#f5f9ff'
export const SOFT = '#a9bbd6'
export const FAINT = '#8296b4'
const CYAN = '#00d5ff'
const MINT = '#00ff9d'
const VIOLET = '#8b5cf6'
export const UP = MINT
export const DOWN = '#ff3d7f'
export const DOWN_TEXT = '#ff7da0'

/** The PulseDEX mark, as in public/pulse-mark.svg. */
const MARK = [
  [185, 543], [293, 543], [318, 468], [378, 600], [432, 257], [510, 763], [543, 545], [610, 545], [668, 433], [727, 543], [838, 543],
]

export const font = (weight, size) => `${weight} ${size}px Inter, system-ui, sans-serif`

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const timer = setTimeout(() => reject(new Error('Too slow')), 6000)
    // Without this a picture from elsewhere would lock the canvas for good.
    image.crossOrigin = 'anonymous'
    image.onload = () => { clearTimeout(timer); resolve(image) }
    image.onerror = () => { clearTimeout(timer); reject(new Error('No picture')) }
    image.src = src
  })
}

/** The first of these that loads, or null. */
async function firstImage(sources, size) {
  for (const source of sources.filter(Boolean)) {
    try {
      return await loadImage(drawableUrl(source, size))
    } catch {
      // Try the next one.
    }
  }
  return null
}

export function gradient(ctx, [x0, y0, x1, y1], stops) {
  const fill = ctx.createLinearGradient(x0, y0, x1, y1)
  stops.forEach(([at, color]) => fill.addColorStop(at, color))
  return fill
}

function glow(ctx, x, y, radius, squash, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, squash)
  const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  fill.addColorStop(0, `rgba(${color}, 1)`)
  fill.addColorStop(1, `rgba(${color}, 0)`)
  ctx.fillStyle = fill
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
  ctx.restore()
}

/** Text that never runs past its room: smaller first, then cut short. */
export function fitted(ctx, text, room, weight, size, least) {
  let at = size
  ctx.font = font(weight, at)
  while (at > least && ctx.measureText(text).width > room) ctx.font = font(weight, (at -= 2))
  if (ctx.measureText(text).width <= room) return text
  const letters = [...text]
  while (letters.length && ctx.measureText(`${letters.join('')}…`).width > room) letters.pop()
  return `${letters.join('').trimEnd()}…`
}

export function write(ctx, text, x, y, { weight = 500, size = 16, color = TEXT, align = 'left' } = {}) {
  ctx.font = font(weight, size)
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
  return ctx.measureText(text).width
}

export function drawBackdrop(ctx, banner, width, newCanvas) {
  const { height, scale } = CARD
  ctx.fillStyle = INK
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 0.24
  glow(ctx, 60, 700, 620, 0.68, '0, 229, 255')
  ctx.globalAlpha = 0.4
  glow(ctx, width - 24, -40, 760, 0.6, '139, 92, 246')
  ctx.globalAlpha = 1

  if (!banner) {
    for (let y = 11; y < 320; y += 22) {
      ctx.fillStyle = `rgba(150, 190, 240, ${0.15 * (1 - y / 320)})`
      for (let x = 11; x < width; x += 22) ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4)
    }
    return
  }

  // Faded out on a sheet of its own, so what is under it is left alone.
  const deep = 330
  const sheet = newCanvas(width * scale, deep * scale)
  const art = sheet.getContext('2d')
  art.scale(scale, scale)
  const by = Math.max(width / banner.width, deep / banner.height)
  const [w, h] = [banner.width * by, banner.height * by]
  art.drawImage(banner, (width - w) / 2, (deep - h) * 0.28, w, h)
  // Dark where the name and price sit, clear between them.
  art.fillStyle = gradient(art, [0, 0, width, 0], [
    [0, 'rgba(5, 10, 21, 0.94)'], [0.34, 'rgba(5, 10, 21, 0.72)'], [0.52, 'rgba(5, 10, 21, 0.12)'],
    [0.72, 'rgba(5, 10, 21, 0.78)'], [1, 'rgba(5, 10, 21, 0.9)'],
  ])
  art.fillRect(0, 0, width, deep)
  art.globalCompositeOperation = 'destination-in'
  art.fillStyle = gradient(art, [0, 0, 0, deep], [[0.25, '#000'], [0.96, 'transparent']])
  art.fillRect(0, 0, width, deep)
  ctx.drawImage(sheet, 0, 0, width, deep)
}

/** The token's logo, large behind the price, and gone before it can crowd the chart. */
function drawEmblem(ctx, emblem, width, newCanvas) {
  const { scale } = CARD
  const [size, deep] = [560, 495]
  const [x, y] = [width - 295, 215]
  const [from, to] = [x - size / 2, x + size / 2]
  const sheet = newCanvas(width * scale, deep * scale)
  const art = sheet.getContext('2d')
  art.scale(scale, scale)
  const by = size / Math.max(emblem.width, emblem.height)
  art.drawImage(emblem, x - (emblem.width * by) / 2, y - (emblem.height * by) / 2, emblem.width * by, emblem.height * by)
  // Darker towards the price, and only where there is logo to darken.
  art.globalCompositeOperation = 'source-atop'
  art.fillStyle = gradient(art, [0, 0, width, 0], [
    [0, 'rgba(5, 10, 21, 0.1)'], [0.56, 'rgba(5, 10, 21, 0.24)'], [0.7, 'rgba(5, 10, 21, 0.68)'], [1, 'rgba(5, 10, 21, 0.76)'],
  ])
  art.fillRect(0, 0, width, deep)
  art.globalCompositeOperation = 'destination-in'
  art.fillStyle = gradient(art, [from, 0, to, 0], [[0, 'rgba(0, 0, 0, 0.25)'], [0.35, 'rgba(0, 0, 0, 0.85)'], [1, 'rgba(0, 0, 0, 0.8)']])
  art.fillRect(0, 0, width, deep)
  art.fillStyle = gradient(art, [0, 0, 0, deep], [
    [0, '#000'], [0.32, 'rgba(0, 0, 0, 0.88)'], [0.52, 'rgba(0, 0, 0, 0.36)'], [0.72, 'rgba(0, 0, 0, 0.12)'], [0.94, 'transparent'],
  ])
  art.fillRect(0, 0, width, deep)
  ctx.drawImage(sheet, 0, 0, width, deep)
}

/** @param {[number, string][]} [stops]  A token's own colours, over the site's. */
export function drawFrame(ctx, width, stops) {
  ctx.save()
  if (stops) ctx.globalAlpha = 0.7
  ctx.strokeStyle = gradient(ctx, [14, 14, width - 14, 661], stops || [
    [0, CYAN], [0.32, 'rgba(0, 229, 255, 0.14)'], [0.66, 'rgba(139, 92, 246, 0.18)'], [1, VIOLET],
  ])
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(14.75, 14.75, width - 29.5, CARD.height - 29.5, 26)
  ctx.stroke()
  ctx.restore()
}

/** The mark, at `by` of the size it is drawn at in its file. */
function drawMark(ctx, left, top, by) {
  ctx.save()
  ctx.beginPath()
  MARK.forEach(([x, y]) => ctx.lineTo(left + (x - 170) * by, top + (y - 235) * by))
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 42 * by
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(0, 229, 255, 0.9)'
  ctx.shadowBlur = 228 * by
  ctx.stroke()
  ctx.restore()
}

/** The wordmark alone, without the address and rules beneath it. */
const drawWordmark = (ctx, wordmark, x, y, wide) => ctx.drawImage(wordmark, 0, 50, 1000, 100, x, y, wide, wide / 10)

export function drawBrand(ctx, wordmark, at) {
  drawMark(ctx, EDGE, 39, 54 / 685)
  if (wordmark) drawWordmark(ctx, wordmark, 114, 48, 226)
  else write(ctx, 'PULSEDEX', 114, 68, { weight: 800, size: 26 })
  write(ctx, cardStamp(at), RIGHT, 65, { weight: 600, size: 15, color: SOFT, align: 'right' })
}

function drawIdentity(ctx, card, logo) {
  const [x, y, r] = [98, 154, 50]
  ctx.save()
  ctx.shadowColor = 'rgba(0, 229, 255, 0.55)'
  ctx.shadowBlur = 70
  const ring = ctx.createConicGradient ? ctx.createConicGradient(2.1, x, y) : gradient(ctx, [x - r, y - r, x + r, y + r], [])
  ;[[0, CYAN], [0.33, MINT], [0.66, VIOLET], [1, CYAN]].forEach(([at, color]) => ring.addColorStop(at, color))
  ctx.fillStyle = ring
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(x, y, r - 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, r - 8, 0, Math.PI * 2)
  ctx.clip()
  if (logo) {
    const by = ((r - 8) * 2) / Math.min(logo.width, logo.height)
    ctx.drawImage(logo, x - (logo.width * by) / 2, y - (logo.height * by) / 2, logo.width * by, logo.height * by)
  } else {
    write(ctx, [...card.symbol].slice(0, 3).join('').toUpperCase(), x, y + 9, { weight: 800, size: 26, color: CYAN, align: 'center' })
  }
  ctx.restore()

  const price = formatCryptoPrice(card.priceUsd)
  ctx.save()
  ctx.letterSpacing = '-2.6px'
  ctx.textAlign = 'right'
  const shown = fitted(ctx, price, 470, 800, 66, 40)
  ctx.fillStyle = TEXT
  ctx.shadowColor = 'rgba(0, 229, 255, 0.6)'
  ctx.shadowBlur = 60
  ctx.fillText(shown, RIGHT, 156)
  ctx.shadowBlur = 0
  const room = RIGHT - ctx.measureText(shown).width - 170 - 40

  ctx.textAlign = 'left'
  ctx.fillText(fitted(ctx, card.symbol, room, 800, 62, 34), 170, 156)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = '#b3c3da'
  ctx.fillText(fitted(ctx, card.name ? `${card.name} on PulseChain` : 'On PulseChain', room, 500, 20, 17), 172, 195)
  ctx.restore()

  if (card.change24h != null) {
    const rest = write(ctx, ' in 24h', RIGHT, 196, { size: 20, color: '#b3c3da', align: 'right' })
    const color = card.change24h > 0 ? UP : card.change24h < 0 ? DOWN_TEXT : TEXT
    write(ctx, formatPercent(card.change24h), RIGHT - rest, 196, { weight: 700, size: 20, color, align: 'right' })
  }
}

/** How wide a live price's tag is. */
function tagWidth(ctx, text) {
  ctx.font = font(800, 17)
  return ctx.measureText(text).width + 24
}

/** Room beside a chart for that tag, and for the dot it belongs to. */
export const tagRoom = (ctx, text) => tagWidth(ctx, text) + 26

/** The live price, lit up at the end of a chart: its beat, then its tag. */
export function drawLive(ctx, [x, y], text, end, [from, to]) {
  ctx.save()
  ctx.fillStyle = to
  for (let r = 22; r > 10; r -= 1.5) {
    ctx.globalAlpha = 0.09
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(x, y, 7, 0, Math.PI * 2)
  ctx.fill()

  const wide = tagWidth(ctx, text)
  const left = end - wide
  ctx.shadowColor = to
  ctx.shadowBlur = 44
  ctx.fillStyle = gradient(ctx, [left, 0, end, 0], [[0, from], [1, to]])
  ctx.beginPath()
  ctx.roundRect(left, y - 18, wide, 36, 11)
  ctx.fill()
  ctx.restore()
  write(ctx, text, left + wide / 2, y + 6, { weight: 800, size: 17, color: '#03110f', align: 'center' })
}

/** Lines across at round figures, and the dates beneath. */
export function drawScale(ctx, p, label, { end, clearOf = null }) {
  const { box, data, floor } = p
  niceTicks(p.low, p.high, 4).forEach((value) => {
    const y = p.yOf(value)
    ctx.fillStyle = 'rgba(150, 185, 235, 0.11)'
    ctx.fillRect(box.x, y, box.w, 1)
    if (clearOf === null || Math.abs(y - clearOf) > 30) write(ctx, tidy(label(value)), end, y + 5, { size: 15, color: FAINT, align: 'right' })
  })
  const labels = Math.min(5, data.length)
  let said = null
  for (let i = 0; i < labels; i += 1) {
    const at = Math.floor(((i + 0.5) / labels) * data.length)
    const text = axisDate(data[at].time, data)
    if (text !== said) write(ctx, text, p.xOf(at), floor + 25, { size: 15, color: FAINT, align: 'center' })
    said = text
  }
}

function drawChart(ctx, card) {
  const { candles, unit, missing } = card
  if (card.paintChart && candles.length > 1) return card.paintChart(ctx, card)
  if (!candles.length) {
    write(ctx, missing ? 'Price history is not available right now' : 'No price history to chart yet', CARD.width / 2, 368, { weight: 600, size: 22, color: FAINT, align: 'center' })
    return
  }
  // A first candle alone still has a start and an end to join.
  const data = candles.length > 1 ? candles : [{ ...candles[0], close: candles[0].open, volume: 0 }, candles[0]]
  const now = chartPrice(data.at(-1).close, unit)
  const p = plot(data, { ...CHART, w: RIGHT - EDGE - tagRoom(ctx, now) }, 'line', true)
  const end = p.points.at(-1)
  drawScale(ctx, p, (value) => chartPrice(value, unit), { end: RIGHT, clearOf: end[1] })
  paintPulse(ctx, p, PULSE, { size: 1.5, volume: true })
  drawLive(ctx, end, now, RIGHT, PULSE)
}

function drawStats(ctx, { stats, buys, sells }) {
  const [top, tall] = [522, 80]
  const trades = (buys || 0) + (sells || 0)
  const unit = (RIGHT - EDGE) / (stats.length + (trades ? 1.7 : 0))

  ctx.beginPath()
  ctx.roundRect(EDGE, top, RIGHT - EDGE, tall, 18)
  ctx.fillStyle = gradient(ctx, [0, top, 0, top + tall], [[0, 'rgba(255, 255, 255, 0.085)'], [1, 'rgba(255, 255, 255, 0.025)']])
  ctx.fill()
  ctx.strokeStyle = 'rgba(160, 195, 240, 0.17)'
  ctx.lineWidth = 1
  ctx.stroke()

  stats.forEach(([label, value], i) => {
    const x = EDGE + unit * i
    ctx.fillStyle = 'rgba(160, 195, 240, 0.13)'
    if (i) ctx.fillRect(x, top, 1, tall)
    write(ctx, label, x + 20, top + 29, { size: 15, color: SOFT })
    ctx.fillStyle = TEXT
    ctx.textAlign = 'left'
    ctx.fillText(fitted(ctx, value, unit - 32, 700, 25, 17), x + 20, top + 60)
  })
  if (!trades) return

  const x = EDGE + unit * stats.length
  ctx.fillStyle = 'rgba(160, 195, 240, 0.13)'
  if (stats.length) ctx.fillRect(x, top, 1, tall)
  write(ctx, '24h trades', x + 20, top + 29, { size: 15, color: SOFT })
  const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`
  const from = x + 31 + write(ctx, count(buys, 'buy'), x + 20, top + 58, { weight: 700, size: 17, color: UP })
  const to = RIGHT - 31 - write(ctx, count(sells, 'sell'), RIGHT - 20, top + 58, { weight: 700, size: 17, color: DOWN_TEXT, align: 'right' })
  if (to - from < 20) return
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(from, top + 48, to - from, 8, 4)
  ctx.clip()
  ctx.fillStyle = DOWN
  ctx.fillRect(from, top + 48, to - from, 8)
  const split = from + ((to - from) * buys) / trades
  ctx.fillStyle = INK
  ctx.fillRect(from, top + 48, split + 2 - from, 8)
  ctx.fillStyle = UP
  ctx.fillRect(from, top + 48, split - from, 8)
  ctx.restore()
}

/**
 * Paint a token's image, as it stands, onto any canvas.
 *
 * @param {CanvasRenderingContext2D} ctx  Already scaled.
 * @param {object} card
 * @param {string} card.symbol
 * @param {string} [card.name]
 * @param {number} card.priceUsd
 * @param {number|null} card.change24h
 * @param {object[]} card.candles   From cardCandles, with an optional volume.
 * @param {boolean} card.missing    The candles could not be fetched.
 * @param {'USD'|'PLS'} card.unit   What the candles are priced in.
 * @param {number} card.seconds     How long each candle is.
 * @param {string} [card.span]     How far back they go, said instead of that.
 * @param {[string, string][]} card.stats
 * @param {number} [card.buys]      Over 24 hours, with sells.
 * @param {number} [card.sells]
 * @param {Function} [card.paintChart]  Draws the chart instead, from (ctx, card).
 * @param {[number, string][]} [card.edge]  Its frame's colours, if its own.
 * @param {{wordmark, logo, banner, emblem}} art  Loaded pictures, or null for
 *                       each. The emblem is the logo again, for the backdrop.
 * @param {(w: number, h: number) => HTMLCanvasElement} newCanvas
 * @param {number} [width]  Wider than the card leaves room on either side.
 */
export function paintShareCard(ctx, card, { wordmark, logo, banner, emblem }, newCanvas, width = CARD.width) {
  drawBackdrop(ctx, banner, width, newCanvas)
  if (emblem) drawEmblem(ctx, emblem, width, newCanvas)
  drawFrame(ctx, width, card.edge)
  ctx.translate((width - CARD.width) / 2, 0)
  drawBrand(ctx, wordmark, Date.now())
  drawIdentity(ctx, card, logo)
  drawChart(ctx, card)
  drawStats(ctx, card)
  if (card.candles.length) {
    const priced = card.unit === 'PLS' ? ', priced in PLS' : ''
    write(ctx, `${card.span ? `Last ${card.span}` : intervalName(card.seconds)}${priced}`, EDGE, 638, { size: 16, color: SOFT })
  }
  write(ctx, 'pulsedex.net', RIGHT, 638, { weight: 700, size: 16, align: 'right' })
}

function browserCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/**
 * The image as a PNG, in the browser.
 *
 * @param {object} card  As above, with `logos`, where its logo might be, best
 *                       first, and `banner` and `emblem`, an address or null for
 *                       each. A Home total (from marketCard) keeps its logos
 *                       on its `parts`.
 * @returns {Promise<Blob>}
 */
export async function drawShareCard(card) {
  const words = `${card.symbol}${card.name || card.text || ''}0123456789₀₁₂₃₄₅₆₇₈₉$`
  const market = card.kind === 'market'
  const [wordmark, logo, banner, emblem, partLogos] = await Promise.all([
    firstImage(['/PulseDex.png']),
    firstImage(card.logos || [], 'logo'),
    firstImage([card.banner], 'banner'),
    firstImage([card.emblem], 'large'),
    Promise.all(market ? card.parts.map((part) => firstImage(part.logos || [], 'logo')) : []),
    // A canvas draws in whatever is loaded at that moment, and does not wait.
    ...[500, 600, 700, 800].map((weight) => document.fonts.load(font(weight, 20), words).catch(() => null)),
  ])

  const canvas = browserCanvas(CARD.width * CARD.scale, CARD.height * CARD.scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(CARD.scale, CARD.scale)
  if (market) {
    const { paintMarketCard } = await import('./drawMarketCard.js')
    paintMarketCard(ctx, card, { wordmark, logos: partLogos }, browserCanvas)
  } else {
    paintShareCard(ctx, card, { wordmark, logo, banner, emblem }, browserCanvas)
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not save the image'))), 'image/png')
  })
}
