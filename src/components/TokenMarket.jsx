import RollingFigure from './RollingFigure'
import { formatPercent, formatUsd } from '../utils/formatters'

const toneOf = (value) => (value > 0 ? 'is-up' : value < 0 ? 'is-down' : '')

/** How a graduated token is trading across its pools, over the last day. */
export default function TokenMarket({ market }) {
  const trades = market.buys + market.sells
  return (
    <section className="tm-market" aria-label="Live market">
      <header>
        <h3><i aria-hidden="true" />Live market</h3>
        <span>from DexScreener</span>
      </header>
      <ul className="tm-moves">
        {market.changes.map(([label, value]) => (
          <li key={label} className={toneOf(value)}>
            <span>{label}</span>
            <RollingFigure text={formatPercent(value) || '—'} />
          </li>
        ))}
      </ul>
      <dl className="tm-day">
        <div><dt>24h volume</dt><dd><RollingFigure text={formatUsd(market.volume24h)} /></dd></div>
        <div><dt>Liquidity</dt><dd><RollingFigure text={formatUsd(market.liquidity)} /></dd></div>
        <div className="tm-sides">
          <dt>24h trades</dt>
          <dd>
            {trades > 0 ? (
              <>
                <b className="is-up">{market.buys.toLocaleString()} {market.buys === 1 ? 'buy' : 'buys'}</b>
                <span className="tm-sides-bar" aria-hidden="true">
                  <i style={{ width: `${(market.buys / trades) * 100}%` }} />
                </span>
                <b className="is-down">{market.sells.toLocaleString()} {market.sells === 1 ? 'sell' : 'sells'}</b>
              </>
            ) : 'None yet'}
          </dd>
        </div>
      </dl>
    </section>
  )
}
