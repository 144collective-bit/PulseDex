import TokenLogo from '../TokenLogo'

/** The two coins of a pool, the one it is paired with in front. */
export function PoolMark({ pool, size = 28 }) {
  return (
    <span className="pp-mark" aria-hidden="true">
      <TokenLogo symbol={pool.token.symbol} address={pool.token.address} size={size} />
      <TokenLogo symbol={pool.other.symbol} address={pool.other.address} size={size} />
    </span>
  )
}

export function Exchange({ pool }) {
  return (
    <span className="pp-exchange">
      {pool.venue?.logo && <img src={pool.venue.logo} alt="" width="14" height="14" />}
      {pool.exchange}
      {pool.version && <em>{pool.version}</em>}
    </span>
  )
}
