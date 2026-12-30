import { useEffect, useId, useState } from 'react'
import { Check, ChevronDown, Copy, ExternalLink, Star } from 'lucide-react'
import RollingFigure from './RollingFigure'
import TokenLogo from './TokenLogo'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { formatCryptoPrice, formatUsd } from '../utils/formatters'
import { moveOf, roughUsd } from '../utils/pairList'
import { venueName } from '../utils/poolCompare'
import '../styles/pair-header.css'

const toneOf = (move) => (move > 0 ? 'is-up' : move < 0 ? 'is-down' : 'is-flat')

/** A window with no trades has no move, which is not +0%. */
const percent = (move) => (move === null ? '–' : `${move > 0 ? '+' : ''}${move.toFixed(2)}%`)

const WINDOWS = [['m5', '5m'], ['h1', '1h'], ['h6', '6h'], ['h24', '24h']]

function CopyAddress({ label, address }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  if (!address) return null

  const copy = () => navigator.clipboard.writeText(address).then(() => setCopied(true), () => {})
  return (
    <button type="button" className="ph-copy" onClick={copy} title={`Copy the ${label.toLowerCase()} address`}>
      <span>{label}</span> {address.slice(0, 5)}…{address.slice(-4)}
      {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
      <span className="sr-only" role="status">{copied ? 'Copied' : ''}</span>
    </button>
  )
}

function Figure({ label, children }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

function KeyFigures({ pair, money = formatUsd }) {
  return (
    <dl className="ph-figures">
      <Figure label="Liquidity">{money(pair.liquidity?.usd)}</Figure>
      <Figure label="24h volume">{money(pair.volume?.h24)}</Figure>
      <Figure label="Market cap">{money(pair.marketCap || pair.fdv)}</Figure>
    </dl>
  )
}

/** What the token panel shows, for when that panel is not beside this. */
function MoreFigures({ pair }) {
  const { buys = 0, sells = 0 } = pair.txns?.h24 || {}
  const liquidity = Number(pair.liquidity?.usd) || 0
  const turnover = liquidity > 0 ? (Number(pair.volume?.h24) || 0) / liquidity : null

  return (
    <div className="ph-more">
      <dl className="ph-moves">
        {WINDOWS.map(([key, label]) => {
          const move = moveOf(pair, key)
          return <Figure key={key} label={label}><span className={toneOf(move)}>{percent(move)}</span></Figure>
        })}
      </dl>
      <dl className="ph-extra">
        <Figure label="FDV">{formatUsd(pair.fdv)}</Figure>
        <Figure label="Volume / liquidity">{turnover === null ? '–' : `${turnover.toFixed(2)}×`}</Figure>
      </dl>
      {buys + sells > 0 && (
        <div className="ph-trades">
          <span className="is-up">{buys.toLocaleString('en-US')} buys</span>
          <span className="is-down">{sells.toLocaleString('en-US')} sells</span>
          <i style={{ '--buys': `${(buys / (buys + sells)) * 100}%` }} aria-hidden="true" />
        </div>
      )}
    </div>
  )
}

/** @param {boolean} full  Show every figure, because the token panel is not there to. */
export default function PairHeader({ pair, full = false, isStarred, onToggleStar }) {
  const isPhone = useMediaQuery('(max-width: 768px)')
  const [open, setOpen] = useState(false)
  const moreId = useId()

  if (!pair) return null

  const base = pair.baseToken || {}
  const quote = pair.quoteToken || {}
  const move = moveOf(pair)
  const logo = (size) => <TokenLogo symbol={base.symbol} address={base.address} customUrl={pair.info?.imageUrl} size={size} />
  const price = <RollingFigure text={formatCryptoPrice(pair.priceUsd)} value={Number(pair.priceUsd)} />

  const star = (
    <button
      type="button"
      className={`ph-star ${isStarred ? 'is-on' : ''}`}
      onClick={onToggleStar}
      aria-pressed={isStarred}
      aria-label="Save this pair"
      title={isStarred ? 'Remove from saved' : 'Save this pair'}
    >
      <Star size={17} fill={isStarred ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  )

  const about = (
    <div className="ph-about">
      <span>{venueName(pair)}</span>
      {(full || isPhone) && <CopyAddress label="Token" address={base.address} />}
      <CopyAddress label="Pair" address={pair.pairAddress} />
      {(full || isPhone) && (
        <a href={`https://scan.pulsechain.com/address/${pair.pairAddress}`} target="_blank" rel="noopener noreferrer">
          PulseScan <ExternalLink size={12} aria-hidden="true" />
        </a>
      )}
    </div>
  )

  /* One line on a phone, so the chart is what the screen is given to. The rest
     is a tap away. */
  if (isPhone) {
    return (
      <div className={`ph pair-strip glass-panel ${open ? 'is-open' : ''}`}>
        <div className="pair-strip-row">
          <button
            type="button"
            className="pair-strip-main"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={moreId}
          >
            {logo(32)}
            <span className="pair-strip-name">
              <strong>{base.symbol}</strong>
              <span>/ {quote.symbol}</span>
            </span>
            <span className="pair-strip-price">
              <strong>{price}</strong>
              <span className={toneOf(move)}>{percent(move)}</span>
            </span>
            <ChevronDown size={16} className="pair-strip-caret" aria-hidden="true" />
            <span className="sr-only">{open ? 'Hide details' : 'Show details'}</span>
          </button>
          {star}
        </div>
        <div id={moreId} className="pair-strip-more" hidden={!open}>
          <KeyFigures pair={pair} />
          <MoreFigures pair={pair} />
          {about}
        </div>
      </div>
    )
  }

  return (
    <div className="ph glass-panel">
      <div className="ph-row">
        <div className="ph-logos">
          {logo(40)}
          <TokenLogo symbol={quote.symbol} address={quote.address} size={20} />
        </div>
        <div className="ph-title">
          <div>
            <h1>{base.symbol} <span>/ {quote.symbol}</span></h1>
            {star}
          </div>
          {about}
        </div>
        <div className="ph-price">
          <strong>{price}</strong>
          <div>
            <span className={`ph-pill ${toneOf(move)}`}>{percent(move)}</span>
            {pair.priceNative && <span>{formatCryptoPrice(pair.priceNative).replace('$', '')} {quote.symbol}</span>}
          </div>
        </div>
        {/* Rounded to fit one row; the token panel beside it has them in full. */}
        <KeyFigures pair={pair} money={full ? formatUsd : roughUsd} />
      </div>
      {full && <MoreFigures pair={pair} />}
    </div>
  )
}
