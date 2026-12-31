import { useMemo, useState } from 'react'
import { ChevronRight, Share2, X } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import RollingFigure from '../RollingFigure'
import ChartFrame, { Segments } from './ChartFrame'
import { useCoreAggregateSeries } from '../../hooks/useCoreAggregateSeries'
import { METRICS, TINTS, metricParts, metricTotal } from '../../utils/homeMarket'
import { formatPercent, formatUsd } from '../../utils/formatters'
import { marketCard, metricText } from '../../utils/shareCard'
import { logoCandidates } from '../../utils/tokenLogos'

const SPANS = [
  { id: 24, label: '24H', words: '24 hours' },
  { id: 168, label: '7D', words: '7 days' },
  { id: 720, label: '30D', words: '30 days' },
]
const COLORS = { cap: '#00e5ff', volume: '#d946ef', change: '#00ff9d' }
const CHART_NAME = { cap: 'Combined cap', volume: 'Volume each hour', change: 'Average move' }

/** Who holds what: a ring whose arcs draw themselves in turn. */
function Ring({ parts }) {
  const turn = 2 * Math.PI * 42
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, p) => sum + p.share, 0))
  return (
    <div className="hb-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {parts.map(({ asset, share }, i) => (
          <circle
            key={asset.id}
            cx="50" cy="50" r="42"
            stroke={TINTS[asset.id]}
            strokeDasharray={`${Math.max(0.6, (share / 100) * turn - 1.2)} ${turn}`}
            transform={`rotate(${starts[i] * 3.6 - 90} 50 50)`}
            style={{ '--i': i, '--turn': turn, color: TINTS[asset.id] }}
          />
        ))}
      </svg>
      {parts[0] && <p><strong>{parts[0].asset.symbol}</strong><span>holds {parts[0].share.toFixed(1)}%</span></p>}
    </div>
  )
}

/** One of the four totals: its history, and every token's part in it. */
export default function MarketDetail({ id, rows, onShare, onOpenToken, onClose }) {
  const [hours, setHours] = useState(24)
  const metric = METRICS[id]
  const history = useCoreAggregateSeries(rows, hours)
  const total = metricTotal(rows, id)
  const parts = metricParts(rows, id)
  const values = metric.series && history[metric.series]
  const { times, failed } = history

  const data = useMemo(() => values?.map((value, i) => ({ time: times[i], value })), [values, times])
  const falling = id === 'change' && (values ? values.at(-1) < 0 : total < 0)
  const span = SPANS.find((s) => s.id === hours)
  const liquidity = metricTotal(rows, 'liquidity')
  const volume = metricTotal(rows, 'volume')

  const share = () => {
    const card = marketCard({ rows, id, series: values, times, span: span.words })
    onShare({
      title: `Share ${metric.label}`,
      url: `${window.location.origin}/`,
      card: { ...card, parts: card.parts.map((part, i) => ({ ...part, logos: logoCandidates({ symbol: part.symbol, address: parts[i].asset.address, customUrl: parts[i].asset.logoUrl }) })) },
    })
  }

  return (
    <>
      <header className="hb-head">
        <div className="hb-ident">
          <h2>{metric.label}</h2>
          <p>{metric.about}</p>
        </div>
        <button type="button" className="hb-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
      </header>

      <div className="hb-figure">
        <RollingFigure
          className={`hb-value is-total ${id === 'change' && total !== null ? (total >= 0 ? 'is-up' : 'is-down') : ''}`}
          text={metricText(id, total)}
          value={total ?? undefined}
        />
      </div>

      <div className="hb-split">
        <section className="hb-block">
          {metric.chart ? (
            <>
              <div className="hb-block-head">
                <h3>{CHART_NAME[id]}</h3>
                <Segments label="How far back" options={SPANS} value={hours} onChange={setHours} />
              </div>
              <ChartFrame
                id={hours}
                kind={metric.chart}
                data={data}
                pending={history.isPending}
                color={falling ? '#f43f5e' : COLORS[id]}
                format={id === 'change' ? (v) => formatPercent(v, 2) : formatUsd}
              />
              {failed.length > 0 && data && <p className="hb-note">Without {failed.join(', ')}, whose history did not load.</p>}
            </>
          ) : (
            <>
              <div className="hb-block-head"><h3>Where it sits</h3></div>
              <Ring parts={parts} />
              {liquidity > 0 && volume > 0 && (
                <p className="hb-note">For every $100 held, ${((volume / liquidity) * 100).toFixed(2)} was traded in the last 24 hours.</p>
              )}
            </>
          )}
        </section>

        <section className="hb-block">
          <div className="hb-block-head"><h3>{id === 'change' ? 'What moved it' : 'By token'}</h3></div>
          <ul className="hb-parts">
            {parts.map(({ asset, value, share: part, size }, i) => (
              <li key={asset.id} style={{ '--i': i, '--fill': size, '--tint': id === 'change' ? (part < 0 ? '#f43f5e' : '#00ff9d') : TINTS[asset.id] }}>
                <button type="button" onClick={() => onOpenToken(asset)}>
                  <TokenLogo symbol={asset.symbol} address={asset.address} customUrl={asset.logoUrl} size={34} />
                  <span className="hb-part-body">
                    <span className="hb-part-line">
                      <b>{asset.symbol}</b>
                      <span className="hb-part-value">{metricText(id, value, id === 'change' ? 1 : 2)}</span>
                      <span className="hb-part-share">{id === 'change' ? `${part > 0 ? '+' : ''}${part.toFixed(2)} pts` : `${part.toFixed(1)}%`}</span>
                    </span>
                    <span className="hb-track"><i /></span>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="hb-foot">
        <button type="button" className="is-lead" onClick={share} disabled={total === null || (Boolean(metric.chart) && history.isPending)}><Share2 size={18} aria-hidden="true" />Share card</button>
      </footer>
    </>
  )
}
