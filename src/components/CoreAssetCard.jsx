import { useState } from 'react'
import { BadgeCheck, Copy, Check, LineChart, ArrowUp, ArrowDown } from 'lucide-react'
import RollingFigure from './RollingFigure'
import TokenLogo from './TokenLogo'
import TokenSparkline from './TokenSparkline'
import {
  formatCryptoPrice,
  formatUsd,
  formatPercent,
} from '../utils/formatters'
import { brandGlow, brandPaint } from '../utils/homeMarket'
import { venueName } from '../utils/poolCompare'

/** Timeframe windows shown in the momentum strip, shortest first. */
const WINDOWS = [
  { key: 'change5m', label: '5m' },
  { key: 'change1h', label: '1h' },
  { key: 'change6h', label: '6h' },
  { key: 'change24h', label: '24h' },
]

/** One figure in the card's stat row. */
function Stat({ label, value }) {
  return (
    <div className="cc-stat">
      <span className="cc-stat-label">{label}</span>
      <span className="cc-stat-val">{value}</span>
    </div>
  )
}

/**
 * One core-asset card on the Home board, lit in its token's own colours.
 *
 * Reads top to bottom in order of what a holder checks first: identity, then
 * price and its move, the shape of the day, how the move built up, the market
 * figures, then order flow. Supply and burned are in the box it opens.
 */
export default function CoreAssetCard({ asset, onOpenChart, onOpen }) {
  const [copied, setCopied] = useState(false)

  const change = asset.change24h
  const changeLabel = formatPercent(change, 2)
  const isUp = change !== null && change >= 0
  // An asset on this board always has a price, so zero means the feed is out.
  const hasPrice = asset.priceUsd > 0

  // Order flow across the day. Split drives the pressure bar.
  const flowTotal = (asset.buys24h || 0) + (asset.sells24h || 0)
  const buyShare = flowTotal > 0 ? (asset.buys24h / flowTotal) * 100 : null

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(asset.address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable (insecure context or denied) - nothing to undo.
    }
  }

  return (
    <article className="core-card" data-box={`token:${asset.id}`} style={{ '--glow': brandGlow(asset.id), '--paint': brandPaint(asset.id) }}>
      {/* The whole card opens its box; the two small buttons sit above this. */}
      <button type="button" className="card-hit" aria-haspopup="dialog" aria-label={`Open ${asset.symbol} details`} onClick={() => onOpen?.(`token:${asset.id}`)} />

      <header className="cc-head">
        <span className="cc-logo-wrap">
          <TokenLogo
            symbol={asset.symbol}
            address={asset.address}
            customUrl={asset.logoUrl}
            size={52}
          />
        </span>

        <div className="cc-ident">
          <div className="cc-symbol-row">
            <h3 className="cc-symbol">{asset.symbol}</h3>
            {asset.verified && (
              <BadgeCheck size={14} className="cc-verified" aria-label="Verified asset" />
            )}
          </div>
          <span className="cc-name truncate">
            {asset.name}
            {asset.pair && ` on ${venueName(asset.pair)}`}
          </span>
        </div>

        <div className="cc-actions">
          <button
            type="button"
            className="cc-action"
            onClick={copyAddress}
            title={`Copy ${asset.symbol} contract address`}
            aria-label={`Copy ${asset.symbol} contract address`}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <button
            type="button"
            className="cc-action"
            onClick={() => onOpenChart?.(asset)}
            title={`Open ${asset.symbol} chart`}
            aria-label={`Open ${asset.symbol} chart`}
          >
            <LineChart size={15} />
          </button>
        </div>
      </header>

      {/* Headline price and the day's move */}
      <div className="cc-price-row">
        {hasPrice
          ? <RollingFigure className="cc-price" text={formatCryptoPrice(asset.priceUsd)} value={asset.priceUsd} />
          : <span className="cc-price is-missing">—</span>}
        {changeLabel && (
          <span className={`cc-change-pill ${isUp ? 'is-up' : 'is-down'}`}>
            {isUp ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />}
            {changeLabel}<small>24h</small>
          </span>
        )}
      </div>

      <div className="cc-chart"><TokenSparkline asset={asset} /></div>

      {/* How the move built up, window by window */}
      <div className="cc-momentum">
        {WINDOWS.map(({ key, label }) => {
          const v = asset[key]
          const text = formatPercent(v, 1)
          // Rounded to nothing is no move, whichever side of zero it fell.
          const tone = text === null || parseFloat(text) === 0 ? 'is-flat' : v > 0 ? 'is-up' : 'is-down'
          return (
            <div key={key} className={`cc-mo ${tone}`}>
              <span className="cc-mo-label">{label}</span>
              <span className="cc-mo-val">{text || '—'}</span>
            </div>
          )
        })}
      </div>

      <div className="cc-stats">
        <Stat label="Market cap" value={asset.marketCap > 0 ? formatUsd(asset.marketCap, 1) : '—'} />
        <Stat label="24h volume" value={hasPrice ? formatUsd(asset.volume24h, 1) : '—'} />
        <Stat label="Liquidity" value={hasPrice ? formatUsd(asset.liquidityUsd, 1) : '—'} />
      </div>

      <footer className="cc-foot">
        {buyShare !== null ? (
          <>
            <span>{asset.buys24h.toLocaleString('en-US')} buys</span>
            <span className="cc-flow-track" aria-hidden="true"><i style={{ '--share': `${buyShare}%` }} /></span>
            <span>{asset.sells24h.toLocaleString('en-US')} sells</span>
          </>
        ) : (
          <span>{hasPrice ? 'No trades recorded in 24h' : 'Waiting for market data'}</span>
        )}
      </footer>
    </article>
  )
}
