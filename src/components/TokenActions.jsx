import { useEffect, useRef } from 'react'
import { ArrowUpRight, Share2, Star } from 'lucide-react'
import TrenchTokenLogo from './TrenchTokenLogo'
import RollingFigure from './RollingFigure'
import { buildPulseXSwapUrl } from '../utils/formatters'

/** Where a token can be bought right now: its curve, or the market after it. */
function tradeVenue(token) {
  return token.isLaunched
    ? { label: 'Trade on PulseX', short: 'Trade', url: buildPulseXSwapUrl('PLS', token.address) }
    : { label: 'Buy on pump.tires', short: 'Buy', url: `https://pump.tires/token/${encodeURIComponent(token.address)}` }
}

function TradeButton({ token, brief = false }) {
  const { label, short, url } = tradeVenue(token)
  return (
    <a className="tm-trade-btn" href={url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>
      <span>{brief ? short : label}</span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </a>
  )
}

/** Trade, save and share. `onOutOfView` says when these have scrolled away. */
export default function TokenActions({ token, isWatched, onToggleWatch, onShare, onOutOfView }) {
  const row = useRef(null)
  useEffect(() => {
    // Away means scrolled past, not still to come. The margin counts everything
    // further down as in view, so a jump straight past is noticed as well.
    const seen = new IntersectionObserver(
      ([entry]) => onOutOfView(!entry.isIntersecting && entry.boundingClientRect.top < window.innerHeight / 2),
      { rootMargin: '0px 0px 100000px 0px' }
    )
    seen.observe(row.current)
    return () => seen.disconnect()
  }, [onOutOfView])

  return (
    <div className="tm-actions" ref={row}>
      <TradeButton token={token} />
      <button
        type="button"
        className={`tm-act is-star ${isWatched ? 'is-on' : ''}`}
        aria-pressed={isWatched}
        onClick={() => onToggleWatch(token.address)}
      >
        <Star size={17} fill={isWatched ? 'currentColor' : 'none'} />
        <span>{isWatched ? 'Saved' : 'Save'}</span>
      </button>
      <button type="button" className="tm-act" aria-haspopup="dialog" onClick={onShare}>
        <Share2 size={17} />
        <span>Share</span>
      </button>
    </div>
  )
}

/** The token, its price and the trade button, kept in reach further down. */
export function TokenDock({ token, price, value, shown }) {
  return (
    <div className={`tm-dock ${shown ? 'is-shown' : ''}`} inert={!shown}>
      <TrenchTokenLogo cid={token.imageCid} address={token.address} symbol={token.symbol} size={38} eager />
      <span className="tm-dock-text">
        <b>{token.symbol}</b>
        <RollingFigure text={price} value={value} />
      </span>
      <TradeButton token={token} brief />
    </div>
  )
}
