import { Wallet } from 'lucide-react'
import { Blank } from '../States'
import TrenchTokenLogo from '../TrenchTokenLogo'
import { priceInQuote } from '../../hooks/useDesk'
import { profitPct } from '../../services/deskLedger'
import { shareOf } from '../../services/curveTrade'
import { formatCompactCount, formatUsd } from '../../utils/formatters'

export default function DeskBags({ bags, connected, usdOf, onSell }) {
  const rows = bags
    .map((b) => {
      const price = priceInQuote(b.coin, usdOf)
      const usd = usdOf(b.coin.quote.symbol)
      return {
        ...b,
        worth: usd && price ? b.balance * price * usd : null,
        pnl: profitPct({ entry: b.entry, balance: b.balance, price, unit: b.coin.quote.symbol }),
      }
    })
    .sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0))

  return (
    <section className="desk-panel desk-bags" aria-label="My bags">
      <h3>My bags</h3>
      {!connected && <div className="desk-wait"><Blank small icon={Wallet} title="Connect a wallet to see the coins you hold" /></div>}
      {connected && !rows.length && <div className="desk-wait"><Blank small icon={Wallet} title="You hold none of the coins listed here" /></div>}
      {rows.length > 0 && (
        <ul>
          {rows.map(({ coin, raw, balance, worth, pnl }) => (
            <li key={coin.address}>
              <TrenchTokenLogo cid={coin.imageCid} address={coin.address} symbol={coin.symbol} size={28} />
              <span className="desk-row-id"><b>{coin.symbol}</b><small>{formatCompactCount(balance)}</small></span>
              <span className="desk-row-num">
                <b>{worth !== null ? formatUsd(worth) : '-'}</b>
                {pnl !== null && <small className={pnl >= 0 ? 'is-good' : 'is-bad'}>{pnl >= 0 ? '+' : ''}{pnl.toFixed(1)}%</small>}
              </span>
              <span className="desk-chips">
                {[25, 50, 100].map((pct) => (
                  <button key={pct} type="button" className="desk-chip" aria-label={`Set up a sale of ${pct}% of ${coin.symbol}`} onClick={() => onSell(coin, shareOf(raw, pct, 18))}>{pct}%</button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
