import { candlesFromRows } from '../../src/services/geckoterminal.js'
import { fetchWithTimeout } from '../../src/utils/http.js'

/** What the link pages and pictures read. The app's own client is not used for
 *  this, because it brings its logo catalogue with it. */

export const SITE = 'https://www.pulsedex.net'
const DEX = 'https://api.dexscreener.com/latest/dex'

async function read(url) {
  const res = await fetchWithTimeout(url, { timeout: 6000 })
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return res.json()
}

const onPulse = (json) => (json.pairs || []).filter((p) => p.chainId === 'pulsechain')

/** Where a graduated token trades. */
export const getPairs = async (token) => onPulse(await read(`${DEX}/tokens/${token}`))

/** One pair by its own address, or null when it is not listed. */
export const getPair = async (address) => onPulse(await read(`${DEX}/pairs/pulsechain/${address}`))[0] ?? null

/**
 * Hourly candles, or null when they cannot be had.
 *
 * Through the site's own address, so the edge's copy is used: the provider
 * limits how often it may be asked, and the screener's chart asks for these.
 */
export async function getHourly(pool, token) {
  try {
    const { ohlcv } = await read(`${SITE}/api/candles?pool=${pool}&interval=1h&token=${token}`)
    return candlesFromRows(ohlcv)
  } catch (err) {
    console.error('link candles:', err.message)
    return null
  }
}
