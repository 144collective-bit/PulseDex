import { CORE_ASSETS } from '../config/coreAssets.js'

/** The sums behind the Home board's tiles, their boxes and their share images. */

/** Each tile: what it adds up, and how its history is drawn. */
export const METRICS = {
  cap: { label: 'Combined Cap', accent: 'cyan', field: 'marketCap', series: 'marketCap', chart: 'line', about: 'What the core tokens are worth together' },
  volume: { label: '24h Volume', accent: 'purple', field: 'volume24h', series: 'volume', chart: 'bars', about: 'Traded in each token’s main pool in the last 24 hours' },
  liquidity: { label: 'Liquidity', accent: 'blue', field: 'liquidityUsd', series: null, chart: null, about: 'Held in each token’s main pool right now' },
  change: { label: 'Avg 24h', accent: 'green', field: 'change24h', series: 'change', chart: 'line', about: 'Weighted by market cap, so bigger tokens count for more' },
}

/**
 * Each token in its own brand's colours, taken from its logo in public/tokens.
 * `glow` is the one colour that stands for it where a gradient cannot go.
 *
 * Brands share hues, so colour alone never says which token is which: always
 * put its name beside it. PRVX runs the other way to its logo, or its blue
 * would meet the blue PLS starts with.
 */
const BRANDS = {
  pls: { glow: '#8f3dff', from: [[0, '#00d3ff'], [0.3, '#126eff'], [0.56, '#8d10ff'], [0.78, '#dd16e9'], [1, '#fa052c']] },
  plsx: { glow: '#00ff76', from: [[0, '#00ff7f'], [0.55, '#00ff66'], [0.68, '#ff1a2e'], [1, '#ff0a2e']] },
  hex: { glow: '#ff2463', from: [[0, '#ffc60d'], [0.32, '#ff7a24'], [0.62, '#ff1a61'], [1, '#fe07d0']] },
  ehex: { glow: '#627eea', from: [[0, '#627eea'], [0.42, '#627eea'], [0.72, '#c04be0'], [1, '#ff0c86']] },
  inc: { glow: '#00ff76', from: [[0, '#00ff5b'], [1, '#00ff92']] },
  prvx: { glow: '#ad00ff', from: [[0, '#277eff'], [0.36, '#a005fc'], [0.68, '#dd339a'], [1, '#ff9a14']] },
}

/** For a core token added before its colours are. */
const PLAIN = { glow: '#8fa8cc', from: [[0, '#6f8bb5'], [1, '#b4c8e6']] }
const brandOf = (id) => BRANDS[id] || PLAIN

const channels = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))

/** The colour `at` (0 to 1) of the way through a token's gradient. */
export function brandAt(id, at) {
  const { from } = brandOf(id)
  const next = Math.max(1, from.findIndex(([stop]) => stop >= at))
  const [[a, start], [b, end]] = [from[next - 1], from[next]]
  const to = channels(end)
  // Mixed as light rather than as numbers, or green to red goes through mud.
  const mixed = channels(start).map((c, i) => Math.round(Math.sqrt(c * c + (to[i] * to[i] - c * c) * ((at - a) / (b - a)))))
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

export const brandGlow = (id) => brandOf(id).glow

/** That gradient as `[at, colour]` stops, for a canvas or a style to use. */
export const brandStops = (id) => Array.from({ length: 33 }, (_, i) => [i / 32, brandAt(id, i / 32)])

/** And as the inside of a CSS gradient, for a style to run any way it likes. */
export const brandList = (id) => brandStops(id).map(([at, color]) => `${color} ${at * 100}%`).join(', ')

/** As a CSS background, running left to right. */
export const brandPaint = (id) => `linear-gradient(90deg, ${brandList(id)})`

const add = (rows, field) => rows.reduce((sum, row) => sum + (row[field] || 0), 0)
const moved = (row) => row.change24h !== null && row.change24h !== undefined && row.marketCap > 0

/** A tile's figure, or null when the feed has not answered. */
export function metricTotal(rows, id) {
  if (id !== 'change') return add(rows, METRICS[id].field) || null
  // Weighted by market cap: a plain average would let the smallest asset swing
  // the headline as hard as PLS.
  const counted = rows.filter(moved)
  const cap = add(counted, 'marketCap')
  return cap > 0 ? counted.reduce((sum, r) => sum + r.change24h * r.marketCap, 0) / cap : null
}

/**
 * Each token's part in a tile's figure, largest first.
 *
 * `share` is its percentage of the total. For the average move it is instead
 * how many points it added or took away, which is what the total is made of.
 * `size` is 0 to 1, for a bar measured against the largest.
 */
export function metricParts(rows, id) {
  const counted = id === 'change' ? rows.filter(moved) : rows.filter((r) => r[METRICS[id].field] > 0)
  const whole = add(counted, id === 'change' ? 'marketCap' : METRICS[id].field)
  const parts = counted.map((asset) => {
    const value = asset[METRICS[id].field]
    return { asset, value, share: id === 'change' ? (value * asset.marketCap) / whole : (value / whole) * 100 }
  })
  const most = Math.max(0, ...parts.map((p) => Math.abs(p.share)))
  return parts
    .map((p) => ({ ...p, size: most > 0 ? Math.abs(p.share) / most : 0 }))
    .sort((a, b) => b.size - a.size)
}

/**
 * Hourly history of the tiles, from the tokens' own candles.
 *
 * An hour with no trades keeps the last price and adds no volume, so a quiet
 * pool leaves no hole in the total. Supply is today's: it is the only one
 * there is, and it moves far less than price.
 *
 * @param {{asset: object, candles: object[]}[]} loaded
 * @param {number} hours  How far back from the newest candle to go.
 */
export function aggregateSeries(loaded, hours = 24) {
  const none = { times: [], marketCap: null, volume: null, change: null }
  const usable = loaded.filter(({ candles }) => Array.isArray(candles) && candles.length > 2)
  if (usable.length < 2) return none

  const newest = Math.max(...usable.map(({ candles }) => candles.at(-1).time))
  // Every token needs a price by the first hour, or its arrival is a jump.
  const from = Math.max(newest - hours * 3600, ...usable.map(({ candles }) => candles[0].time))
  const times = [...new Set(usable.flatMap(({ candles }) => candles.map((c) => c.time)))]
    .filter((t) => t >= from)
    .sort((a, b) => a - b)
  if (times.length < 3) return none

  const walkers = usable.map(({ asset, candles }) => ({ supply: asset.supply > 0 ? asset.supply : 0, candles, at: 0, first: 0 }))
  const marketCap = []
  const volume = []
  const change = []

  times.forEach((time) => {
    let cap = 0
    let traded = 0
    let weighted = 0
    walkers.forEach((w) => {
      while (w.at + 1 < w.candles.length && w.candles[w.at + 1].time <= time) w.at += 1
      const candle = w.candles[w.at]
      w.first ||= candle.close
      const value = candle.close * w.supply
      cap += value
      weighted += (candle.close / w.first - 1) * 100 * value
      if (candle.time === time) traded += candle.volume || 0
    })
    marketCap.push(cap)
    volume.push(traded)
    change.push(cap > 0 ? weighted / cap : 0)
  })

  const real = (values) => (values.some((v) => v > 0) ? values : null)
  return { times, marketCap: real(marketCap), volume: real(volume), change: real(marketCap) && change }
}

const DAY = 86_400

/**
 * The Classic tiles' faint lines: each total over every hour there is, how
 * many days that is, and which way it went in the last of them.
 *
 * Volume is each hour's trailing 24 hours, the same measure as the figure the
 * line sits behind. A thousand single hours would be a solid block.
 *
 * @param {ReturnType<typeof aggregateSeries>} series
 */
export function tileLines({ times, marketCap, volume, change }) {
  const line = (values, at) => {
    if (!values || values.length < MIN_POINTS) return null
    const before = values[Math.max(0, at.findIndex((t) => t >= at.at(-1) - DAY))]
    return { values, days: Math.max(1, Math.round((at.at(-1) - at[0]) / DAY)), rose: values.at(-1) >= before }
  }

  const [sums, ends] = [[], []]
  let [sum, tail] = [0, 0]
  times.forEach((time, i) => {
    sum += volume?.[i] || 0
    while (times[tail] <= time - DAY) sum -= volume?.[tail++] || 0
    // The first day has no whole day behind it yet.
    if (time - times[0] < DAY - 3600) return
    sums.push(sum)
    ends.push(time)
  })

  return { cap: line(marketCap, times), volume: volume && line(sums, ends), change: line(change, times) }
}

/** Fewer prints than this is not a trend, and should not be drawn as one. */
const MIN_POINTS = 8

/**
 * A token's closes and the days they span, or null when they say too little to
 * draw.
 *
 * A pool can quote a price all day and trade none of it; a line from that says
 * a market moved when nothing changed hands. Summed over the whole line, since
 * one quiet hour inside an active day is ordinary.
 *
 * @param {number} [from]  Leave out anything up to this time, in seconds.
 */
export function drawnCloses(candles, from = 0) {
  const kept = (candles || []).filter((c) => c.time > from && Number.isFinite(c.close) && c.close > 0)
  if (kept.length < MIN_POINTS || !kept.some((c) => c.volume > 0)) return null
  return { values: kept.map((c) => c.close), days: Math.max(1, Math.round((kept.at(-1).time - kept[0].time) / 86_400)) }
}

/** How many hours each bar of volume covers, by how far back it goes. */
const PER_BAR = { 24: 1, 168: 6, 720: 24 }

/** A tile's history as points to draw, or null. Volume is added up into bars. */
export function metricPoints(id, values, times, hours) {
  if (!values) return null
  if (id !== 'volume') return values.map((close, i) => ({ time: times[i], close }))
  const step = (PER_BAR[hours] || 1) * 3600
  const bars = []
  values.forEach((value, i) => {
    const time = Math.floor(times[i] / step) * step
    if (bars.at(-1)?.time === time) bars.at(-1).close += value
    else bars.push({ time, close: value })
  })
  // One that began before the window holds only part of its trading.
  return bars[0].time < times[0] ? bars.slice(1) : bars
}

/** Tokens whose own logo is too small to stand large, redrawn at 800px. */
const REDRAWN = ['plsx', 'hex', 'ehex', 'inc', 'prvx']

/** The logo to stand large behind a token's chart, or undefined for none. */
export const largeLogo = ({ id, logoUrl }) => (REDRAWN.includes(id) ? `/tokens/large/${id}.webp` : logoUrl)

const coreAt = (address) => CORE_ASSETS.find((core) => core.address.toLowerCase() === address?.toLowerCase())

/** The same for a pair's chart, by contract: only the core tokens have one. */
export function chartLogo(address, logoUrl) {
  const asset = coreAt(address)
  return asset && largeLogo({ id: asset.id, logoUrl })
}

/** Core tokens whose project has uploaded no banner, so we drew one. */
const DRAWN_BANNERS = ['pls', 'plsx', 'hex', 'ehex', 'inc']

/** Our own banner for a core token, by contract, or null. */
export function coreBanner(address) {
  const id = coreAt(address)?.id
  return DRAWN_BANNERS.includes(id) ? `/tokens/banners/${id}.webp` : null
}
