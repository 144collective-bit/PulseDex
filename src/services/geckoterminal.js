/**
 * OHLCV for PulseChain pools.
 *
 * Exists because the DexScreener embed cannot be relied on. Its URL renders a
 * full chart in a top-level tab but hangs on "Loading pair…" inside a
 * cross-origin iframe, whatever permissions the frame is given - the chart
 * needs storage the browser partitions away from third-party frames. Nothing
 * on our side fixes that, so the chart is drawn from data instead of borrowed
 * from an iframe.
 *
 * GeckoTerminal's public API needs no key and covers PulseChain pools by pool
 * address, which is exactly the identifier the screener already carries.
 */

import { fetchWithTimeout, isTimeout } from '../utils/http.js'

const BASE = 'https://api.geckoterminal.com/api/v2/networks/pulsechain'

/**
 * Short-lived cache, shared across component remounts.
 *
 * The chart remounts on every pair change, and the free tier rate-limits a
 * burst - clicking through pools quickly returned a network failure rather
 * than a 429. Serving a recent response for a pool already viewed keeps that
 * within the limit.
 */
const cache = new Map()
const CACHE_TTL = 30_000

/** Chart intervals, mapped to the timeframe and aggregate the API expects. */
export const CHART_INTERVALS = [
  /*
   * One minute is the finest the source offers and it is verified against the
   * live API, not assumed. A weekly candle is deliberately absent: the same
   * check returns 400 for a seven-day aggregate and `week` is not one of the
   * timeframes this endpoint takes, so offering it would only produce a button
   * that fails.
   */
  /*
   * A thousand bars, which is the most the source gives and costs the same one
   * request. An average needs its own length again before it settles: a 200 EMA
   * over 240 bars had forty points, every one still leaning on its seed.
   */
  { id: '1m', label: '1M', timeframe: 'minute', aggregate: 1, limit: 1000 },
  { id: '5m', label: '5M', timeframe: 'minute', aggregate: 5, limit: 1000 },
  { id: '15m', label: '15M', timeframe: 'minute', aggregate: 15, limit: 1000 },
  { id: '1h', label: '1H', timeframe: 'hour', aggregate: 1, limit: 1000 },
  { id: '4h', label: '4H', timeframe: 'hour', aggregate: 4, limit: 1000 },
  { id: '1d', label: '1D', timeframe: 'day', aggregate: 1, limit: 1000 },
]

export const DEFAULT_INTERVAL = '1h'

export const INTERVAL_SECONDS = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14_400, '1d': 86_400 }

/** The source does not know this pool, so asking again will not help. */
const unknownPool = () => Object.assign(new Error('Chart data unavailable (404)'), { noHistory: true })

/**
 * The raw OHLCV tuples, from our proxy or - failing that - from the source.
 *
 * The fallback is deliberately narrow. It runs when the proxy itself is
 * unreachable or answers 5xx, which means "this deployment cannot serve
 * candles"; it does not run on a 429, because the upstream refusing our server
 * will refuse the browser too, and asking twice only spends the limit faster.
 */
async function readCandleRows(proxyUrl, directUrl) {
  try {
    const res = await fetchWithTimeout(proxyUrl)

    if (res.ok) {
      const json = await res.json()
      if (Array.isArray(json?.ohlcv)) return { rows: json.ohlcv, at: Number(json.at) || Date.now() }
      throw new Error('Chart data unavailable (unexpected response)')
    }

    if (res.status === 429) {
      throw new Error('Chart data is rate limited right now. Try again in a moment.')
    }
    if (res.status === 400) {
      throw new Error('Chart data unavailable (bad request)')
    }
    // A 404 from our own origin means there is no such function; this is the
    // source's own, which the proxy passes on as a 502.
    const answer = await res.json?.().catch(() => null)
    if (answer?.error === 'Upstream returned 404') throw unknownPool()
    // 404, 502, 504: the proxy cannot help. Fall through.
  } catch (err) {
    // A message we already composed is a real answer, not a reason to retry.
    if (err?.message?.startsWith('Chart data')) throw err
    if (isTimeout(err)) throw new Error('Chart data took too long to answer. Try again.')
  }

  return readDirect(directUrl)
}

/** The original path: straight to the provider, CORS and all. */
async function readDirect(url) {
  let res
  try {
    res = await fetchWithTimeout(url)
  } catch (err) {
    if (isTimeout(err)) throw new Error('Chart data took too long to answer. Try again.')

    /*
     * A rejected connection rather than a status.
     *
     * The limiter does not answer with 429 - it stops sending the
     * `Access-Control-Allow-Origin` header, so the browser rejects the
     * response before any code reaches us. This is the failure the proxy above
     * exists to avoid, and reaching it means the proxy was unavailable too.
     */
    throw new Error('Chart data is rate limited right now. Try again in a moment.')
  }

  if (res.status === 429) {
    throw new Error('Chart data is rate limited right now. Try again in a moment.')
  }
  if (res.status === 404) throw unknownPool()
  if (!res.ok) throw new Error(`Chart data unavailable (${res.status})`)

  const json = await res.json()
  return { rows: json?.data?.attributes?.ohlcv_list, at: Date.now() }
}

/** The provider's tuples, newest first, as candles, oldest first. */
export function candlesFromRows(rows) {
  const seen = new Set()
  const candles = []

  // Reverse rather than sort: the API is already ordered, and a sort would
  // hide a malformed response instead of letting the filters below drop it.
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const [time, open, high, low, close, volume] = rows[i] || []
    const t = Number(time)
    if (!t || seen.has(t)) continue

    const c = {
      time: t,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume) || 0,
    }
    // A zero or non-finite price draws as a spike to the axis floor.
    if (![c.open, c.high, c.low, c.close].every((v) => isFinite(v) && v > 0)) continue

    seen.add(t)
    candles.push(c)
  }

  return candles
}

/**
 * Candles for one pool, oldest first.
 *
 * The API returns newest first as `[timestamp, open, high, low, close, volume]`
 * tuples; the chart library rejects unsorted or duplicated timestamps, so the
 * order is reversed and duplicates dropped here rather than at the call site.
 */
export async function getPoolCandles(poolAddress, intervalId, options) {
  return (await getDatedCandles(poolAddress, intervalId, options)).candles
}

/**
 * The same candles, and `at`: when they were read from the provider, in
 * milliseconds. Our edge serves them for up to an hour after that, so a last
 * candle whose time is up may still be one that was cut short.
 */
export async function getDatedCandles(poolAddress, intervalId = DEFAULT_INTERVAL, options = {}) {
  if (!poolAddress) return { candles: [], at: 0 }

  const interval =
    CHART_INTERVALS.find((i) => i.id === intervalId) ||
    CHART_INTERVALS.find((i) => i.id === DEFAULT_INTERVAL)

  /*
   * Which side of the pool to price, when the caller cares.
   *
   * The series is quoted in the pool's own orientation, which is not always
   * the one wanted: PLS is pinned to the DAI/WPLS pool, where DAI is the base
   * token, so the default series is DAI at about $1.00 and would have drawn a
   * flat line labelled PLS. Naming the token leaves no room for that - the API
   * accepts a contract address here and works out the side itself.
   */
  const token = options.tokenAddress ? `&token=${options.tokenAddress}` : ''

  /*
   * Asked for through our own origin.
   *
   * `/api/candles` fetches the same data server-side, where there is no CORS
   * to lose and where one response is cached at the edge for every visitor
   * rather than each of them spending a request from the shared free-tier
   * budget. Going direct is kept as a fallback below, so a deployment without
   * the function - or a broken one - degrades to how this worked before rather
   * than taking every chart down.
   */
  const proxyUrl = `/api/candles?pool=${poolAddress}&interval=${interval.id}${token}`
  const directUrl =
    `${BASE}/pools/${poolAddress}/ohlcv/${interval.timeframe}` +
    `?aggregate=${interval.aggregate}&limit=${interval.limit}${token}`

  const cached = cache.get(proxyUrl)
  if (cached && Date.now() - cached.kept < CACHE_TTL) return cached

  const { rows, at } = await readCandleRows(proxyUrl, directUrl)

  /*
   * A response we cannot read is a failure, not an empty pool.
   *
   * Returning [] for both meant a provider hiccup surfaced as "no price history
   * for this pool" - a confident claim about the market, made from an answer we
   * had not understood, and with no retry offered because nothing had gone
   * wrong as far as the caller could tell. An empty list is still an empty
   * list; a missing one is now an error.
   */
  if (!Array.isArray(rows)) {
    throw new Error('Chart data unavailable (unexpected response)')
  }

  const candles = candlesFromRows(rows)
  const read = { candles, at, kept: Date.now() }
  cache.set(proxyUrl, read)
  // Bounded so a long session cannot grow it without limit.
  if (cache.size > 60) cache.delete(cache.keys().next().value)

  return read
}
