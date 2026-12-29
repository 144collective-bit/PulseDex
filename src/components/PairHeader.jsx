import { useId, useState } from 'react'
import {
  Star,
  ExternalLink,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  ChevronDown,
} from 'lucide-react'
import TokenLogo from './TokenLogo'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { formatCryptoPrice, formatUsd } from '../utils/formatters'

/** One window's move. A window with no trades has no move, which is not +0%. */
function IntervalChange({ value }) {
  if (value === null || value === undefined) return <span className="interval-val text-muted">—</span>
  const tone = value > 0 ? 'text-pulse-green' : value < 0 ? 'text-pulse-red' : 'text-muted'
  return (
    <span className={`interval-val ${tone}`}>
      {value > 0 ? '+' : ''}{value}%
    </span>
  )
}

export default function PairHeader({ pair, isStarred, onToggleStar }) {
  const [copiedToken, setCopiedToken] = useState(false)
  const [copiedPair, setCopiedPair] = useState(false)
  const isPhone = useMediaQuery('(max-width: 768px)')
  const [open, setOpen] = useState(false)
  const moreId = useId()

  if (!pair) return null

  const base = pair.baseToken || {}
  const quote = pair.quoteToken || {}
  const priceChange = pair.priceChange?.h24 || 0
  const isPositive = priceChange >= 0

  const buys = pair.txns?.h24?.buys || 0
  const sells = pair.txns?.h24?.sells || 0
  const totalTxns = buys + sells
  const buyRatio = totalTxns > 0 ? (buys / totalTxns) * 100 : 50

  const liquidity = parseFloat(pair.liquidity?.usd || '0')
  const volume24 = parseFloat(pair.volume?.h24 || '0')
  const volLiqRatio = liquidity > 0 ? (volume24 / liquidity).toFixed(2) : '0.00'

  const copyAddress = (addr, type) => {
    navigator.clipboard.writeText(addr)
    if (type === 'token') {
      setCopiedToken(true)
      setTimeout(() => setCopiedToken(false), 2000)
    } else if (type === 'pair') {
      setCopiedPair(true)
      setTimeout(() => setCopiedPair(false), 2000)
    }
  }

  const formatPrice = (val) => {
    return formatCryptoPrice(val)
  }

  const star = (
    <button
      type="button"
      className={`star-btn ${isStarred ? 'starred' : ''}`}
      onClick={onToggleStar}
      title={isStarred ? 'Remove from Watchlist' : 'Add to Watchlist'}
      aria-label={isStarred ? 'Remove from Watchlist' : 'Add to Watchlist'}
    >
      <Star size={17} fill={isStarred ? '#fbbf24' : 'none'} color={isStarred ? '#fbbf24' : '#94a3b8'} />
    </button>
  )

  const subtitle = (
    <div className="pair-subtitle font-mono">
      <span className="token-full-name">{base.name || base.symbol}</span>
      <span className="dot-sep">•</span>
      <span
        className="copy-chip"
        onClick={() => copyAddress(base.address, 'token')}
        title="Copy Token Address"
      >
        <span className="text-muted">Token:</span> {base.address?.slice(0, 5)}...{base.address?.slice(-4)}
        {copiedToken ? <Check size={11} className="text-pulse-green" /> : <Copy size={11} />}
      </span>
      <span className="dot-sep">•</span>
      <span
        className="copy-chip"
        onClick={() => copyAddress(pair.pairAddress, 'pair')}
        title="Copy Pair Pool Address"
      >
        <span className="text-muted">Pair:</span> {pair.pairAddress?.slice(0, 5)}...{pair.pairAddress?.slice(-4)}
        {copiedPair ? <Check size={11} className="text-pulse-green" /> : <Copy size={11} />}
      </span>
      <span className="dot-sep">•</span>
      <a
        href={`https://scan.pulsechain.com/address/${pair.pairAddress}`}
        target="_blank"
        rel="noopener noreferrer"
        className="external-link"
      >
        PulseScan <ExternalLink size={11} />
      </a>
    </div>
  )

  const metrics = (
    <div className="pair-metrics-grid font-mono">
      <div className="metric-box">
        <span className="metric-label">Liquidity</span>
        <span className="metric-value">{formatUsd(pair.liquidity?.usd)}</span>
      </div>

      <div className="metric-box">
        <span className="metric-label">24h Volume</span>
        <span className="metric-value">{formatUsd(pair.volume?.h24)}</span>
      </div>

      <div className="metric-box">
        <span className="metric-label">FDV</span>
        <span className="metric-value">{formatUsd(pair.fdv)}</span>
      </div>

      <div className="metric-box">
        <span className="metric-label">Market Cap</span>
        <span className="metric-value">{formatUsd(pair.marketCap || pair.fdv)}</span>
      </div>

      <div className="metric-box">
        <span className="metric-label">Vol / Liq</span>
        <span className="metric-value text-pulse-cyan">{volLiqRatio}x</span>
      </div>

      {/* Interval Changes */}
      <div className="metric-box-intervals">
        <div className="interval-item">
          <span className="interval-tag">5M</span>
          <IntervalChange value={pair.priceChange?.m5} />
        </div>
        <div className="interval-item">
          <span className="interval-tag">1H</span>
          <IntervalChange value={pair.priceChange?.h1} />
        </div>
        <div className="interval-item">
          <span className="interval-tag">6H</span>
          <IntervalChange value={pair.priceChange?.h6} />
        </div>
        <div className="interval-item">
          <span className="interval-tag">24H</span>
          <IntervalChange value={pair.priceChange?.h24} />
        </div>
      </div>

      {/* Buy/Sell Volume Pressure Bar */}
      <div className="metric-box-pressure">
        <div className="pressure-labels">
          <span className="text-pulse-green">Buys: {buys.toLocaleString()}</span>
          <span className="text-pulse-red">Sells: {sells.toLocaleString()}</span>
        </div>
        <div className="pressure-bar">
          <div className="pressure-fill-buy" style={{ width: `${buyRatio}%` }}></div>
          <div className="pressure-fill-sell" style={{ width: `${100 - buyRatio}%` }}></div>
        </div>
      </div>
    </div>
  )

  /* One line on a phone, so the chart is what the screen is given to. The rest
     is a tap away. */
  if (isPhone) {
    return (
      <div className={`pair-header-container pair-strip glass-panel ${open ? 'is-open' : ''}`}>
        <div className="pair-strip-row">
          <button
            type="button"
            className="pair-strip-main"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={moreId}
          >
            <TokenLogo symbol={base.symbol} address={base.address} customUrl={pair.info?.imageUrl} size={30} />
            <span className="pair-strip-name">
              <strong>{base.symbol}</strong>
              <span>/ {quote.symbol}</span>
            </span>
            <span className="pair-strip-price font-mono">
              <strong>{formatPrice(pair.priceUsd)}</strong>
              <span className={isPositive ? 'text-pulse-green' : 'text-pulse-red'}>
                {isPositive ? '+' : ''}{priceChange}%
              </span>
            </span>
            <ChevronDown size={16} className="pair-strip-caret" aria-hidden="true" />
            <span className="sr-only">{open ? 'Hide details' : 'Show details'}</span>
          </button>
          {star}
        </div>
        <div id={moreId} className="pair-strip-more" hidden={!open}>
          {subtitle}
          {metrics}
        </div>
      </div>
    )
  }

  return (
    <div className="pair-header-container glass-panel">
      {/* Top Main Identity Row */}
      <div className="pair-main-row">
        {/* Token Identity */}
        <div className="pair-identity">
          <div className="pair-avatar-stack">
            <div className="base-avatar-wrap" title={`${base.symbol || 'Base'} Token`}>
              <TokenLogo
                symbol={base.symbol}
                address={base.address}
                customUrl={pair.info?.imageUrl}
                size={34}
              />
            </div>
            <div className="quote-avatar-wrap" title={`${quote.symbol || 'Quote'} Token`}>
              <TokenLogo
                symbol={quote.symbol}
                address={quote.address}
                size={20}
              />
            </div>
          </div>

          <div className="pair-titles">
            <div className="pair-title-line">
              <h1 className="pair-symbol-text font-mono">
                {base.symbol} <span className="quote-dim">/ {quote.symbol}</span>
              </h1>
              <span className="dex-tag font-mono">{pair.dexId?.toUpperCase() || 'PULSEX'}</span>
              <span className="chain-tag font-mono">PLS 369</span>

              {star}
            </div>

            {subtitle}
          </div>
        </div>

        {/* Live Price Block */}
        <div className="pair-price-block">
          <div className="price-primary font-mono">
            {formatPrice(pair.priceUsd)}
          </div>
          <div className="price-secondary">
            <span
              className={`change-pill font-mono ${
                isPositive ? 'badge-green' : 'badge-red'
              }`}
            >
              {isPositive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {isPositive ? '+' : ''}
              {priceChange}% (24h)
            </span>
            {pair.priceNative && (
              <span className="native-price-tag font-mono">
                {parseFloat(pair.priceNative).toFixed(6)} {quote.symbol}
              </span>
            )}
          </div>
        </div>
      </div>

      {metrics}
    </div>
  )
}
