import { ArrowLeft, X } from 'lucide-react'
import { formatCryptoPrice } from '../../utils/formatters'
import { warningsFor } from '../../utils/poolCompare'
import { ageText, amount, dollars, feeText, percent, plainSymbol, ratioText, sizeText } from './format'
import { Exchange, PoolMark } from './PoolMark'

/** Pools side by side, the best of each row marked where one is better. */
export default function PoolCompare({ pools, trades, asked, isCurrent, ratio, onRemove, onSelect, onBack }) {
  const { side, usd } = asked
  const symbol = pools[0]?.token.symbol
  const trade = (p) => trades.get(p.id)
  const missing = (p) => (trade(p) ? 'Not enough in it' : 'Not measured')

  // `best` returns what to rank by, highest first. Null leaves a pool out.
  const rows = [
    {
      name: `${side === 'buy' ? 'Buy' : 'Sell'} ${sizeText(usd)}, you’d get about`,
      show: (p) => (trade(p)?.filled ? (side === 'buy' ? `${amount(trade(p).tokens)} ${symbol}` : dollars(trade(p).worth)) : missing(p)),
      best: (p) => (trade(p)?.filled && trade(p).fee !== null ? trade(p).worth : null),
    },
    { name: 'That moves the price', show: (p) => (trade(p)?.filled ? percent(trade(p).move) : missing(p)), best: (p) => (trade(p)?.filled ? -Math.abs(trade(p).move) : null) },
    { name: 'Pool fee', show: (p) => feeText(trade(p)?.fee ?? p.fee), best: (p) => { const f = trade(p)?.fee ?? p.fee; return f === null ? null : -f } },
    ...(ratio ? [{ name: `1 ${plainSymbol(pools[0]?.token)} is worth`, show: (p) => `${ratioText(p.rate)} ${plainSymbol(p.other)}` }] : []),
    { name: 'Price now', show: (p) => formatCryptoPrice(p.price) },
    { name: 'Liquidity', show: (p) => dollars(p.liquidity), best: (p) => p.liquidity },
    { name: '24h volume', show: (p) => dollars(p.volume), best: (p) => p.volume },
    { name: '24h trades', show: (p) => p.trades.toLocaleString(), best: (p) => p.trades },
    { name: 'Open for', show: (p) => ageText(p.created) },
    { name: 'Watch out for', show: (p) => warningsFor(p).map((w) => w.label).join(', ') || 'Nothing' },
  ]

  return (
    <section className="pp-compare" aria-label="Compare pools">
      <button type="button" className="pp-back is-shown" onClick={onBack}><ArrowLeft size={16} /> All pools</button>
      <div className="pp-compare-scroll">
        <table style={{ '--pools': pools.length }}>
          <thead>
            <tr>
              <td />
              {pools.map((p) => (
                <th key={p.id} scope="col">
                  <button type="button" className="pp-compare-drop" onClick={() => onRemove(p.id)} aria-label={`Stop comparing ${p.token.symbol}/${p.other.symbol} on ${p.exchange}`}>
                    <X size={14} />
                  </button>
                  <PoolMark pool={p} size={26} />
                  <b>{p.token.symbol}/{p.other.symbol}</b>
                  <Exchange pool={p} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, show, best }) => {
              const scores = pools.map((p) => (best ? best(p) : null))
              const top = Math.max(...scores.map((s) => s ?? -Infinity))
              // Three alike have no best.
              const only = pools.length > 1 && scores.filter((s) => s === top).length === 1
              return (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {pools.map((p, i) => (
                    <td key={p.id} className={only && scores[i] === top ? 'is-best' : ''}>
                      {show(p)}
                      {only && scores[i] === top && <span className="pp-best">Best</span>}
                    </td>
                  ))}
                </tr>
              )
            })}
            <tr className="pp-compare-go">
              <td />
              {pools.map((p) => (
                <td key={p.id}>
                  <button type="button" className="pp-go" disabled={isCurrent(p)} onClick={() => onSelect(p)}>
                    {isCurrent(p) ? 'In use' : 'Switch'}
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  )
}
