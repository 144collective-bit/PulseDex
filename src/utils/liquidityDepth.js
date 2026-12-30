/**
 * How much money stands between the price now and any other price.
 *
 * An exchange with an order book can list its bids and asks. A pool has none:
 * what it has is a formula, and the formula says exactly how much must be
 * bought or sold to move the price from one level to another. That is what is
 * computed here - not resting orders, but the same question answered.
 *
 * Every pool, of either kind, reduces to the same thing. In terms of `u`, the
 * square root of (price / price now), the quote asset that changes hands is a
 * constant times the distance moved in `u`:
 *
 *   - a classic x*y=k pool has one constant, over every price
 *   - a concentrated (V3) pool has a different one between each pair of ticks
 *
 * So a pool is a list of `{ from, to, usd }` segments, and depth is a sum of
 * overlaps. Trading fees are left out: they raise the cost of getting to a
 * price by the pool's fee, but they are not liquidity.
 */

const Q96 = 2 ** 96

/** A classic pool. `quoteUsd` is the dollar value of its quote-side reserve. */
export function classicPool(quoteUsd) {
  return quoteUsd > 0 ? [{ from: 0, to: Infinity, usd: quoteUsd }] : []
}

/**
 * A concentrated pool, from its current state and its initialised ticks.
 *
 * @param {object} pool
 * @param {bigint} pool.sqrtPriceX96
 * @param {bigint} pool.liquidity      Active at the current price.
 * @param {number} pool.tick
 * @param {{tick:number, net:bigint}[]} pool.ticks  Initialised, within the scan.
 * @param {number} pool.minTick        Edges of what was scanned; nothing is
 * @param {number} pool.maxTick        claimed about prices beyond them.
 * @param {boolean} pool.baseIsToken0
 * @param {number} pool.quoteDecimals
 * @param {number} pool.quotePriceUsd
 */
export function concentratedPool({
  sqrtPriceX96, liquidity, tick, ticks, minTick, maxTick, baseIsToken0, quoteDecimals, quotePriceUsd,
}) {
  const sqrtP = Number(sqrtPriceX96) / Q96
  if (!(sqrtP > 0) || !(quotePriceUsd > 0)) return []

  const sqrtAt = (t) => 1.0001 ** (t / 2)
  const sorted = [...ticks].sort((a, b) => a.tick - b.tick)
  const ranges = []

  const add = (lo, hi, L) => {
    if (L > 0n && hi > lo) ranges.push({ lo, hi, L: Number(L) })
  }

  // Upwards: crossing a tick adds its net liquidity.
  let L = liquidity
  let at = sqrtP
  for (const t of sorted.filter((x) => x.tick > tick)) {
    add(at, sqrtAt(t.tick), L)
    at = sqrtAt(t.tick)
    L += t.net
  }
  add(at, sqrtAt(maxTick), L)

  // Downwards: crossing one removes it.
  L = liquidity
  at = sqrtP
  for (const t of sorted.filter((x) => x.tick <= tick).reverse()) {
    add(sqrtAt(t.tick), at, L)
    at = sqrtAt(t.tick)
    L -= t.net
  }
  add(sqrtAt(minTick), at, L)

  // A pool that holds the token as token1 quotes it upside down.
  const s0 = baseIsToken0 ? sqrtP : 1 / sqrtP
  const unit = (s0 * quotePriceUsd) / 10 ** quoteDecimals

  return ranges.map(({ lo, hi, L: l }) => ({
    from: (baseIsToken0 ? lo : 1 / hi) / s0,
    to: (baseIsToken0 ? hi : 1 / lo) / s0,
    usd: l * unit,
  }))
}

/** Dollars traded while the price goes from `a` to `b`, each a multiple of now. */
export function depthBetween(segments, a, b) {
  const lo = Math.sqrt(Math.max(0, Math.min(a, b)))
  const hi = Math.sqrt(Math.max(0, Math.max(a, b)))
  let total = 0
  for (const s of segments) {
    const overlap = Math.min(hi, s.to) - Math.max(lo, s.from)
    if (overlap > 0) total += overlap * s.usd
  }
  return total
}

/** The same, from the price now: what it takes to push the price to `ratio`. */
export const depthTo = (segments, ratio) => depthBetween(segments, 1, ratio)

/** Depth cut into rows for drawing, split where the price is now. */
export function depthBands(segments, price, from, to, rows = 48) {
  if (!segments?.length || !(price > 0) || !(to > from)) return []

  const step = (to - from) / rows
  const out = []
  for (let i = 0; i < rows; i += 1) {
    const lo = Math.max(from + i * step, 0)
    const hi = from + (i + 1) * step
    if (!(hi > lo)) continue
    // The row the price is in belongs to both sides, so it becomes two.
    const cuts = lo < price && hi > price ? [[lo, price], [price, hi]] : [[lo, hi]]
    for (const [a, b] of cuts) {
      const usd = depthBetween(segments, a / price, b / price)
      if (usd > 0) out.push({ from: a, to: b, usd, side: b <= price ? 'support' : 'resistance' })
    }
  }
  return out
}

/**
 * What a trade does to a pool, and what comes out of it.
 *
 * `usd` is the dollars going in with the fee already taken off, whichever side
 * is being paid in. `value` is what comes out in dollars at the price before
 * the trade, so the two would be equal if the trade moved nothing. `move` is
 * where the price ends up, as a fraction of where it was.
 */
export function tradeThrough(segments, usd, side) {
  const buying = side === 'buy'
  const ahead = segments
    .filter((s) => (buying ? s.to > 1 : s.from < 1))
    .sort((a, b) => (buying ? a.from - b.from : b.to - a.to))
  let left = usd
  let value = 0
  let u = 1
  for (const s of ahead) {
    if (left <= 0) break
    if (buying) {
      const start = Math.max(1, s.from)
      const end = Math.min(s.to, start + left / s.usd)
      left = end < s.to ? 0 : left - (end - start) * s.usd
      value += s.usd * (1 / start - 1 / end)
      u = end
    } else {
      const start = Math.min(1, s.to)
      const end = Math.max(s.from, 1 / (1 / start + left / s.usd))
      left = end > s.from ? 0 : left - s.usd * (1 / end - 1 / start)
      value += s.usd * (start - end)
      u = end
    }
  }
  return { move: u * u - 1, value, filled: left <= usd * 1e-9 }
}
