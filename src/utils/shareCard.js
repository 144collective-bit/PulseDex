import { formatCompactCount, formatCryptoPrice, formatPercent, formatUsd } from './formatters.js'
import { METRICS, brandGlow, brandStops, metricParts, metricTotal } from './homeMarket.js'

/** The words, figures and sources behind a share image. Drawn by drawShareCard. */

/** Candles that fit across the card and can still be told apart. */
export const MOST_BARS = 64

const DEX_ART = /^https:\/\/cdn\.dexscreener\.com\/cms\/images\/([A-Za-z0-9_-]{8,80})(?:\?|$)/

/** The id of a picture DexScreener holds, or null. */
export const dexArtId = (url) => DEX_ART.exec(url || '')?.[1] ?? null

/** DexScreener's artwork by way of our own origin; anything else as it is. */
export function drawableUrl(url, size) {
  const id = dexArtId(url)
  return id ? `/api/art?id=${id}&size=${size}` : url
}

/** Every candle that can be drawn. */
export const usable = (candles) =>
  (candles || []).filter((c) => c.time > 0 && [c.open, c.high, c.low, c.close].every((v) => Number.isFinite(v) && v > 0))

/** The newest candles worth drawing, oldest first. */
export const cardCandles = (candles) => usable(candles).slice(-MOST_BARS)

/** What a graduated token opens on: its page shows someone else's chart. */
export const GRADUATED_SECONDS = 14_400

/**
 * Everything a launchpad token's image says, for the popup and for the picture
 * a link to it unfurls into. Candles stay in PLS, as on the page.
 */
export function launchpadCard({ token, priceUsd, marketCap, market, holders, seconds, candles }) {
  return {
    symbol: token.symbol,
    name: token.name,
    priceUsd,
    change24h: market?.changes.find(([label]) => label === '24h')?.[1] ?? null,
    candles: cardCandles(candles).map((c) => ({ ...c, volume: c.buyVolume + c.sellVolume })),
    missing: !candles,
    unit: 'PLS',
    seconds,
    stats: [
      ['Market cap', formatUsd(marketCap)],
      ...(market
        ? [['24h volume', formatUsd(market.volume24h)], ['Liquidity', formatUsd(market.liquidity)]]
        : [['Total volume', formatUsd(token.volumeUsd)]]),
      ...(holders ? [['Holders', holders.toLocaleString('en-US')]] : []),
      ...(token.isLaunched ? [] : [['Bonding curve', `${(token.bondingProgress || 0).toFixed(1)}%`]]),
    ],
    buys: market?.buys,
    sells: market?.sells,
  }
}

/** The same for a pair on the screener. Its candles are in dollars. */
export function pairCard({ pair, seconds, candles }) {
  const { baseToken: base, txns } = pair
  return {
    symbol: base?.symbol || 'Token',
    name: base?.name,
    priceUsd: Number(pair.priceUsd) || 0,
    change24h: pair.priceChange?.h24 == null ? null : Number(pair.priceChange.h24),
    candles: cardCandles(candles),
    missing: !candles,
    unit: 'USD',
    seconds,
    stats: [
      ['Market cap', formatUsd(pair.marketCap || pair.fdv)],
      ['24h volume', formatUsd(pair.volume?.h24)],
      ['Liquidity', formatUsd(pair.liquidity?.usd)],
    ],
    buys: Number(txns?.h24?.buys) || 0,
    sells: Number(txns?.h24?.sells) || 0,
  }
}

/** A core token from the Home board, by the name and figures shown there. */
export function coreCard({ asset, seconds, candles, span }) {
  const known = (value, format) => (value > 0 ? format(value) : '—')
  return {
    ...pairCard({ pair: asset.pair, seconds, candles }),
    symbol: asset.symbol,
    name: asset.name,
    // The whole window the box shows, not just its newest candles.
    candles: usable(candles),
    span,
    stats: [
      ['Market cap', known(asset.marketCap, formatUsd)],
      ['24h volume', known(asset.volume24h, formatUsd)],
      ['Liquidity', known(asset.liquidityUsd, formatUsd)],
      ...(asset.burned > 0 ? [['Burned', formatCompactCount(asset.burned)]] : []),
    ],
  }
}

/** A tile's figure as the board writes it. */
export function metricText(id, value, digits = 2) {
  if (value === null) return '—'
  return id === 'change' ? formatPercent(value, digits) : formatUsd(value, digits)
}

/** One of the Home board's totals, with its history and what it is made of. */
export function marketCard({ rows, id, points, span = '24 hours' }) {
  const value = metricText(id, metricTotal(rows, id))
  const said = { cap: `${value} combined market cap`, volume: `${value} traded in 24h`, liquidity: `${value} in liquidity`, change: `${value} in 24h` }
  return {
    kind: 'market',
    symbol: `pulsechain ${METRICS[id].label}`,
    label: METRICS[id].label,
    about: METRICS[id].about,
    accent: id,
    value,
    chart: points ? METRICS[id].chart : null,
    points: points || [],
    span,
    parts: metricParts(rows, id).map(({ asset, value: own, share, size }) => ({
      symbol: asset.symbol,
      tint: brandGlow(asset.id),
      stops: brandStops(asset.id),
      down: share < 0,
      shown: metricText(id, own, id === 'change' ? 1 : 2),
      share,
      note: id === 'change' ? `${share > 0 ? '+' : ''}${share.toFixed(2)} pts` : `${share.toFixed(1)}%`,
      size,
    })),
    text: `PulseChain’s core tokens: ${said[id]}, on PulseDEX`,
  }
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
export function shareText({ symbol, priceUsd, change24h, text }) {
  if (text) return text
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
