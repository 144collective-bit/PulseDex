import { DIRECT_POOL_MIN_LIQUIDITY } from '../config/dex'
import { venueForDexId } from '../config/venues'
import { formatAddress } from './formatters'
import { tradeThrough } from './liquidityDepth'

/**
 * A token's pools, made comparable.
 *
 * A listing prices each pool on its own terms: the token may be on either side,
 * and the coin it is paired with is valued slightly differently from one pool
 * to the next. Here every pool is seen from the token, and a paired coin is
 * worth the same in all of them.
 */

/** Below this a pool is mostly in the way. */
export const TINY_POOL_USD = 1000
const QUIET_TRADES = 10
const NEW_FOR_MS = 7 * 86_400_000
const PRICE_OFF = 0.02

const lower = (a) => a?.toLowerCase() || ''
const number = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** An exchange's name. Where the listing has only a contract, that is said. */
export function venueName(pair) {
  const id = String(pair?.dexId || '')
  if (/^0x[a-fA-F0-9]{40}$/.test(id)) return `Unknown exchange ${formatAddress(id)}`
  return venueForDexId(id)?.name || id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'Unknown exchange'
}

/** The same pools from two places, the fresher listing's word taken first. */
export function mergePools(fresh, known) {
  const byAddress = new Map()
  for (const p of [...(fresh || []), ...(known || [])]) {
    const id = lower(p?.pairAddress)
    if (id && !byAddress.has(id)) byAddress.set(id, p)
  }
  return [...byAddress.values()]
}

/** By address: a symbol is anyone's to take, and copies of big coins are common. */
export const holdsToken = (pair, address) =>
  Boolean(address) && [pair?.baseToken, pair?.quoteToken].some((t) => lower(t?.address) === lower(address))

export const holdsBoth = (pair, a, b) => lower(a) !== lower(b) && holdsToken(pair, a) && holdsToken(pair, b)

/** The coins a token shares pools with, the most money first. */
export function partnersOf(pairs, address, most = 8) {
  const byAddress = new Map()
  for (const p of (pairs || []).filter((p) => holdsToken(p, address))) {
    const other = lower(p.baseToken.address) === lower(address) ? p.quoteToken : p.baseToken
    const id = lower(other.address)
    const seen = byAddress.get(id) || { ...other, liquidityUsd: 0 }
    byAddress.set(id, { ...seen, liquidityUsd: seen.liquidityUsd + number(p.liquidity?.usd) })
  }
  return [...byAddress.values()].sort((a, b) => b.liquidityUsd - a.liquidityUsd).slice(0, most)
}

/** One line divided by another, at the moments both have. */
export function ratioLine(top, bottom) {
  const under = new Map((bottom || []).filter((c) => c.close > 0).map((c) => [c.time, c.close]))
  return (top || [])
    .filter((c) => c.close > 0 && under.has(c.time))
    .map((c) => {
      const close = c.close / under.get(c.time)
      return { time: c.time, close, high: close, low: close, volume: c.volume }
    })
}

export function describePools(pairs, tokenAddress) {
  const pools = (pairs || []).filter((p) => p?.pairAddress && p.baseToken && p.quoteToken).map((pair) => {
    // A step of a longer route holds neither side of what is being compared.
    const step = !holdsToken(pair, tokenAddress)
    const flipped = !step && lower(pair.baseToken.address) !== lower(tokenAddress)
    const [usd, native] = [number(pair.priceUsd), number(pair.priceNative)]
    const venue = venueForDexId(pair.dexId)
    const { buys = 0, sells = 0 } = pair.txns?.h24 || {}
    return {
      id: lower(pair.pairAddress),
      pair,
      step,
      flipped,
      token: flipped ? pair.quoteToken : pair.baseToken,
      other: flipped ? pair.baseToken : pair.quoteToken,
      held: flipped ? pair.liquidity?.quote : pair.liquidity?.base,
      otherHeld: flipped ? pair.liquidity?.base : pair.liquidity?.quote,
      venue,
      exchange: venueName(pair),
      version: pair.labels?.[0]?.toUpperCase() || '',
      liquidity: number(pair.liquidity?.usd),
      volume: number(pair.volume?.h24),
      buys,
      sells,
      trades: buys + sells,
      // The listing's change is for the other coin when the pool is flipped.
      change: flipped || pair.priceChange?.h24 === undefined ? null : number(pair.priceChange.h24),
      created: number(pair.pairCreatedAt) || null,
      rate: native > 0 ? (flipped ? 1 / native : native) : 0,
      otherUsd: flipped ? usd : native > 0 ? usd / native : 0,
      fee: venue?.fee ?? null,
    }
  })
  pools.sort((a, b) => b.liquidity - a.liquidity)

  // Deepest first, so the first value met for each coin is the best supported.
  const worth = new Map()
  const names = new Map()
  for (const p of pools) {
    const id = lower(p.other.address)
    if (p.otherUsd > 0 && !worth.has(id)) worth.set(id, p.otherUsd)
    const symbol = p.other.symbol || ''
    names.set(symbol, (names.get(symbol) || new Set()).add(id))
  }
  for (const p of pools) {
    p.otherUsd = worth.get(lower(p.other.address)) || 0
    p.price = p.rate * p.otherUsd
    // Two coins going by one symbol: PulseChain has a DAI from Ethereum and a copy.
    p.ambiguous = names.get(p.other.symbol || '').size > 1
  }
  const reference = pools.find((p) => !p.step && p.price > 0)?.price || 0
  for (const p of pools) p.off = !p.step && reference && p.price ? p.price / reference - 1 : 0
  return { pools, reference }
}

/** What to know before using a pool, worst first. */
export function warningsFor(pool, now = Date.now()) {
  const out = []
  if (pool.liquidity < DIRECT_POOL_MIN_LIQUIDITY) {
    out.push({ id: 'thin', label: 'Thin', text: 'There is little money in this pool, so even small trades move its price.' })
  }
  if (pool.trades < QUIET_TRADES) {
    out.push({
      id: 'quiet',
      label: 'Quiet',
      text: pool.trades
        ? `Only ${pool.trades} ${pool.trades === 1 ? 'trade' : 'trades'} in the last 24 hours, so its price and chart may be out of date.`
        : 'Nobody has traded here in the last 24 hours, so its price and chart may be out of date.',
    })
  }
  if (Math.abs(pool.off) > PRICE_OFF) {
    const side = pool.off > 0 ? 'above' : 'below'
    const by = `${(Math.abs(pool.off) * 100).toFixed(1)}%`
    out.push({ id: 'off', label: `${by} ${side}`, text: `The price here is ${by} ${side} the deepest pool.` })
  }
  if (pool.created && now - pool.created < NEW_FOR_MS) {
    out.push({ id: 'new', label: 'New', text: 'This pool opened within the last week.' })
  }
  return out
}

/**
 * One trade put through one pool.
 *
 * Buying, everyone spends the same dollars. Selling, everyone hands over the
 * same number of tokens. `worth` is what comes back in dollars at the reference
 * price, which is what lets the pools be ranked.
 */
export function tryTrade(pool, depth, { side, usd, reference }) {
  if (!depth?.segments.length || pool.step || !(usd > 0) || !(pool.price > 0) || !(reference > 0)) return null
  const fee = depth.fee ?? pool.fee
  const kept = 1 - (fee ?? 0)
  const paid = side === 'buy' ? usd : (usd / reference) * pool.price
  const { move, value, filled } = tradeThrough(depth.segments, paid * kept, side)
  if (!filled) return { filled, fee }
  const tokens = side === 'buy' ? value / pool.price : usd / reference
  return { filled, fee, move, tokens, worth: side === 'buy' ? tokens * reference : value }
}

/** The pools worth pointing at. A pool nobody trades cannot have the best price. */
export function pickPools(pools, trades) {
  const real = pools.filter((p) => !p.step)
  const best = (list, by) => list.reduce((top, p) => (by(p) > (top ? by(top) : 0) ? p : top), null)
  return {
    deepest: best(real, (p) => p.liquidity)?.id,
    busiest: best(real, (p) => p.volume)?.id,
    cheapest: best(
      real.filter((p) => {
        const t = trades.get(p.id)
        return t?.filled && t.fee !== null && p.liquidity >= TINY_POOL_USD && p.trades >= QUIET_TRADES
      }),
      (p) => trades.get(p.id).worth
    )?.id,
  }
}

const SORTS = {
  liquidity: (p) => p.liquidity,
  volume: (p) => p.volume,
  price: (p) => p.price,
  trade: (p, trades) => (trades.get(p.id)?.filled ? trades.get(p.id).worth : -1),
  newest: (p) => p.created || 0,
}
export const POOL_SORTS = Object.keys(SORTS)

/** The pool in use always stays in the list, or it would look like it had gone. */
export function arrangePools(pools, { text = '', exchange = '', hideTiny = false, sort = 'liquidity', ascending = false, current, trades = new Map() }) {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matching = pools.filter((p) => {
    if (exchange && p.exchange !== exchange) return false
    const about = [p.other.symbol, p.other.name, p.token.symbol, p.exchange, p.version, p.id, lower(p.other.address)].join(' ').toLowerCase()
    return words.every((w) => about.includes(w))
  })
  const shown = hideTiny ? matching.filter((p) => p.liquidity >= TINY_POOL_USD || p.id === lower(current)) : matching
  const by = SORTS[sort] || SORTS.liquidity
  const way = ascending ? 1 : -1
  return {
    shown: [...shown].sort((a, b) => way * (by(a, trades) - by(b, trades)) || b.liquidity - a.liquidity),
    hidden: matching.length - shown.length,
  }
}
