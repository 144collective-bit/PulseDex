import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, BadgeCheck, Check, Copy, LineChart, Share2, X } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import RollingFigure from '../RollingFigure'
import ChartFrame, { Segments } from './ChartFrame'
import { getPoolCandles, INTERVAL_SECONDS } from '../../services/geckoterminal'
import { formatCompactCount, formatCryptoPrice, formatPercent, formatUsd } from '../../utils/formatters'
import { pairPath } from '../../utils/pairPath'
import { coreCard } from '../../utils/shareCard'
import { tokenBanner } from '../../utils/tokenBanner'
import { logoCandidates } from '../../utils/tokenLogos'

const INTERVALS = [['15m', '15M'], ['1h', '1H'], ['4h', '4H'], ['1d', '1D']].map(([id, label]) => ({ id, label }))
const WINDOWS = [['change5m', '5M'], ['change1h', '1H'], ['change6h', '6H'], ['change24h', '24H']]

const usd = (value) => (value > 0 ? formatUsd(value) : '—')
const count = (value) => (value === null ? '—' : formatCompactCount(value))
const toneOf = (value, digits) => {
  const text = formatPercent(value, digits)
  return text === null || parseFloat(text) === 0 ? 'is-flat' : value > 0 ? 'is-up' : 'is-down'
}

/** Everything about one core token. */
export default function TokenDetail({ asset, onShare, onOpenChart, onClose }) {
  const [interval, setInterval] = useState('1h')
  const [copied, setCopied] = useState(false)
  const { pairAddress, address, change24h } = asset

  // The screener's own query, so opening the full chart finds it loaded.
  const { data: candles, isPending } = useQuery({
    queryKey: ['poolCandles', pairAddress?.toLowerCase(), address.toLowerCase(), interval],
    queryFn: () => getPoolCandles(pairAddress, interval, { tokenAddress: address }),
    enabled: Boolean(pairAddress),
    staleTime: 30_000,
    retry: 1,
  })
  const bars = useMemo(() => candles?.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })), [candles])

  const hasPrice = asset.priceUsd > 0
  const move = formatPercent(change24h, 2)
  const trades = asset.buys24h + asset.sells24h
  const buyShare = trades > 0 ? (asset.buys24h / trades) * 100 : 0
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

  const share = () => onShare({
    title: `Share ${asset.symbol}`,
    url: `${window.location.origin}${pairPath(pairAddress) || '/'}`,
    card: {
      ...coreCard({ asset, seconds: INTERVAL_SECONDS[interval], candles }),
      logos: logoCandidates({ symbol: asset.symbol, address, customUrl: asset.logoUrl }),
      banner: tokenBanner([asset.pair], address),
    },
  })

  return (
    <>
      <header className="hb-head">
        <span className="hb-logo"><i aria-hidden="true" /><TokenLogo symbol={asset.symbol} address={address} customUrl={asset.logoUrl} size={64} /></span>
        <div className="hb-ident">
          <h2>{asset.symbol}{asset.verified && <BadgeCheck size={18} aria-label="Verified asset" />}</h2>
          <p>{asset.name}{asset.venue && ` · ${asset.venue}`}</p>
        </div>
        <button type="button" className="hb-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
      </header>

      <div className="hb-figure">
        {hasPrice ? <RollingFigure className="hb-value" text={formatCryptoPrice(asset.priceUsd)} value={asset.priceUsd} /> : <span className="hb-value">—</span>}
        {move && (
          <span className={`hb-pill ${toneOf(change24h, 2)}`}>
            {parseFloat(move) !== 0 && (change24h > 0 ? <ArrowUp size={15} aria-hidden="true" /> : <ArrowDown size={15} aria-hidden="true" />)}
            {move}<small>24h</small>
          </span>
        )}
      </div>

      <section className="hb-block">
        <div className="hb-block-head">
          <h3>Price</h3>
          <Segments label="Candle length" options={INTERVALS} value={interval} onChange={setInterval} />
        </div>
        <ChartFrame id={interval} kind="candles" data={bars} pending={isPending && Boolean(pairAddress)} format={formatCryptoPrice} />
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

      <dl className="hb-stats">
        {[
          ['Market cap', usd(asset.marketCap)],
          ['Volume 24h', usd(asset.volume24h)],
          ['Liquidity', usd(asset.liquidityUsd)],
          ['Supply', count(asset.supply)],
          ['Burned', count(asset.burned)],
          ['Trades 24h', trades > 0 ? trades.toLocaleString('en-US') : '—'],
        ].map(([label, value], i) => (
          <div key={label} style={{ '--i': i }}><dt>{label}</dt><dd><RollingFigure text={value} /></dd></div>
        ))}
      </dl>

      <div className="hb-meters">
        {trades > 0 && (
          <div className="hb-meter">
            <p><span>Buys <b className="is-up">{asset.buys24h.toLocaleString('en-US')}</b></span><span>Sells <b className="is-down">{asset.sells24h.toLocaleString('en-US')}</b></span></p>
            <span className="hb-track is-flow"><i style={{ '--fill': buyShare / 100 }} /></span>
          </div>
        )}
        {burnShare !== null && (
          <div className="hb-meter">
            <p><span>Burned forever</span><b>{burnShare < 0.01 ? '<0.01' : burnShare.toFixed(2)}%</b></p>
            <span className="hb-track is-burn"><i style={{ '--fill': burnShare / 100 }} /></span>
          </div>
        )}
      </div>

      <footer className="hb-foot">
        <button type="button" className="is-lead" onClick={share} disabled={!asset.pair || (isPending && Boolean(pairAddress))}><Share2 size={18} aria-hidden="true" />Share card</button>
        <button type="button" onClick={onOpenChart} disabled={!asset.pair}><LineChart size={18} aria-hidden="true" />Full chart</button>
        <button type="button" onClick={copy}>{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}<span>{copied ? 'Copied' : <>Copy<span className="hb-wide"> address</span></>}</span></button>
      </footer>
    </>
  )
}
