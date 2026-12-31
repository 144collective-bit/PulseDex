import { useMemo, useState } from 'react'
import TrenchTokenLogo from '../TrenchTokenLogo'
import OutboundLink from '../OutboundLink'
import DeskChart from './DeskChart'
import { VENUES } from '../../config/launchpads'
import { priceInQuote, useCurveTrades, useHolders } from '../../hooks/useDesk'
import { useTokenCandles, useTokenTransactions } from '../../hooks/usePumpTires'
import { candlesFrom } from '../../services/deskFeed'
import { useTokenSafety } from '../../services/tokenSafety'
import { explorerAddressUrl, explorerTxUrl } from '../../utils/explorer'
import { formatAddress, formatCompactCount, formatCryptoPrice, formatTimeAgo } from '../../utils/formatters'

const INTERVALS = [
  { label: '5m', seconds: 300 },
  { label: '1h', seconds: 3600 },
  { label: '1d', seconds: 86400 },
]
const SUPPLY = 1_000_000_000

function Check({ label, value, tone = '' }) {
  return <div className="desk-check"><dt>{label}</dt><dd className={tone}>{value}</dd></div>
}

export default function DeskMarket({ coin, usdOf }) {
  const [seconds, setSeconds] = useState(300)
  const pump = coin.venue === 'pump'
  const onCurve = !coin.graduated
  const pumpCandles = useTokenCandles(pump && onCurve ? coin.address : null, seconds)
  const pumpTrades = useTokenTransactions(pump ? coin.address : null)
  const curveTrades = useCurveTrades(coin)
  const holders = useHolders(coin)
  const { data: safety } = useTokenSafety(coin.address)

  const candles = useMemo(
    () => (pump ? pumpCandles.data ?? [] : candlesFrom(curveTrades.data ?? [], seconds)),
    [pump, pumpCandles.data, curveTrades.data, seconds],
  )
  const trades = useMemo(
    () =>
      (pump
        ? (pumpTrades.data?.transactions ?? []).map((t) => ({
            id: t.id, txHash: t.txHash, type: t.type, paid: t.plsAmount, tokens: t.tokenAmount, wallet: t.userAddress, time: t.timestamp,
          }))
        : curveTrades.data ?? []
      ).slice(0, 40),
    [pump, pumpTrades.data, curveTrades.data],
  )

  const usd = usdOf(coin.quote.symbol)
  const price = priceInQuote(coin, usdOf)
  const list = holders.data ?? []
  const topTen = (list.slice(0, 10).reduce((s, h) => s + h.balance, 0) / SUPPLY) * 100
  const loading = pump ? pumpCandles.isLoading : curveTrades.isLoading

  return (
    <section className="desk-panel desk-market" aria-label={`${coin.symbol} market`}>
      <header className="desk-head">
        <TrenchTokenLogo cid={coin.imageCid} address={coin.address} symbol={coin.symbol} size={44} eager />
        <div className="desk-head-id">
          <h3>{coin.symbol} <span>{coin.name}</span></h3>
          <p>
            <i className={`desk-venue is-${coin.venue}`}>{VENUES[coin.venue].label}</i>
            <OutboundLink href={explorerAddressUrl(coin.address)}>{formatAddress(coin.address)}</OutboundLink>
          </p>
        </div>
        <div className="desk-head-price">
          <b>{usd && price ? formatCryptoPrice(price * usd) : '-'}</b>
          <small>{price ? `${formatCompactCount(price, 4)} ${coin.quote.symbol}` : ''}</small>
        </div>
      </header>

      <div className="desk-curve">
        <span>{onCurve ? `${coin.progress.toFixed(1)}% of the way to graduating` : 'Graduated. Trades on PulseX.'}</span>
        <div className="desk-bar" role="progressbar" aria-label="Curve progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(coin.progress)}>
          <i style={{ width: `${coin.progress}%` }} />
        </div>
      </div>

      {onCurve ? (
        <>
          <div className="desk-chips" role="group" aria-label="Candle length">
            {INTERVALS.map((i) => (
              <button key={i.seconds} type="button" className="desk-chip" aria-pressed={seconds === i.seconds} onClick={() => setSeconds(i.seconds)}>{i.label}</button>
            ))}
          </div>
          <div className="desk-chart-box">
            <DeskChart candles={candles} />
            {!candles.length && <p className="desk-chart-note">{loading ? 'Loading the chart…' : 'No trades yet'}</p>}
          </div>
        </>
      ) : coin.pairAddress ? (
        <iframe
          key={coin.pairAddress} className="desk-chart-embed" loading="eager" allow="clipboard-write"
          src={`https://dexscreener.com/pulsechain/${coin.pairAddress}?embed=1&theme=dark&trades=0&info=0`}
          title={`${coin.symbol} chart on DexScreener`}
        />
      ) : null}

      <div className="desk-under">
        <div>
          <h4>Latest trades</h4>
          <ul className="desk-trades">
            {trades.map((t) => (
              <li key={t.id} className={`is-${t.type}`}>
                <b>{t.type === 'buy' ? 'Buy' : 'Sell'}</b>
                <span>{formatCompactCount(t.paid)} {coin.graduated ? 'PLS' : coin.quote.symbol}</span>
                <OutboundLink href={explorerTxUrl(t.txHash)}>{formatAddress(t.wallet)}</OutboundLink>
                <time>{formatTimeAgo(t.time)}</time>
              </li>
            ))}
            {!trades.length && <li className="desk-note">{pumpTrades.isLoading || curveTrades.isLoading ? 'Loading trades…' : 'None to show.'}</li>}
          </ul>
        </div>
        <div>
          <h4>Before you buy</h4>
          <dl className="desk-checks">
            <Check label="Ten largest wallets" tone={topTen > 30 ? 'is-bad' : ''} value={list.length ? `${topTen.toFixed(1)}% of supply` : holders.isLoading ? '…' : 'None found'} />
            <Check label="Holders" value={safety?.holders != null ? formatCompactCount(safety.holders) : '…'} />
            <Check label="Token source" tone={safety?.verified === false ? 'is-bad' : ''} value={!safety ? '…' : safety.verified === null ? 'Unknown' : safety.verified ? 'Published' : 'Not published'} />
            {onCurve && <Check label="Curve source" tone="is-bad" value="Not published" />}
            <Check label="Launched" value={coin.createdAt ? formatTimeAgo(coin.createdAt) : 'Unknown'} />
          </dl>
        </div>
      </div>
    </section>
  )
}
