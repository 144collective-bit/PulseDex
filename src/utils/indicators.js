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
 *
 * The conventions are TradingView's, down to where each average starts: a
 * reader comparing the two charts should find the same number on the same bar.
 * Where packages differ, `chartStudies.test.js` holds the figures to match.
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
  if (!Array.isArray(candles) || candles.length < Math.max(fast, slow)) {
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

const DAY = 86_400

function sessionOf(time, anchor) {
  const d = new Date(time * 1000)
  if (anchor === 'month') return d.getUTCFullYear() * 12 + d.getUTCMonth()
  const day = Math.floor(time / DAY)
  // 1 January 1970 was a Thursday; +3 puts the boundary on a Monday.
  return anchor === 'week' ? Math.floor((day + 3) / 7) : day
}

/**
 * Volume-weighted average price, restarted at the start of each session.
 *
 * On-chain markets never close, so a session is a UTC day, week or month.
 *
 * `deviation` is how far trades sat from the average, for the bands. `partial`
 * marks a first session joined halfway: the trades before the loaded candles
 * are missing from it, so it is not the session's average and must not be
 * passed off as one. `whole` says there was nothing before them to miss.
 */
export function vwap(candles, anchor = 'day', { whole = false } = {}) {
  if (!Array.isArray(candles) || !candles.length) return []

  const first = sessionOf(candles[0].time, anchor)
  const joined = !whole && sessionOf(candles[0].time - 1, anchor) === first

  const out = []
  let session = null
  let pv = 0
  let ppv = 0
  let volume = 0

  for (const c of candles) {
    const s = sessionOf(c.time, anchor)
    if (s !== session) {
      session = s
      pv = 0
      ppv = 0
      volume = 0
    }
    const p = typical(c)
    pv += p * c.volume
    ppv += p * p * c.volume
    volume += c.volume
    // Nothing traded yet this session, so there is no average to state.
    if (!(volume > 0)) continue
    const value = pv / volume
    out.push({
      time: c.time,
      value,
      deviation: Math.sqrt(Math.max(0, ppv / volume - value * value)),
      partial: joined && s === first,
    })
  }

  return out
}

/**
 * Which session a VWAP restarts on.
 *
 * The one chosen, unless a candle is as long as that session: an average
 * restarted on every bar is just the bar, so a daily chart uses the month.
 */
export function vwapAnchor(interval, chosen = 'day') {
  return interval === '1d' && chosen === 'day' ? 'month' : chosen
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

/** A simple average of a study's own points, or of any other run of figures. */
export const smaOf = (points, period) =>
  sma(points.map((p) => ({ time: p.time, close: p.value })), period)

/**
 * Stochastic: where the close sits in its recent range, smoothed.
 *
 * A window with no range has no position in it. Those bars add nothing to the
 * averages, which hold where they were until the price moves again.
 */
export function stochastic(candles, period = 14, smooth = 1, signal = 3) {
  if (!Array.isArray(candles) || candles.length < period) return { k: [], d: [] }

  const k = []
  const recent = []
  for (let i = period - 1; i < candles.length; i += 1) {
    const hi = highest(candles, i, period)
    const lo = lowest(candles, i, period)
    if (hi > lo) {
      recent.push(((candles[i].close - lo) / (hi - lo)) * 100)
      if (recent.length > smooth) recent.shift()
    }
    if (recent.length === smooth) {
      k.push({ time: candles[i].time, value: recent.reduce((a, b) => a + b, 0) / smooth })
    }
  }

  return { k, d: smaOf(k, signal) }
}

/** Wilder's smoothing, seeded with a plain average. Null until it has one. */
function wilder(values, period) {
  const out = new Array(values.length).fill(null)
  let sum = 0
  let prev = null
  for (let i = 0; i < values.length; i += 1) {
    if (i < period) sum += values[i]
    if (i === period - 1) prev = sum / period
    else if (i >= period) prev = (prev * (period - 1) + values[i]) / period
    out[i] = prev
  }
  return out
}

const trueRange = (candles, i) => {
  const { high, low } = candles[i]
  // The first bar has no close before it; its own range is all there is.
  if (i === 0) return high - low
  const prev = candles[i - 1].close
  return Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev))
}

/** Average true range, by Wilder's smoothing, counting from the first bar. */
export function atr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period) return []
  const values = wilder(candles.map((_, i) => trueRange(candles, i)), period)
  return candles.slice(period - 1).map((c, i) => ({ time: c.time, value: values[i + period - 1] }))
}

/**
 * Supertrend: a trailing stop that flips sides when the close crosses it.
 *
 * Each point carries its direction, because the line is drawn in two colours
 * and the flip is the entire signal. It opens on the falling side, as there is
 * no earlier stop for the first bar to have been above.
 */
export function supertrend(candles, period = 10, multiplier = 3) {
  const ranges = atr(candles, period)
  const offset = candles.length - ranges.length
  const out = []
  let upper = 0
  let lower = 0

  for (let i = 0; i < ranges.length; i += 1) {
    const c = candles[i + offset]
    const prevClose = candles[i + offset - 1]?.close ?? 0
    const mid = (c.high + c.low) / 2
    const width = ranges[i].value * multiplier

    // Each band only ever tightens while the close stays on its side of it.
    const nextUpper = i === 0 || mid + width < upper || prevClose > upper ? mid + width : upper
    const nextLower = mid - width > lower || prevClose < lower ? mid - width : lower

    const last = out.at(-1)
    let up = false
    if (last) up = last.value === upper ? c.close > nextUpper : !(c.close < nextLower)

    upper = nextUpper
    lower = nextLower
    out.push({ time: c.time, value: up ? lower : upper, up })
  }

  return out
}

/** On-balance volume: volume added on a rise and taken off on a fall. */
export function obv(candles) {
  if (!Array.isArray(candles)) return []
  let total = 0
  return candles.slice(1).map((c, i) => {
    total += Math.sign(c.close - candles[i].close) * c.volume
    return { time: c.time, value: total }
  })
}

/** Commodity channel index: how unusual the typical price is for its window. */
export function cci(candles, period = 20) {
  if (!Array.isArray(candles)) return []
  const prices = candles.map(typical)
  const out = []
  for (let i = period - 1; i < candles.length; i += 1) {
    const span = prices.slice(i - period + 1, i + 1)
    const mean = span.reduce((a, b) => a + b, 0) / period
    const spread = span.reduce((a, b) => a + Math.abs(b - mean), 0) / period
    // Against the price, not zero: a flat window still adds up to a stray bit.
    if (spread > mean * 1e-12) out.push({ time: candles[i].time, value: (prices[i] - mean) / (0.015 * spread) })
  }
  return out
}

/** Williams %R: how far the close is below the window's high, from 0 to -100. */
export function williamsR(candles, period = 14) {
  if (!Array.isArray(candles)) return []
  const out = []
  for (let i = period - 1; i < candles.length; i += 1) {
    const hi = highest(candles, i, period)
    const lo = lowest(candles, i, period)
    if (hi > lo) out.push({ time: candles[i].time, value: (100 * (candles[i].close - hi)) / (hi - lo) })
  }
  return out
}

/** Money flow index: an RSI of dollars traded rather than of price alone. */
export function mfi(candles, period = 14) {
  if (!Array.isArray(candles)) return []
  const prices = candles.map(typical)
  const flow = candles.map((c, i) => {
    const change = i ? prices[i] - prices[i - 1] : null
    const money = prices[i] * c.volume
    // The first bar has nothing to compare with, so it counts on both sides.
    return { up: change === null || change > 0 ? money : 0, down: change === null || change < 0 ? money : 0 }
  })
  const out = []
  for (let i = period - 1; i < candles.length; i += 1) {
    let up = 0
    let down = 0
    for (let j = i - period + 1; j <= i; j += 1) {
      up += flow[j].up
      down += flow[j].down
    }
    out.push({ time: candles[i].time, value: down === 0 ? 100 : 100 - 100 / (1 + up / down) })
  }
  return out
}

/** Directional movement: +DI, -DI, and ADX for how strong the trend is. */
export function adx(candles, period = 14, smoothing = 14) {
  const out = { plus: [], minus: [], adx: [] }
  if (!Array.isArray(candles) || candles.length <= period) return out

  const moves = candles.slice(1).map((c, i) => {
    const up = c.high - candles[i].high
    const down = candles[i].low - c.low
    // Equal moves cancel. Compared against the price, since two differences
    // that are the same on paper rarely are in floating point.
    const clear = c.close * 1e-10
    return { up: up - down > clear && up > 0 ? up : 0, down: down - up > clear && down > 0 ? down : 0 }
  })
  const range = wilder(moves.map((_, i) => trueRange(candles, i + 1)), period)
  const up = wilder(moves.map((m) => m.up), period)
  const down = wilder(moves.map((m) => m.down), period)

  const strength = []
  for (let i = period - 1; i < moves.length; i += 1) {
    if (!(range[i] > 0)) continue
    const { time } = candles[i + 1]
    const plus = (100 * up[i]) / range[i]
    const minus = (100 * down[i]) / range[i]
    out.plus.push({ time, value: plus })
    out.minus.push({ time, value: minus })
    strength.push({ time, value: (100 * Math.abs(plus - minus)) / (plus + minus || 1) })
  }
  wilder(strength.map((s) => s.value), smoothing).forEach((value, i) => {
    if (value !== null) out.adx.push({ time: strength[i].time, value })
  })
  return out
}

/** Parabolic SAR: Wilder's trailing stop, drawn as dots that jump sides. */
export function parabolicSar(candles, start = 0.02, step = 0.02, max = 0.2) {
  if (!Array.isArray(candles) || candles.length < 2) return []

  let up = candles[1].close > candles[0].close
  let extreme = up ? candles[1].high : candles[1].low
  let stop = up ? candles[0].low : candles[0].high
  let speed = start

  const out = []
  for (let i = 1; i < candles.length; i += 1) {
    const { time, high, low } = candles[i]
    let fresh = i === 1
    stop += speed * (extreme - stop)

    // Touching is not crossing, and matching a high is not making a new one,
    // though either can come out a rounding error past it.
    const speck = high * 1e-10
    if (up ? stop - low > speck : high - stop > speck) {
      stop = up ? Math.max(high, extreme) : Math.min(low, extreme)
      up = !up
      extreme = up ? high : low
      speed = start
      fresh = true
    }
    if (!fresh && (up ? high - extreme > speck : extreme - low > speck)) {
      extreme = up ? high : low
      speed = Math.min(speed + step, max)
    }

    // Never inside the range of the two bars before.
    for (const c of [candles[i - 1], candles[i - 2]]) {
      if (c) stop = up ? Math.min(stop, c.low) : Math.max(stop, c.high)
    }
    out.push({ time, value: stop, up })
  }
  return out
}

/**
 * Ichimoku, with the cloud kept as bar positions rather than times.
 *
 * The cloud is drawn `shift` bars ahead of the data it comes from, where no candle
 * and so no time exists yet. Its points carry the index they belong at and the
 * renderer extrapolates, the same way it does for a drawing past the last bar.
 */
export function ichimoku(candles, conversion = 9, base = 26, span = 52, shift = 26) {
  const middle = (i, period) =>
    i < period - 1 ? null : (highest(candles, i, period) + lowest(candles, i, period)) / 2

  const out = { conversion: [], base: [], lagging: [], cloud: [] }
  if (!Array.isArray(candles)) return out
  for (let i = 0; i < candles.length; i += 1) {
    const { time, close } = candles[i]
    const a = middle(i, conversion)
    const b = middle(i, base)
    const c = middle(i, span)
    if (a !== null) out.conversion.push({ time, value: a })
    if (b !== null) out.base.push({ time, value: b })
    // Today counts as the first of them, so the displacement is one less.
    if (i >= shift - 1) out.lagging.push({ time: candles[i - shift + 1].time, value: close })
    // The first edge of the cloud is known well before the second.
    const lead = a !== null && b !== null ? (a + b) / 2 : null
    if (lead !== null || c !== null) out.cloud.push({ index: i + shift - 1, a: lead, b: c })
  }
  return out
}

/**
 * How much traded at each price, over a run of candles.
 *
 * A candle says how much traded and between which prices, not where between
 * them, so its volume is spread evenly over its range - the convention every
 * package uses when it has bars rather than ticks.
 *
 * `low` and `high` are the rows the value area runs between: out from the
 * busiest one, a row at a time towards whichever side traded more, until
 * `area` percent of the volume is inside.
 */
export function volumeProfile(candles, rows = 24, area = 70) {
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

  const at = (i) => (bins[i] ? bins[i].up + bins[i].down : -1)
  const wanted = (bins.reduce((sum, _, i) => sum + at(i), 0) * area) / 100
  let low = poc
  let high = poc
  let held = at(poc)
  while (held < wanted && (low > 0 || high < rows - 1)) {
    const next = at(high + 1) >= at(low - 1) ? (high += 1) : (low -= 1)
    held += at(next)
  }
  return { bins, poc, low, high, peak: at(poc) }
}
