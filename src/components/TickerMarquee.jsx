import { Flame } from 'lucide-react'
import TokenLogo from './TokenLogo'
import { formatCryptoPrice } from '../utils/formatters'
import { moveOf } from '../utils/pairList'
import { selectTickerItems } from '../utils/tickerItems'

export default function TickerMarquee({ pairs = [], onSelectPair }) {
  // One entry per token rather than per pool, and what each is called. See
  // `selectTickerItems` - the choice is tested there, not here.
  const tickerItems = selectTickerItems(pairs)
  if (tickerItems.length === 0) return null

  return (
    <div className="ticker-marquee-container">
      <div className="ticker-marquee-badge">
        <Flame size={13} className="text-pulse-yellow animate-pulse" />
        <span className="font-mono">TRENDING PULSE</span>
      </div>
      <div className="ticker-marquee-track">
        <div className="ticker-marquee-items">
          {tickerItems.map(({ pair, key, symbol, quote, address, label }) => {
            const change = moveOf(pair)

            return (
              <div
                key={key}
                className="ticker-item font-mono"
                onClick={() => onSelectPair(pair)}
                title={`Click to view ${symbol}/${quote} chart`}
              >
                <TokenLogo
                  symbol={symbol}
                  address={address}
                  customUrl={pair.info?.imageUrl}
                  size={16}
                />
                <span className="ticker-pair-name">{label}</span>
                <span className="ticker-price">{formatCryptoPrice(pair.priceUsd)}</span>
                {/* A listing can carry no figure, which is not the same as 0%. */}
                {change !== null && (
                  <span className={`ticker-change ${change >= 0 ? 'text-pulse-green' : 'text-pulse-red'}`}>
                    {change > 0 ? '+' : ''}{change.toFixed(2)}%
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
