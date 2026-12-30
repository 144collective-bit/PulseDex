/** Alerts, as data. Watching and announcing them happens elsewhere. */

import { INTERVAL_SECONDS } from '../services/geckoterminal'
import { macd, rsi, stochastic, supertrend } from './indicators'
import { STRETCHED, crossings, flips } from './studyState'

const MAX_ALERTS = 40
let seq = 0

export function createAlert({ pairAddress, symbol, price, now }) {
  seq += 1
  return {
    id: `a${Date.now().toString(36)}${seq}`,
    kind: 'price',
    pairAddress: pairAddress.toLowerCase(),
    symbol,
    price,
    // Fixed when it is set: an alert above the price waits for a rise, and
    // must not go off because the page was reloaded after it.
    direction: price >= now ? 'up' : 'down',
    hitAt: null,
  }
}

export function isHit(alert, price) {
  if (alert.kind !== 'price' || alert.hitAt || !(price > 0)) return false
  return alert.direction === 'up' ? price >= alert.price : price <= alert.price
}

/**
 * An alert on what one token is worth in another.
 *
 * `price` is so many `b` for one `a`, whichever way round the page shows it
 * later. `pairAddress` is the pool that decides.
 */
export function createRatioAlert({ pairAddress, a, b, price, now, repeat = false }) {
  const side = ({ address, symbol }) => ({ address: address.toLowerCase(), symbol })
  return {
    ...createAlert({ pairAddress, symbol: `${a.symbol}/${b.symbol}`, price, now }),
    kind: 'ratio',
    a: side(a),
    b: side(b),
    repeat,
    // Whether it is waiting. After going off it rests until the ratio is back.
    armed: true,
    lastAt: null,
  }
}

/** How far back past its level a ratio goes before the same alert may go off again. */
const REARM = 0.003

/** What a fresh ratio does to an alert: 'hit', 'arm', or null for nothing. */
export function ratioStep(alert, rate) {
  if (alert.kind !== 'ratio' || alert.hitAt || !(rate > 0)) return null
  const up = alert.direction === 'up'
  if (alert.armed) return (up ? rate >= alert.price : rate <= alert.price) ? 'hit' : null
  return (up ? rate < alert.price * (1 - REARM) : rate > alert.price * (1 + REARM)) ? 'arm' : null
}

export const sameRatioAlert = (x, y) =>
  x.kind === 'ratio' && y.kind === 'ratio' && x.a.address === y.a.address && x.b.address === y.b.address &&
  x.price === y.price && x.direction === y.direction

/** The settings each study is worked out from, and what they may be. */
const whole = (n) => Number.isInteger(n) && n >= 1 && n <= 500
const factor = (n) => Number.isFinite(n) && n > 0 && n <= 50
const FIGURES = {
  rsi: { length: whole },
  macd: { fast: whole, slow: whole, signal: whole },
  supertrend: { length: whole, mult: factor },
  stoch: { length: whole, smooth: whole, signal: whole },
}
const figuresOf = (kind, params) => Object.fromEntries(Object.keys(FIGURES[kind]).map((k) => [k, params[k]]))

/**
 * An alert on a study rather than on a price.
 *
 * It keeps the numbers the study had when it was set. Changing the chart's RSI
 * to 7 should not quietly change what an alert on RSI 14 is waiting for.
 */
export function createStudyAlert({ kind, pairAddress, tokenAddress, symbol, interval, direction, level = null, params }) {
  seq += 1
  return {
    id: `a${Date.now().toString(36)}${seq}`,
    kind,
    pairAddress: pairAddress.toLowerCase(),
    tokenAddress: tokenAddress || null,
    symbol,
    interval,
    direction,
    ...(kind === 'rsi' ? { level } : {}),
    params: figuresOf(kind, params),
    since: Math.floor(Date.now() / 1000),
    // Told about once, unless the reader asks for every time.
    repeat: false,
    lastAt: null,
    hitAt: null,
  }
}

/** What a study alert is waiting for, in words. */
export function describeStudyAlert({ kind, params, interval, direction, level }) {
  const on = interval.toUpperCase()
  const up = direction === 'up'
  const figures = Object.values(params).join('/')
  if (kind === 'rsi') return `RSI ${figures} ${up ? 'above' : 'below'} ${level} on ${on}`
  if (kind === 'supertrend') return `Supertrend ${figures} turns to ${up ? 'Buy' : 'Sell'} on ${on}`
  if (kind === 'stoch') return `Stochastic ${figures} crosses ${direction} while ${up ? 'oversold' : 'overbought'} on ${on}`
  return `MACD crosses ${direction} on ${on}`
}

export const isStudyAlert = (a) => Object.hasOwn(FIGURES, a.kind)

/** Whether two study alerts are waiting for the same thing. */
export const sameStudyAlert = (a, b) =>
  isStudyAlert(a) &&
  a.kind === b.kind &&
  a.pairAddress === b.pairAddress &&
  describeStudyAlert(a) === describeStudyAlert(b) &&
  Object.keys(a.params).every((k) => a.params[k] === b.params[k])

/** Every candle on which a study turned, by the rules the chart marks them with. */
function turns({ kind, params, level }, candles) {
  const run = (points) => points.map(({ time, value }) => ({ index: time, value }))
  if (kind === 'supertrend') {
    return flips(supertrend(candles, params.length, params.mult)).map(({ time, up }) => ({ on: time, up }))
  }
  if (kind === 'rsi') {
    const line = run(rsi(candles, params.length))
    return crossings(line, line.map(({ index }) => ({ index, value: level })))
  }
  if (kind === 'stoch') {
    const { k, d } = stochastic(candles, params.length, params.smooth, params.signal)
    const [high, low] = STRETCHED.stoch
    return crossings(run(k), run(d)).filter((x) => (x.up ? x.value <= low : x.value >= high))
  }
  const both = macd(candles, params.fast, params.slow, params.signal)
  return crossings(run(both.macd), run(both.signal))
}

/**
 * When a study alert was met, as the time of the candle that did it, or null.
 *
 * Only finished candles count. One still forming can cross and cross back
 * before it closes, which would send somebody to look at nothing. `now` is
 * when the candles were read, not when they are looked at. Every one finished
 * since the alert was set is checked rather than only the newest, so a slow
 * poll or a sleeping laptop does not step over the one that mattered. An alert
 * that repeats answers with the latest: a laptop waking up needs to say where
 * things stand, not to list the night.
 */
export function studyCrossing(alert, candles, now = Date.now() / 1000) {
  const span = INTERVAL_SECONDS[alert.interval]
  const done = candles.filter((c) => c.time + span <= now)
  const met = turns(alert, done).filter((t) => t.up === (alert.direction === 'up') && t.on + span > alert.since)
  return (alert.repeat ? met.at(-1) : met[0])?.on ?? null
}

/** An alert once it has gone off, `on` the candle that did it. */
export function settle(alert, on, now = Date.now()) {
  if (!alert.repeat) return { ...alert, hitAt: now }
  if (alert.kind === 'ratio') return { ...alert, armed: false, lastAt: Math.floor(now / 1000) }
  return { ...alert, since: on + INTERVAL_SECONDS[alert.interval], lastAt: on }
}

/** Once or every time. Asking for more from one that is done sets it again, from now. */
export function setRepeat(alert, repeat, now = Date.now()) {
  if (!repeat || !alert.hitAt) return { ...alert, repeat }
  if (alert.kind === 'ratio') return { ...alert, repeat, hitAt: null, armed: false }
  return { ...alert, repeat, hitAt: null, since: Math.floor(now / 1000) }
}

function normalizeStudy(a) {
  if (!Object.entries(FIGURES[a.kind]).every(([k, ok]) => ok(a.params?.[k]))) return null
  if (!Object.hasOwn(INTERVAL_SECONDS, a.interval ?? '')) return null
  if (!Number.isFinite(a.since)) return null
  if (a.kind === 'rsi' && !(a.level > 0 && a.level < 100)) return null
  return {
    kind: a.kind,
    tokenAddress: /^0x[0-9a-f]{40}$/i.test(a.tokenAddress || '') ? a.tokenAddress : null,
    interval: a.interval,
    params: figuresOf(a.kind, a.params),
    since: a.since,
    repeat: Boolean(a.repeat),
    lastAt: Number.isFinite(a.lastAt) ? a.lastAt : null,
    ...(a.kind === 'rsi' ? { level: a.level } : {}),
  }
}

function normalizeRatio(a) {
  const side = (t) =>
    /^0x[0-9a-f]{40}$/.test(t?.address || '') && typeof t.symbol === 'string' && { address: t.address, symbol: t.symbol.slice(0, 40) }
  const [first, second] = [side(a.a), side(a.b)]
  if (!first || !second || first.address === second.address || a.pairAddress.length !== 42) return null
  if (!Number.isFinite(a.price) || a.price <= 0) return null
  return {
    kind: 'ratio',
    a: first,
    b: second,
    price: a.price,
    repeat: Boolean(a.repeat),
    armed: a.armed !== false,
    lastAt: Number.isFinite(a.lastAt) ? a.lastAt : null,
  }
}

function aboutOf(a) {
  if (a.kind === 'ratio') return normalizeRatio(a)
  if (Object.hasOwn(FIGURES, a.kind ?? '')) return normalizeStudy(a)
  return Number.isFinite(a.price) && a.price > 0 && { kind: 'price', price: a.price }
}

export function normalizeAlerts(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (a) =>
        typeof a?.id === 'string' &&
        /^0x[0-9a-f]{40,64}$/.test(a.pairAddress || '') &&
        (a.direction === 'up' || a.direction === 'down')
    )
    .map((a) => {
      const about = aboutOf(a)
      return (
        about && {
          id: a.id,
          pairAddress: a.pairAddress,
          symbol: String(a.symbol || 'Token').slice(0, 24),
          direction: a.direction,
          hitAt: Number.isFinite(a.hitAt) ? a.hitAt : null,
          ...about,
        }
      )
    })
    .filter(Boolean)
    .slice(-MAX_ALERTS)
}

/** "$0.0000035", "0.0000035" or "480M" in, a number out; null if it is neither. */
export function parseAmount(text) {
  let clean = String(text).trim()
  // Commas only as thousands. "0,0000035" is a decimal to half the world, and
  // dropping its comma would set the alert at thirty-five dollars.
  if (/^\$?\s*[1-9]\d{0,2}(,\d{3})+(?!\d)/.test(clean)) clean = clean.replace(/,/g, '')
  const m = /^\$?\s*(\d*\.?\d+(?:e-?\d+)?)\s*([kmbt])?$/i.exec(clean)
  if (!m) return null
  const n = Number(m[1]) * { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]?.toLowerCase()] || Number(m[1])
  return n > 0 && Number.isFinite(n) ? n : null
}
