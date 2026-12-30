import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Check, Copy, ExternalLink, Scale } from 'lucide-react'
import { getDatedCandles } from '../../services/geckoterminal'
import { explorerAddressUrl } from '../../utils/explorer'
import { formatAddress, formatCryptoPrice } from '../../utils/formatters'
import { useRatioPrices } from '../../services/ratioPrices'
import { ratioLine, warningsFor } from '../../utils/poolCompare'
import { ratioKey } from '../../utils/ratioFavourites'
import Sparkline from '../Sparkline'
import { ageText, amount, dollars, feeText, percent, plainSymbol, ratioText, sizeText, strain } from './format'
import { Exchange, PoolMark } from './PoolMark'

const RANGES = [
  { id: '24h', label: '24 hours', interval: '15m', seconds: 86_400 },
  { id: '7d', label: '7 days', interval: '1h', seconds: 7 * 86_400 },
]
/** Fewer trades than this is not a trend, and should not be drawn as one. */
const MIN_POINTS = 8

function PoolChart({ pool, ratio }) {
  const [range, setRange] = useState(RANGES[0])
  const { data, isLoading, isError } = useQuery({
    queryKey: ['poolPreview', pool.id, pool.token.address, range.id, ratio],
    queryFn: async () => {
      const priced = (token) => getDatedCandles(pool.pair.pairAddress, range.interval, { tokenAddress: token.address })
      if (!ratio) return priced(pool.token)
      // Both coins as this one pool prices them, so what is left is its ratio.
      const [top, bottom] = await Promise.all([priced(pool.token), priced(pool.other)])
      return { candles: ratioLine(top.candles, bottom.candles), at: Math.min(top.at, bottom.at) }
    },
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  })
  // The pool's own word on its last day, which is also what a saved ratio shows.
  const { data: exact, isPlaceholderData: elsewhere } = useRatioPrices(ratio && /^0x[a-f0-9]{40}$/.test(pool.id) ? [{ a: pool.token, b: pool.other, pool: pool.id }] : [])
  const line = useMemo(() => {
    const candles = data?.candles || []
    const last = candles.at(-1)?.time
    const used = candles.filter((c) => c.close > 0 && c.time > last - range.seconds)
    if (used.length < MIN_POINTS || !used.some((c) => c.volume > 0)) return null
    const [from, to] = [used[0].time, last]
    const values = used.map((c) => c.close)
    return {
      values,
      positions: used.map((c) => (c.time - from) / (to - from)),
      change: values.at(-1) / values[0] - 1,
      high: Math.max(...used.map((c) => c.high)),
      low: Math.min(...used.map((c) => c.low)),
      old: data.at / 1000 - last > range.seconds,
    }
  }, [data, range])

  const day = range.id === '24h' && line && !line.old && !elsewhere ? exact?.get(ratioKey(pool.token, pool.other))?.change : null
  const change = day ?? line?.change
  const show = ratio ? ratioText : formatCryptoPrice

  return (
    <div className="pp-chart">
      <div className="pp-chart-head">
        <span>
          {line && (
            <>
              <b className={change < 0 ? 'is-down' : 'is-up'}>{percent(change)}</b>
              {line.old && ' when last traded'}
            </>
          )}
        </span>
        <span className="pp-seg" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button key={r.id} type="button" aria-pressed={r.id === range.id} onClick={() => setRange(r)}>
              {r.label}
            </button>
          ))}
        </span>
      </div>
      <div className="pp-chart-plot">
        {line ? (
          <Sparkline
            values={line.values}
            positions={line.positions}
            tone={change < 0 ? 'down' : 'up'}
            label={`${ratio ? 'Ratio' : 'Price'} over ${range.label}: ${percent(change)}`}
          />
        ) : (
          <p>
            {isLoading ? 'Loading the chart…' : isError ? 'The chart could not be loaded.' : 'Too few trades here to draw a chart.'}
          </p>
        )}
      </div>
      {line && (
        <div className="pp-chart-foot">
          <span>Low {show(line.low)}</span>
          <span>High {show(line.high)}</span>
        </div>
      )}
    </div>
  )
}

function Address({ pool }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pool.pair.pairAddress)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Refused by the browser. The explorer link beside it still has it.
    }
  }
  return (
    <span className="pp-address">
      {formatAddress(pool.pair.pairAddress)}
      <button type="button" onClick={copy} aria-label={copied ? 'Address copied' : 'Copy the pool’s address'}>
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
      <a href={explorerAddressUrl(pool.pair.pairAddress)} target="_blank" rel="noopener noreferrer" aria-label="See the pool on the block explorer">
        <ExternalLink size={13} />
      </a>
    </span>
  )
}

/** Everything about one pool, before it is switched to. */
export default function PoolDetails({ pool, trade, asked, measuring, isCurrent, ratio = false, comparing, canCompare, onCompare, onSelect, onBack }) {
  const warnings = warningsFor(pool)
  const total = pool.buys + pool.sells
  const { side, usd } = asked

  return (
    <section className="pp-details" aria-label={`${pool.token.symbol}/${pool.other.symbol} pool on ${pool.exchange}`}>
      <div className="pp-details-scroll">
        <button type="button" className="pp-back" onClick={onBack}>
          <ArrowLeft size={16} /> All pools
        </button>
        <header className="pp-details-head">
          <PoolMark pool={pool} size={36} />
          <div>
            <h3>{pool.token.symbol}/{pool.other.symbol}</h3>
            <Exchange pool={pool} />
          </div>
          <b>{ratio ? ratioText(pool.rate) : formatCryptoPrice(pool.price)}{ratio && <small>{plainSymbol(pool.other)} for 1 {plainSymbol(pool.token)}</small>}</b>
        </header>
        {pool.ambiguous && <p className="pp-note">Paired with {pool.other.name}, {formatAddress(pool.other.address)}.</p>}

        {pool.flipped && (
          <p className="pp-note">
            This pool is listed the other way round, as {pool.other.symbol}/{pool.token.symbol}. After you switch, the main chart shows
            the price of {pool.other.symbol}.
          </p>
        )}

        {warnings.length > 0 && (
          <ul className="pp-warnings">
            {warnings.map((w) => (
              <li key={w.id}><AlertTriangle size={13} aria-hidden="true" />{w.text}</li>
            ))}
          </ul>
        )}

        <PoolChart key={`${pool.id}${ratio}`} pool={pool} ratio={ratio} />

        {!pool.step && (
          <div className="pp-trade">
            <h4>{side === 'buy' ? 'Buying' : 'Selling'} {sizeText(usd)} of {pool.token.symbol} here</h4>
            {trade?.filled ? (
              <>
                <p className="pp-trade-get">
                  You’d get about <b>{side === 'buy' ? `${amount(trade.tokens)} ${pool.token.symbol}` : dollars(trade.worth)}</b>
                </p>
                <dl>
                  <div><dt>Moves the price</dt><dd className={`is-${strain(trade.move)}`}>{percent(trade.move)}</dd></div>
                  <div><dt>Pool fee</dt><dd>{feeText(trade.fee)}</dd></div>
                </dl>
              </>
            ) : (
              <p>
                {trade
                  ? 'There isn’t enough in this pool for a trade that size.'
                  : measuring
                    ? 'Measuring the pool…'
                    : 'This pool’s liquidity could not be measured.'}
              </p>
            )}
          </div>
        )}

        <dl className="pp-facts">
          <div><dt>Liquidity</dt><dd>{dollars(pool.liquidity)}</dd></div>
          <div><dt>24h volume</dt><dd>{dollars(pool.volume)}</dd></div>
          <div><dt>{pool.token.symbol} in the pool</dt><dd>{amount(pool.held)}</dd></div>
          <div><dt>{pool.other.symbol} in the pool</dt><dd>{amount(pool.otherHeld)}</dd></div>
          <div><dt>Open for</dt><dd>{ageText(pool.created)}</dd></div>
          <div><dt>Address</dt><dd><Address pool={pool} /></dd></div>
        </dl>

        <div className="pp-flow">
          <span>{pool.buys.toLocaleString()} {pool.buys === 1 ? 'buy' : 'buys'}</span>
          <span>24h</span>
          <span>{pool.sells.toLocaleString()} {pool.sells === 1 ? 'sell' : 'sells'}</span>
          <i aria-hidden="true">{total > 0 && <i style={{ width: `${(pool.buys / total) * 100}%` }} />}</i>
        </div>
      </div>

      <footer className="pp-details-foot">
        <button type="button" className="pp-second" aria-pressed={comparing} disabled={!comparing && !canCompare} onClick={onCompare}>
          <Scale size={15} /> {comparing ? 'Added' : 'Compare'}
        </button>
        <button type="button" className="pp-go" disabled={isCurrent} onClick={onSelect}>
          {isCurrent ? 'You’re on this pool' : 'Switch to this pool'}
        </button>
      </footer>
    </section>
  )
}
