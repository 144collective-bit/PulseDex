import { formatCryptoPrice } from './formatters'

/** The words, figures and sources behind a share image. Drawn by drawShareCard. */

/** Candles that fit across the card and can still be told apart. */
export const MOST_BARS = 64

const DEX_ART = /^https:\/\/cdn\.dexscreener\.com\/cms\/images\/([A-Za-z0-9_-]{8,80})(?:\?|$)/

/** DexScreener's artwork by way of our own origin; anything else as it is. */
export function drawableUrl(url, size) {
  const id = DEX_ART.exec(url || '')?.[1]
  return id ? `/api/art?id=${id}&size=${size}` : url
}

/** The newest candles worth drawing, oldest first. */
export function cardCandles(candles) {
  return (candles || [])
    .filter((c) => c.time > 0 && [c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0))
    .slice(-MOST_BARS)
}

/** "5 minute chart", from a candle's length in seconds. */
export function intervalName(seconds) {
  const [size, unit] = seconds >= 86_400 ? [86_400, 'day'] : seconds >= 3600 ? [3600, 'hour'] : [60, 'minute']
  return `${seconds / size} ${unit} chart`
}

/** A chart's own price: dollars, or PLS, which is never converted for the past. */
export const chartPrice = (value, unit) =>
  unit === 'PLS' ? formatCryptoPrice(value).replace('$', '') : formatCryptoPrice(value)

const inUtc = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options })
const DAY = inUtc({ day: 'numeric', month: 'short' })
const CLOCK = inUtc({ hour: '2-digit', minute: '2-digit' })
const STAMP = inUtc({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** A label under the chart: the day, or the time when it covers little more than one. */
export function axisDate(time, candles) {
  const span = candles.at(-1).time - candles[0].time
  return (span > 129_600 ? DAY : CLOCK).format(time * 1000)
}

export const cardStamp = (ms) => `${STAMP.format(ms)} UTC`

/** The words that go with the image in a post. */
export function shareText({ symbol, priceUsd, change24h }) {
  const move = change24h == null ? '' : ` (${change24h > 0 ? '+' : ''}${change24h.toFixed(1)}% in 24h)`
  return `$${symbol} at ${formatCryptoPrice(priceUsd)}${move} on PulseChain, charted on PulseDEX`
}

export function fileName(symbol) {
  const plain = String(symbol || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `pulsedex-${plain || 'token'}.png`
}

/** Where to post it. Neither site lets a link carry the picture itself. */
export const postUrl = {
  x: (text, url) => `https://x.com/intent/post?${new URLSearchParams({ text, url })}`,
  telegram: (text, url) => `https://t.me/share/url?${new URLSearchParams({ url, text })}`,
}
