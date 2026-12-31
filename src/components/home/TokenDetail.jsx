import { useMemo, useState } from 'react'
import { Activity, ArrowDown, ArrowUp, BadgeCheck, ChartCandlestick, Check, Copy, Flame, LineChart, Share2, X } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import RollingFigure from '../RollingFigure'
import ChartFrame, { Readings, Segments } from './ChartFrame'
import { useHomeStyle } from '../../hooks/useHomeStyle'
import { usePairCandles } from '../../hooks/usePairCandles'
import { TOKEN_SPANS as SPANS, spanWords, withinSpan } from '../../config/homeSpans'
import { formatCompactCount, formatCryptoPrice, formatPercent, formatUsd } from '../../utils/formatters'
import { brandStops, largeLogo } from '../../utils/homeMarket'
import { PULSE, bucket } from '../../utils/pulseChart'
import { venueName } from '../../utils/poolCompare'

const STYLES = [{ id: 'line', label: 'Pulse line', icon: Activity }, { id: 'candles', label: 'Candles', icon: ChartCandlestick }]
const WINDOWS = [['change5m', '5 min'], ['change1h', '1 hour'], ['change6h', '6 hours'], ['change24h', '24 hours']]

const usd = (value) => (value > 0 ? formatUsd(value) : '—')
const count = (value) => (value === null ? '—' : formatCompactCount(value))
const toneOf = (value, digits) => {
  const text = formatPercent(value, digits)
  return text === null || parseFloat(text) === 0 ? 'is-flat' : value > 0 ? 'is-up' : 'is-down'
}

/** The day's trades as a dial: how much of it was buying. */
function FlowDial({ buys, sells }) {
  const share = buys / (buys + sells)
  return (
    <div className="hb-dial">
      <svg viewBox="0 0 200 112" aria-hidden="true">
        <defs><linearGradient id="hb-dial-buy"><stop offset="0" stopColor="#00d5ff" /><stop offset="0.45" stopColor="#00ff9d" /></linearGradient></defs>
        <path className="is-sell" d="M16 100a84 84 0 0 1 168 0" />
        {/* The gap between the two is the panel showing through. */}
        <path className="is-gap" d="M16 100a84 84 0 0 1 168 0" pathLength="100" style={{ '--part': share * 100 + 1.2 }} />
        <path className="is-buy" d="M16 100a84 84 0 0 1 168 0" pathLength="100" stroke="url(#hb-dial-buy)" style={{ '--part': share * 100 }} />
      </svg>
      <p><strong>{Math.round(share * 100)}%</strong><span>of trades were buys</span></p>
      <div><span><i className="is-buy" />{buys.toLocaleString('en-US')} buys</span><span>{sells.toLocaleString('en-US')} sells<i className="is-sell" /></span></div>
    </div>
  )
}

/** Everything about one core token. */
export default function TokenDetail({ asset, onShare, onOpenChart, onClose }) {
  const [spanId, setSpanId] = useState('7d')
  const [style, setStyle] = useState('line')
  const [copied, setCopied] = useState(false)
  // Its logo would not load, so the chart goes without one behind it.
  const [bare, setBare] = useState(false)
  const [glow] = useHomeStyle()
  const colors = useMemo(() => (glow ? brandStops(asset.id).map(([, color]) => color) : PULSE), [glow, asset.id])
  const { pairAddress, address, change24h } = asset
  const span = SPANS.find((s) => s.id === spanId)

  const { data: candles, isPending } = usePairCandles(pairAddress, address, span.interval)
  const waiting = isPending && Boolean(pairAddress)
  const inSpan = useMemo(() => withinSpan(candles, span), [candles, span])
  const drawn = useMemo(() => (style === 'candles' && inSpan ? bucket(inSpan, span.candle) : inSpan), [inSpan, style, span])

  const start = inSpan?.[0]?.open
  const moved = start > 0 ? (inSpan.at(-1).close / start - 1) * 100 : null
  const readings = moved === null ? [] : [
    [`Last ${spanWords(inSpan, span)}`, formatPercent(moved, 2), toneOf(moved, 2)],
    ['High', formatCryptoPrice(Math.max(...inSpan.map((c) => c.high)))],
    ['Low', formatCryptoPrice(Math.min(...inSpan.map((c) => c.low)))],
  ]
  const details = (c) => [
    ...(style === 'candles'
      ? [['Open', formatCryptoPrice(c.open)], ['High', formatCryptoPrice(c.high)], ['Low', formatCryptoPrice(c.low)], ['Close', formatCryptoPrice(c.close)]]
      : [['Price', formatCryptoPrice(c.close)], ['Since start', formatPercent((c.close / start - 1) * 100, 2)]]),
    ['Volume', formatUsd(c.volume)],
  ]

  const hasPrice = asset.priceUsd > 0
  const move = formatPercent(change24h, 2)
  const trades = asset.buys24h + asset.sells24h
  const burnShare = asset.burned > 0 && asset.supply > 0 ? (asset.burned / (asset.supply + asset.burned)) * 100 : null
  const widest = Math.max(1, ...WINDOWS.map(([key]) => Math.abs(asset[key] || 0)))

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable (insecure context or denied) - nothing to undo.
    }
  }

  const emblem = largeLogo(asset)
  const share = () => onShare(spanId)

  return (
    <>
      <header className="hb-head">
        <span className="hb-logo"><TokenLogo symbol={asset.symbol} address={address} customUrl={asset.logoUrl} size={64} /></span>
        <div className="hb-ident">
          <h2>{asset.symbol}{asset.verified && <BadgeCheck size={18} aria-label="Verified asset" />}</h2>
          <p>{asset.name}{asset.pair && <span className="hb-wide"> on {venueName(asset.pair)}</span>}</p>
        </div>
        <div className="hb-figure">
          {hasPrice ? <RollingFigure className="hb-value" text={formatCryptoPrice(asset.priceUsd)} value={asset.priceUsd} /> : <span className="hb-value">—</span>}
          {move && (
            <span className={`hb-pill ${toneOf(change24h, 2)}`}>
              {parseFloat(move) !== 0 && (change24h > 0 ? <ArrowUp size={15} aria-hidden="true" /> : <ArrowDown size={15} aria-hidden="true" />)}
              {move}<small>24h</small>
            </span>
          )}
        </div>
        <button type="button" className="hb-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
      </header>

      <div className="hb-stage">
        <div className="hb-main">
          <section className="hb-block is-hero">
            {emblem && !bare && <img className="hb-emblem" src={emblem} alt="" onError={() => setBare(true)} />}
            <div className="hb-block-head">
              <Segments label="Chart style" options={STYLES} value={style} onChange={setStyle} />
              <Segments label="How far back" options={SPANS} value={spanId} onChange={setSpanId} />
            </div>
            <Readings items={readings} />
            <ChartFrame
              id={`${spanId}-${style}`}
              kind={style}
              data={drawn}
              pending={waiting}
              colors={colors}
              format={formatCryptoPrice}
              volume
              details={details}
              label={`${asset.symbol} price, last ${spanWords(inSpan, span)}`}
            />
          </section>

          <div className="hb-moves">
            {WINDOWS.map(([key, label], i) => (
              <div key={key} className={`hb-move ${toneOf(asset[key], 1)}`} style={{ '--i': i, '--size': Math.abs(asset[key] || 0) / widest }}>
                <span>{label}</span>
                <strong>{formatPercent(asset[key], 1) || '—'}</strong>
                <i aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>

        <aside className="hb-rail" aria-label="Market figures">
          <div className="hb-tile is-lead">
            <span>Market cap</span>
            <RollingFigure text={usd(asset.marketCap)} />
          </div>
          <div className="hb-pair">
            <div className="hb-tile"><span>24h volume</span><RollingFigure text={usd(asset.volume24h)} /></div>
            <div className="hb-tile"><span>Liquidity</span><RollingFigure text={usd(asset.liquidityUsd)} /></div>
          </div>
          <div className="hb-tile">
            <span>Buying and selling, 24h</span>
            {trades > 0 ? <FlowDial buys={asset.buys24h} sells={asset.sells24h} /> : <p className="hb-note">No trades recorded.</p>}
          </div>
          <div className="hb-tile is-burn">
            <span><Flame size={15} aria-hidden="true" />Burned{burnShare !== null && <b>{burnShare < 0.01 ? '<0.01' : burnShare.toFixed(2)}%</b>}</span>
            <RollingFigure text={count(asset.burned)} />
            {burnShare !== null && <span className="hb-track"><i style={{ '--fill': burnShare / 100 }} /></span>}
            <small>{count(asset.supply)} still in supply</small>
          </div>
        </aside>
      </div>

      <footer className="hb-foot">
        <button type="button" className="is-lead" onClick={share} disabled={!asset.pair || waiting}><Share2 size={18} aria-hidden="true" />Share card</button>
        <button type="button" onClick={onOpenChart} disabled={!asset.pair}><LineChart size={18} aria-hidden="true" />Full chart</button>
        <button type="button" onClick={copy}>{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}<span>{copied ? 'Copied' : <>Copy<span className="hb-wide"> address</span></>}</span></button>
      </footer>
    </>
  )
}
