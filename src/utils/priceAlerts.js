/** Alerts, as data. Watching and announcing them happens elsewhere. */

import { INTERVAL_SECONDS } from '../services/geckoterminal'
import { macd, rsi } from './indicators'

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

const LENGTHS = { rsi: ['length'], macd: ['fast', 'slow', 'signal'] }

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
    params: Object.fromEntries(LENGTHS[kind].map((k) => [k, params[k]])),
    since: Math.floor(Date.now() / 1000),
    hitAt: null,
  }
}

/** What a study alert is waiting for, in words. */
export function describeStudyAlert({ kind, params, interval, direction, level }) {
  const on = interval.toUpperCase()
  if (kind === 'rsi') return `RSI ${params.length} ${direction === 'up' ? 'above' : 'below'} ${level} on ${on}`
  return `MACD crosses ${direction} on ${on}`
}

/**
 * When a study alert was met, as the time of the candle that did it, or null.
 *
 * Only finished candles count. One still forming can cross and cross back
 * before it closes, which would send somebody to look at nothing. Every one
 * finished since the alert was set is checked rather than only the newest, so
 * a slow poll or a sleeping laptop does not step over the one that mattered.
 */
export function studyCrossing(alert, candles, now = Date.now() / 1000) {
  const span = INTERVAL_SECONDS[alert.interval]
  const done = candles.filter((c) => c.time + span <= now)

  // Above zero is past the line, on whichever side the alert is watching.
  let gap
  if (alert.kind === 'rsi') {
    gap = rsi(done, alert.params.length).map((p) => ({ time: p.time, value: p.value - alert.level }))
  } else {
    gap = macd(done, alert.params.fast, alert.params.slow, alert.params.signal).histogram
  }
  const sign = alert.direction === 'up' ? 1 : -1
  for (let i = 1; i < gap.length; i += 1) {
    if (gap[i].time + span <= alert.since) continue
    if (gap[i].value * sign > 0 && gap[i - 1].value * sign <= 0) return gap[i].time
  }
  return null
}

const whole = (n) => Number.isInteger(n) && n >= 1 && n <= 500

function normalizeStudy(a) {
  if (!LENGTHS[a.kind].every((k) => whole(a.params?.[k])) || !INTERVAL_SECONDS[a.interval]) return null
  if (!Number.isFinite(a.since)) return null
  if (a.kind === 'rsi' && !(a.level > 0 && a.level < 100)) return null
  return {
    kind: a.kind,
    tokenAddress: /^0x[0-9a-f]{40}$/i.test(a.tokenAddress || '') ? a.tokenAddress : null,
    interval: a.interval,
    params: Object.fromEntries(LENGTHS[a.kind].map((k) => [k, a.params[k]])),
    since: a.since,
    ...(a.kind === 'rsi' ? { level: a.level } : {}),
  }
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
      const about = Object.hasOwn(LENGTHS, a.kind ?? '')
        ? normalizeStudy(a)
        : Number.isFinite(a.price) && a.price > 0 && { kind: 'price', price: a.price }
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
