/**
 * Technical indicators, computed from candles the chart already has.
 *
 * All of these are derived from the same OHLCV series the chart is drawn from,
 * so switching them on costs no extra requests - which matters here, because
 * the upstream API rate-limits by address and answers a limit by dropping its
 * CORS header rather than returning a status.
 *
 * Every function takes candles oldest-first and returns points the chart
 * library can take directly: `{ time, value }`, with the warm-up period simply
 * absent rather than filled with nulls or zeros. A zero would draw a line to
 * the axis floor, which is worse than no line at all.
 */

/** Simple moving average. */
export function sma(candles, period) {
  if (!Array.isArray(candles) || candles.length < period || period < 1) return []

  const out = []
  let sum = 0

  for (let i = 0; i < candles.length; i += 1) {
    sum += candles[i].close
    if (i >= period) sum -= candles[i - period].close
    if (i >= period - 1) out.push({ time: candles[i].time, value: sum / period })
  }

  return out
}

/**
 * Exponential moving average.
 *
 * Seeded with a simple average of the first `period` closes rather than the
 * first close alone: seeding from one value leaves a visible hook at the start
 * of the line that takes dozens of bars to decay.
 */
export function ema(candles, period) {
  if (!Array.isArray(candles) || candles.length < period || period < 1) return []

  const k = 2 / (period + 1)
  const out = []

  let seed = 0
  for (let i = 0; i < period; i += 1) seed += candles[i].close
  let prev = seed / period

  out.push({ time: candles[period - 1].time, value: prev })

  for (let i = period; i < candles.length; i += 1) {
    prev = candles[i].close * k + prev * (1 - k)
    out.push({ time: candles[i].time, value: prev })
  }

  return out
}

/**
 * Bollinger bands: a moving average with a standard-deviation envelope.
 *
 * Population deviation, not sample - the period is the whole population being
 * described, which is the convention every charting package uses here.
 */
export function bollinger(candles, period = 20, multiplier = 2) {
  if (!Array.isArray(candles) || candles.length < period) {
    return { upper: [], middle: [], lower: [] }
  }

  const upper = []
  const middle = []
  const lower = []

  for (let i = period - 1; i < candles.length; i += 1) {
    let sum = 0
    for (let j = i - period + 1; j <= i; j += 1) sum += candles[j].close
    const mean = sum / period

    let variance = 0
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = candles[j].close - mean
      variance += d * d
    }
    const sd = Math.sqrt(variance / period)

    const { time } = candles[i]
    middle.push({ time, value: mean })
    upper.push({ time, value: mean + sd * multiplier })
    lower.push({ time, value: mean - sd * multiplier })
  }

  return { upper, middle, lower }
}

/**
 * Relative strength index, by Wilder's smoothing.
 *
 * Wilder's method rather than a plain average of gains and losses: the plain
 * form is a different indicator that happens to share the name, and reads
 * several points away from what every other chart shows for the same series.
 */
export function rsi(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length <= period) return []

  let gains = 0
  let losses = 0

  for (let i = 1; i <= period; i += 1) {
    const change = candles[i].close - candles[i - 1].close
    if (change >= 0) gains += change
    else losses -= change
  }

  let avgGain = gains / period
  let avgLoss = losses / period

  const out = []

  const push = (time) => {
    // No losses at all is not a divide-by-zero, it is a maximal reading.
    const value = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
    out.push({ time, value })
  }

  push(candles[period].time)

  for (let i = period + 1; i < candles.length; i += 1) {
    const change = candles[i].close - candles[i - 1].close
    const gain = change > 0 ? change : 0
    const loss = change < 0 ? -change : 0

    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period

    push(candles[i].time)
  }

  return out
}

/**
 * MACD: the gap between two EMAs, its own average, and the difference.
 *
 * The signal line is an EMA of the MACD line, so it is computed over the MACD
 * values rather than over prices - which is why this reshapes them into
 * candle-like objects before recursing rather than duplicating the EMA maths.
 */
export function macd(candles, fast = 12, slow = 26, signalPeriod = 9) {
  if (!Array.isArray(candles) || candles.length < slow + signalPeriod) {
    return { macd: [], signal: [], histogram: [] }
  }

  const fastLine = ema(candles, fast)
  const slowLine = ema(candles, slow)

  // The two lines start at different bars; align them by time.
  const fastByTime = new Map(fastLine.map((p) => [p.time, p.value]))

  const macdLine = []
  for (const point of slowLine) {
    const f = fastByTime.get(point.time)
    if (f === undefined) continue
    macdLine.push({ time: point.time, value: f - point.value })
  }

  const signal = ema(
    macdLine.map((p) => ({ time: p.time, close: p.value })),
    signalPeriod
  )

  const signalByTime = new Map(signal.map((p) => [p.time, p.value]))

  const histogram = []
  for (const point of macdLine) {
    const s = signalByTime.get(point.time)
    if (s === undefined) continue
    histogram.push({ time: point.time, value: point.value - s })
  }

  return { macd: macdLine, signal, histogram }
}

/** The bar's typical price, which volume-weighted studies are built on. */
const typical = (c) => (c.high + c.low + c.close) / 3

/**
 * Volume-weighted average price, restarted at the start of each session.
 *
 * On-chain markets never close, so the session is the UTC day - or, on the
 * long intervals, the week and the month, because a VWAP that restarts every
 * bar is just the bar.
 */
export function vwap(candles, anchor = 'day') {
  if (!Array.isArray(candles)) return []

  const sessionOf = (time) => {
    const d = new Date(time * 1000)
    if (anchor === 'month') return d.getUTCFullYear() * 12 + d.getUTCMonth()
    const day = Math.floor(time / 86_400)
    // 1 January 1970 was a Thursday; +3 puts the boundary on a Monday.
    return anchor === 'week' ? Math.floor((day + 3) / 7) : day
  }

  const out = []
  let session = null
  let pv = 0
  let volume = 0

  for (const c of candles) {
    const s = sessionOf(c.time)
    if (s !== session) {
      session = s
      pv = 0
      volume = 0
    }
    pv += typical(c) * c.volume
    volume += c.volume
    // Nothing traded yet this session, so there is no average to state.
    if (volume > 0) out.push({ time: c.time, value: pv / volume })
  }

  return out
}

/** Which session a VWAP restarts on for each interval. */
export function vwapAnchor(interval) {
  if (interval === '1d') return 'month'
  if (interval === '4h') return 'week'
  return 'day'
}

const highest = (candles, i, period) => {
  let v = -Infinity
  for (let j = i - period + 1; j <= i; j += 1) v = Math.max(v, candles[j].high)
  return v
}
const lowest = (candles, i, period) => {
  let v = Infinity
  for (let j = i - period + 1; j <= i; j += 1) v = Math.min(v, candles[j].low)
  return v
}

/** Slow stochastic: where the close sits in its recent range, smoothed. */
export function stochastic(candles, period = 14, smooth = 3, signal = 3) {
  if (!Array.isArray(candles) || candles.length < period) return { k: [], d: [] }

  const raw = []
  for (let i = period - 1; i < candles.length; i += 1) {
    const hi = highest(candles, i, period)
    const lo = lowest(candles, i, period)
    // A range of nothing has no position in it; the middle is the neutral answer.
    const close = hi === lo ? 50 : ((candles[i].close - lo) / (hi - lo)) * 100
    raw.push({ time: candles[i].time, close })
  }

  const k = sma(raw, smooth)
  const d = sma(
    k.map((p) => ({ time: p.time, close: p.value })),
    signal
  )
  return { k, d }
}

/** Average true range, by Wilder's smoothing. */
export function atr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length <= period) return []

  const range = (i) => {
    const { high, low } = candles[i]
    const prev = candles[i - 1].close
    return Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev))
  }

  let sum = 0
  for (let i = 1; i <= period; i += 1) sum += range(i)
  let value = sum / period

  const out = [{ time: candles[period].time, value }]
  for (let i = period + 1; i < candles.length; i += 1) {
    value = (value * (period - 1) + range(i)) / period
    out.push({ time: candles[i].time, value })
  }
  return out
}

/**
 * Supertrend: a trailing stop that flips sides when the close crosses it.
 *
 * Each point carries its direction, because the line is drawn in two colours
 * and the flip is the entire signal.
 */
export function supertrend(candles, period = 10, multiplier = 3) {
  const ranges = atr(candles, period)
  if (!ranges.length) return []

  const offset = candles.length - ranges.length
  const out = []
  let upper = Infinity
  let lower = -Infinity
  let up = true

  for (let i = 0; i < ranges.length; i += 1) {
    const c = candles[i + offset]
    const prevClose = candles[i + offset - 1].close
    const mid = (c.high + c.low) / 2
    const width = ranges[i].value * multiplier

    // Each band only ever tightens while the close stays on its side of it.
    const nextUpper = mid + width < upper || prevClose > upper ? mid + width : upper
    const nextLower = mid - width > lower || prevClose < lower ? mid - width : lower

    if (i === 0) up = c.close >= mid
    else if (up && c.close < nextLower) up = false
    else if (!up && c.close > nextUpper) up = true

    upper = nextUpper
    lower = nextLower
    out.push({ time: c.time, value: up ? lower : upper, up })
  }

  return out
}

/**
 * Ichimoku, with the cloud kept as bar positions rather than times.
 *
 * The cloud is drawn 26 bars ahead of the data it comes from, where no candle
 * and so no time exists yet. Its points carry the index they belong at and the
 * renderer extrapolates, the same way it does for a drawing past the last bar.
 */
export function ichimoku(candles, conversion = 9, base = 26, span = 52, shift = 26) {
  const empty = { conversion: [], base: [], lagging: [], cloud: [] }
  if (!Array.isArray(candles) || candles.length < base) return empty

  const middle = (i, period) =>
    i < period - 1 ? null : (highest(candles, i, period) + lowest(candles, i, period)) / 2

  const out = { conversion: [], base: [], lagging: [], cloud: [] }
  for (let i = 0; i < candles.length; i += 1) {
    const { time, close } = candles[i]
    const a = middle(i, conversion)
    const b = middle(i, base)
    const c = middle(i, span)
    if (a !== null) out.conversion.push({ time, value: a })
    if (b !== null) out.base.push({ time, value: b })
    // Today counts as the first of the 26, so the displacement is one less.
    if (i >= shift - 1) out.lagging.push({ time: candles[i - shift + 1].time, value: close })
    if (b !== null && c !== null) out.cloud.push({ index: i + shift - 1, a: (a + b) / 2, b: c })
  }
  return out
}

/**
 * How much traded at each price, over a run of candles.
 *
 * A candle says how much traded and between which prices, not where between
 * them, so its volume is spread evenly over its range - the convention every
 * package uses when it has bars rather than ticks.
 */
export function volumeProfile(candles, rows = 40) {
  if (!Array.isArray(candles) || !candles.length || rows < 1) return null

  let min = Infinity
  let max = -Infinity
  for (const c of candles) {
    min = Math.min(min, c.low)
    max = Math.max(max, c.high)
  }
  if (!(max > min)) return null

  const step = (max - min) / rows
  const bins = Array.from({ length: rows }, (_, i) => ({
    from: min + i * step,
    to: min + (i + 1) * step,
    up: 0,
    down: 0,
  }))

  for (const c of candles) {
    if (!(c.volume > 0)) continue
    const side = c.close >= c.open ? 'up' : 'down'
    const first = Math.min(rows - 1, Math.floor((c.low - min) / step))
    const last = Math.min(rows - 1, Math.floor((c.high - min) / step))
    const height = c.high - c.low
    for (let i = first; i <= last; i += 1) {
      const share =
        height > 0 ? Math.max(0, Math.min(c.high, bins[i].to) - Math.max(c.low, bins[i].from)) / height : 1
      bins[i][side] += c.volume * share
    }
  }

  let poc = 0
  bins.forEach((b, i) => {
    if (b.up + b.down > bins[poc].up + bins[poc].down) poc = i
  })
  return { bins, poc, peak: bins[poc].up + bins[poc].down }
}
