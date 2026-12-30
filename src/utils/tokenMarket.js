const WINDOWS = [['5m', 'm5'], ['1h', 'h1'], ['6h', 'h6'], ['24h', 'h24']]

/**
 * The pools listed with this token as their base. A listing's price, cap, links
 * and artwork all describe its base, so a pool with the token on the other
 * side says nothing about it.
 */
export function poolsOf(pairs, address) {
  if (!address) return []
  const wanted = address.toLowerCase()
  return (pairs || []).filter((p) => p.baseToken?.address?.toLowerCase() === wanted)
}

const sum = (list, read) => list.reduce((total, item) => total + (Number(read(item)) || 0), 0)

/** How a graduated token is trading, or null when it is not listed anywhere. */
export function tokenMarket(pairs, address) {
  const pools = poolsOf(pairs, address)
  if (!pools.length) return null

  const depth = (p) => Number(p.liquidity?.usd) || 0
  const main = pools.reduce((best, p) => (depth(p) > depth(best) ? p : best))

  return {
    marketCap: Number(main.marketCap || main.fdv) || null,
    liquidity: sum(pools, depth),
    volume24h: sum(pools, (p) => p.volume?.h24),
    buys: sum(pools, (p) => p.txns?.h24?.buys),
    sells: sum(pools, (p) => p.txns?.h24?.sells),
    // A window nobody traded in is left out of the listing: no move, not 0%.
    changes: WINDOWS.map(([label, key]) => [label, main.priceChange?.[key] ?? null]),
  }
}
