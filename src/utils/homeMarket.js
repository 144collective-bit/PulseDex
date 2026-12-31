/** The sums behind the Home board's tiles, their boxes and their share images. */

/** Each tile: what it adds up, and how its history is drawn. */
export const METRICS = {
  cap: { label: 'Combined Cap', accent: 'cyan', field: 'marketCap', series: 'marketCap', chart: 'line', about: 'What the core tokens are worth together' },
  volume: { label: '24h Volume', accent: 'purple', field: 'volume24h', series: 'volume', chart: 'bars', about: 'Traded in each token’s main pool in the last 24 hours' },
  liquidity: { label: 'Liquidity', accent: 'blue', field: 'liquidityUsd', series: null, chart: null, about: 'Held in each token’s main pool right now' },
  change: { label: 'Avg 24h', accent: 'green', field: 'change24h', series: 'change', chart: 'line', about: 'Weighted by market cap, so bigger tokens count for more' },
}

/**
 * One colour per token, wherever they are shown side by side. Checked as a set
 * for colour-blind readers on the panel's dark; change them together.
 */
export const TINTS = { pls: '#00d5ff', plsx: '#00ff9d', hex: '#ff4dd2', ehex: '#7657ff', inc: '#ffe14d', prvx: '#ff7a3d' }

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
