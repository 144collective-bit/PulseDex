/**
 * The supply a market cap is counted with.
 *
 * DexScreener's is preferred because it is the one behind the market cap shown
 * beside the chart, and the two must agree. It is held against the contract's
 * own total first: tokens in circulation cannot outnumber tokens in existence,
 * so a listed figure above that is wrong and the chain's is used instead.
 */
export function resolveSupply({ marketCap, priceUsd, total }) {
  const listed = Number(marketCap) / Number(priceUsd)
  const hasListed = Number.isFinite(listed) && listed > 0
  const hasTotal = Number.isFinite(total) && total > 0

  if (hasListed && hasTotal) {
    if (listed > total * 1.01) return { supply: total, checked: true, source: 'chain' }
    return { supply: listed, checked: true, source: 'listed' }
  }
  if (hasListed) return { supply: listed, checked: false, source: 'listed' }
  if (hasTotal) return { supply: total, checked: true, source: 'chain' }
  return null
}
