import { formatCryptoPrice, formatPercent } from './formatters.js'
import { axisDate, cardStamp, chartPrice, drawableUrl, intervalName } from './shareCard.js'

/** The share image: 16:9, as X and Telegram show it, at twice the size. */
export const CARD = { width: 1200, height: 675, scale: 2 }

const EDGE = 48
const RIGHT = CARD.width - EDGE
const CHART = { left: EDGE, right: 1044, top: 246, bottom: 440, floor: 478 }
/** Room after the last candle for the heartbeat that runs to the price tag. */
const BEAT = 66

const INK = '#050a15'
const TEXT = '#f5f9ff'
const SOFT = '#a9bbd6'
const FAINT = '#8296b4'
const CYAN = '#00e5ff'
const MINT = '#00ff9d'
const VIOLET = '#8b5cf6'
const UP = MINT
const DOWN = '#ff4d6d'
const DOWN_TEXT = '#ff6b86'

/** The PulseDEX mark, as in public/pulse-mark.svg. */
const MARK = [
  [185, 543], [293, 543], [318, 468], [378, 600], [432, 257], [510, 763], [543, 545], [610, 545], [668, 433], [727, 543], [838, 543],
]

const font = (weight, size) => `${weight} ${size}px Inter, system-ui, sans-serif`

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

function gradient(ctx, [x0, y0, x1, y1], stops) {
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
function fitted(ctx, text, room, weight, size, least) {
  let at = size
  ctx.font = font(weight, at)
  while (at > least && ctx.measureText(text).width > room) ctx.font = font(weight, (at -= 2))
  if (ctx.measureText(text).width <= room) return text
  const letters = [...text]
  while (letters.length && ctx.measureText(`${letters.join('')}…`).width > room) letters.pop()
  return `${letters.join('').trimEnd()}…`
}

function write(ctx, text, x, y, { weight = 500, size = 16, color = TEXT, align = 'left' } = {}) {
  ctx.font = font(weight, size)
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
  return ctx.measureText(text).width
}

function drawBackdrop(ctx, banner, width, newCanvas) {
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

function drawFrame(ctx, width) {
  ctx.strokeStyle = gradient(ctx, [14, 14, width - 14, 661], [
    [0, CYAN], [0.32, 'rgba(0, 229, 255, 0.14)'], [0.66, 'rgba(139, 92, 246, 0.18)'], [1, VIOLET],
  ])
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(14.75, 14.75, width - 29.5, CARD.height - 29.5, 26)
  ctx.stroke()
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

function drawBrand(ctx, wordmark, at) {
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

function drawChart(ctx, { candles, unit, missing }) {
  const { left, right, top, bottom, floor } = CHART
  if (!candles.length) {
    write(ctx, missing ? 'Price history is not available right now' : 'No price history to chart yet', CARD.width / 2, 368, { weight: 600, size: 22, color: FAINT, align: 'center' })
    return
  }

  let high = Math.max(...candles.map((c) => c.high))
  let low = Math.min(...candles.map((c) => c.low))
  // One flat price has no range of its own to fill.
  if (high === low) [high, low] = [high * 1.02, low * 0.98]
  const yOf = (value) => top + ((high - value) / (high - low)) * (bottom - top)

  // Few candles sit by the price rather than being stretched across.
  const step = (right - left - BEAT) / Math.max(candles.length, 30)
  const xOf = (i) => right - BEAT - step * (candles.length - i - 0.5)
  const wide = step * 0.62
  const last = candles.at(-1)
  const [endX, endY] = [xOf(candles.length - 1), yOf(last.close)]

  for (let i = 0; i < 4; i += 1) {
    const value = high - ((high - low) * i) / 3
    const y = yOf(value)
    ctx.fillStyle = 'rgba(148, 180, 220, 0.09)'
    ctx.fillRect(left, y, right - left, 1)
    if (Math.abs(y - endY) > 30) write(ctx, chartPrice(value, unit), RIGHT, y + 5, { size: 14, color: FAINT, align: 'right' })
  }

  ctx.beginPath()
  ctx.moveTo(xOf(0), floor)
  candles.forEach((c, i) => ctx.lineTo(xOf(i), yOf(c.close)))
  ctx.lineTo(endX, floor)
  ctx.fillStyle = gradient(ctx, [0, top, 0, floor], [[0, 'rgba(0, 229, 255, 0.2)'], [1, 'rgba(0, 229, 255, 0)']])
  ctx.fill()

  const busiest = Math.max(...candles.map((c) => c.volume || 0))
  candles.forEach((c, i) => {
    const x = xOf(i)
    const tall = busiest > 0 ? Math.sqrt((c.volume || 0) / busiest) * 40 : 0
    const body = Math.max(2, Math.abs(yOf(c.open) - yOf(c.close)))
    ctx.fillStyle = c.close >= c.open ? UP : DOWN
    ctx.globalAlpha = 0.2
    ctx.fillRect(x - wide / 2, floor - tall, wide, tall)
    ctx.globalAlpha = 1
    ctx.fillRect(x - 0.8, yOf(c.high), 1.6, Math.max(1, yOf(c.low) - yOf(c.high)))
    ctx.beginPath()
    ctx.roundRect(x - wide / 2, yOf(Math.max(c.open, c.close)), wide, body, Math.min(2, body / 2))
    ctx.fill()
  })

  ctx.textAlign = 'center'
  const labels = Math.min(4, candles.length)
  let shown = null
  for (let i = 0; i < labels; i += 1) {
    const at = Math.floor(((i + 0.5) / labels) * candles.length)
    const label = axisDate(candles[at].time, candles)
    if (label !== shown) write(ctx, label, Math.max(left + 22, xOf(at)), floor + 23, { size: 14, color: FAINT, align: 'center' })
    shown = label
  }

  // The last price runs out as the brand's own heartbeat, up to its tag.
  ctx.save()
  ctx.setLineDash([3, 6])
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.4)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(left, endY)
  ctx.lineTo(endX - 6, endY)
  ctx.stroke()
  ctx.setLineDash([])

  const tag = chartPrice(last.close, unit)
  ctx.font = font(800, 15)
  const tagWide = ctx.measureText(tag).width + 20
  const tagLeft = Math.min(1056, RIGHT - tagWide)
  let [x, y] = [endX + 18, endY]
  ctx.beginPath()
  ctx.moveTo(endX + 4, endY)
  ctx.lineTo(x, y)
  for (const [dx, dy] of [[5, -9], [6, 16], [8, -44], [10, 66], [7, -29]]) ctx.lineTo((x += dx), (y += dy))
  ctx.lineTo(tagLeft + 2, endY)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#7dfbe0'
  ctx.lineWidth = 2.6
  ctx.shadowColor = CYAN
  ctx.shadowBlur = 24
  ctx.stroke()
  ctx.stroke()

  ctx.shadowColor = 'rgba(0, 255, 200, 0.6)'
  ctx.shadowBlur = 44
  ctx.fillStyle = gradient(ctx, [tagLeft, 0, RIGHT, 0], [[0, CYAN], [1, MINT]])
  ctx.beginPath()
  ctx.roundRect(tagLeft, endY - 15, RIGHT - tagLeft, 30, 9)
  ctx.fill()
  ctx.restore()
  write(ctx, tag, (tagLeft + RIGHT) / 2, endY + 5.5, { weight: 800, size: 15, color: '#03110f', align: 'center' })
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
 * @param {[string, string][]} card.stats
 * @param {number} [card.buys]      Over 24 hours, with sells.
 * @param {number} [card.sells]
 * @param {{wordmark, logo, banner}} art  Loaded pictures, or null for each.
 * @param {(w: number, h: number) => HTMLCanvasElement} newCanvas
 * @param {number} [width]  Wider than the card leaves room on either side.
 */
export function paintShareCard(ctx, card, { wordmark, logo, banner }, newCanvas, width = CARD.width) {
  drawBackdrop(ctx, banner, width, newCanvas)
  drawFrame(ctx, width)
  ctx.translate((width - CARD.width) / 2, 0)
  drawBrand(ctx, wordmark, Date.now())
  drawIdentity(ctx, card, logo)
  drawChart(ctx, card)
  drawStats(ctx, card)
  if (card.candles.length) {
    const priced = card.unit === 'PLS' ? ', priced in PLS' : ''
    write(ctx, `${intervalName(card.seconds)}${priced}`, EDGE, 638, { size: 16, color: SOFT })
  }
  write(ctx, 'pulsedex.net', RIGHT, 638, { weight: 700, size: 16, align: 'right' })
}

/** The picture for a link to the site itself. See scripts/build-link-image.mjs. */
export function paintSiteCard(ctx, wordmark, newCanvas, width) {
  drawBackdrop(ctx, null, width, newCanvas)
  drawFrame(ctx, width)
  drawMark(ctx, width / 2 - 98, 128, 0.29)
  drawWordmark(ctx, wordmark, (width - 760) / 2, 352, 760)
  write(ctx, 'Live charts, trades and portfolios for PulseChain', width / 2, 500, { size: 30, color: '#b3c3da', align: 'center' })
  write(ctx, 'pulsedex.net', width / 2, 610, { weight: 700, size: 24, align: 'center' })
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
 *                       first, and `banner`, an address or null.
 * @returns {Promise<Blob>}
 */
export async function drawShareCard(card) {
  const words = `${card.symbol}${card.name || ''}0123456789₀₁₂₃₄₅₆₇₈₉$`
  const [wordmark, logo, banner] = await Promise.all([
    firstImage(['/PulseDex.png']),
    firstImage(card.logos, 'logo'),
    firstImage([card.banner], 'banner'),
    // A canvas draws in whatever is loaded at that moment, and does not wait.
    ...[500, 600, 700, 800].map((weight) => document.fonts.load(font(weight, 20), words).catch(() => null)),
  ])

  const canvas = browserCanvas(CARD.width * CARD.scale, CARD.height * CARD.scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(CARD.scale, CARD.scale)
  paintShareCard(ctx, card, { wordmark, logo, banner }, browserCanvas)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not save the image'))), 'image/png')
  })
}
