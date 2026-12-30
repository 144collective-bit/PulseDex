/** Saved ratios: two tokens, which way round, and the pool that prices them. */

export const MOST_SAVED = 20

const ADDRESS = /^0x[a-f0-9]{40}$/
const lower = (v) => String(v || '').toLowerCase()

/** The same two tokens either way round are the same ratio. */
export const ratioKey = (a, b) => [lower(a?.address), lower(b?.address)].sort().join('-')

function token(t) {
  const address = lower(t?.address)
  if (!ADDRESS.test(address) || typeof t.symbol !== 'string' || !t.symbol) return null
  const out = { address, symbol: t.symbol.slice(0, 40) }
  if (typeof t.logo === 'string' && t.logo.startsWith('https://')) out.logo = t.logo
  return out
}

/** Whatever was stored, as a list that is safe to draw. */
export function normalizeRatios(items) {
  const seen = new Set()
  return (Array.isArray(items) ? items : []).flatMap((item) => {
    const [a, b, pool] = [token(item?.a), token(item?.b), lower(item?.pool)]
    const key = ratioKey(a, b)
    if (!a || !b || a.address === b.address || !ADDRESS.test(pool) || seen.has(key)) return []
    seen.add(key)
    return [{ a, b, pool }]
  }).slice(0, MOST_SAVED)
}

/** The deepest pool that has a contract to ask for its price. */
export const pricingPool = (pools) => pools.find((p) => ADDRESS.test(p.id) && p.rate > 0)?.id || null

/**
 * What one `a` is in `b`, now and against a day ago.
 *
 * A pool only knows token0 and token1, which are in order of address, so `now`
 * and `before` are raw token1 for one raw token0.
 */
export function ratioFrom({ a, b, decimalsA, decimalsB, now, before }) {
  if (!(now > 0) || decimalsA == null || decimalsB == null) return null
  const first = lower(a) < lower(b)
  const way = (raw) => (first ? raw : 1 / raw)
  return {
    rate: way(now) * 10 ** (decimalsA - decimalsB),
    change: before > 0 ? way(now) / way(before) - 1 : null,
  }
}
