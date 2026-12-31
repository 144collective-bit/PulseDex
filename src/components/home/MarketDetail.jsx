import { useMemo, useState } from 'react'
import { ChartColumn, ChartNoAxesCombined, ChevronRight, Droplets, Gem, Share2, X } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import RollingFigure from '../RollingFigure'
import ChartFrame, { Readings, Segments } from './ChartFrame'
import { useCoreAggregateSeries } from '../../hooks/useCoreAggregateSeries'
import { METRICS, TINTS, metricParts, metricTotal, metricPoints } from '../../utils/homeMarket'
import { formatPercent, formatUsd } from '../../utils/formatters'
import { FALLING, FLOW, PULSE } from '../../utils/pulseChart'
import { marketCard, metricText } from '../../utils/shareCard'
import { logoCandidates } from '../../utils/tokenLogos'

const SPANS = [
  { id: 24, label: '24H', words: '24 hours', each: 'each hour' },
  { id: 168, label: '7D', words: '7 days', each: 'every 6 hours' },
  { id: 720, label: '30D', words: '30 days', each: 'each day' },
]
const ICONS = { cap: Gem, volume: ChartColumn, liquidity: Droplets, change: ChartNoAxesCombined }

const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)} pts`
const toneOf = (value) => (value > 0 ? 'is-up' : value < 0 ? 'is-down' : '')

/** Who holds what: a ring whose arcs draw themselves in turn. */
function Ring({ parts, picked, onPick }) {
  const turn = 2 * Math.PI * 42
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, p) => sum + p.share, 0))
  const shown = parts.find((p) => p.asset.id === picked) || parts[0]
  return (
    <div className={`hb-ring ${picked ? 'has-pick' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="is-rim" cx="50" cy="50" r="49.5" />
        {parts.map(({ asset, share }, i) => (
          <circle
            key={asset.id}
            className={asset.id === picked ? 'is-picked' : ''}
            cx="50" cy="50" r="42"
            stroke={TINTS[asset.id]}
            strokeDasharray={`${Math.max(0.6, (share / 100) * turn - 1.4)} ${turn}`}
            transform={`rotate(${starts[i] * 3.6 - 90} 50 50)`}
            style={{ '--i': i, '--turn': turn, color: TINTS[asset.id] }}
            onPointerEnter={() => onPick(asset.id)}
            onPointerLeave={() => onPick(null)}
          />
        ))}
      </svg>
      {shown && (
        <p>
          <TokenLogo symbol={shown.asset.symbol} address={shown.asset.address} customUrl={shown.asset.logoUrl} size={46} />
          <strong>{shown.share.toFixed(1)}%</strong><span>in {shown.asset.symbol}</span>
        </p>
      )}
    </div>
  )
}

/** One of the four totals: its history, and every token's part in it. */
export default function MarketDetail({ id, rows, onShare, onOpenToken, onClose }) {
  const [hours, setHours] = useState(24)
  const [picked, setPicked] = useState(null)
  const metric = METRICS[id]
  const Icon = ICONS[id]
  const history = useCoreAggregateSeries(rows, hours)
  const total = metricTotal(rows, id)
  const parts = metricParts(rows, id)
  const span = SPANS.find((s) => s.id === hours)
  const { times, failed } = history
  const values = metric.series && history[metric.series]

  const data = useMemo(() => metricPoints(id, values, times, hours), [id, values, times, hours])
  const last = values?.at(-1)
  const colors = id === 'volume' ? FLOW : id === 'change' && last < 0 ? FALLING : PULSE
  const write = id === 'change' ? (v) => formatPercent(v, 2) : (v) => formatUsd(v)

  const figures = data?.map((d) => d.close) || []
  const moved = id === 'cap' && values ? (last / values[0] - 1) * 100 : null
  const readings = !data ? [] : id === 'volume'
    ? [['Traded in all', formatUsd(values.reduce((a, b) => a + b, 0))], ['Busiest', formatUsd(Math.max(...figures))], ['Quietest', formatUsd(Math.min(...figures))]]
    : [[`Last ${span.words}`, formatPercent(id === 'cap' ? moved : last, 2), toneOf(id === 'cap' ? moved : last)], ['High', write(Math.max(...figures))], ['Low', write(Math.min(...figures))]]

  const liquidity = metricTotal(rows, 'liquidity')
  const volume = metricTotal(rows, 'volume')

  const share = () => {
    const card = marketCard({ rows, id, points: data, span: span.words })
    onShare({
      title: `Share ${metric.label}`,
      url: `${window.location.origin}/`,
      card: { ...card, parts: card.parts.map((part, i) => ({ ...part, logos: logoCandidates({ symbol: part.symbol, address: parts[i].asset.address, customUrl: parts[i].asset.logoUrl }) })) },
    })
  }

  return (
    <>
      <header className="hb-head">
        <span className="hb-logo"><i aria-hidden="true" /><Icon size={30} strokeWidth={1.75} aria-hidden="true" /></span>
        <div className="hb-ident">
          <h2>{metric.label}</h2>
          <p>{metric.about}</p>
        </div>
        <div className="hb-figure">
          <RollingFigure
            className={`hb-value is-total ${id === 'change' && total !== null ? toneOf(total) : ''}`}
            text={metricText(id, total)}
            value={total ?? undefined}
          />
        </div>
        <button type="button" className="hb-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
      </header>

      <div className="hb-stage is-market">
        <div className="hb-main">
          <section className="hb-block is-hero">
            {metric.chart ? (
              <>
                <div className="hb-block-head">
                  <h3>{{ cap: 'Combined cap', volume: `Volume ${span.each}`, change: 'Average move' }[id]}</h3>
                  <Segments label="How far back" options={SPANS} value={hours} onChange={setHours} />
                </div>
                <Readings items={readings} />
                <ChartFrame
                  id={hours}
                  kind={metric.chart}
                  data={data}
                  pending={history.isPending}
                  colors={colors}
                  format={write}
                  details={(d) => [[{ cap: 'Cap', volume: 'Volume', change: 'Move' }[id], write(d.close)]]}
                  label={`${metric.label}, last ${span.words}`}
                />
                {failed.length > 0 && data && <p className="hb-note">Without {failed.join(', ')}, whose history did not load.</p>}
              </>
            ) : (
              <>
                <div className="hb-block-head"><h3>Where it sits</h3></div>
                <Ring parts={parts} picked={picked} onPick={setPicked} />
                {liquidity > 0 && volume > 0 && (
                  <p className="hb-note is-centred">For every <b>$100</b> held, <b>${((volume / liquidity) * 100).toFixed(2)}</b> was traded in the last 24 hours.</p>
                )}
              </>
            )}
          </section>
        </div>

        <section className="hb-block hb-rail">
          <div className="hb-block-head"><h3>{id === 'change' ? 'What moved it' : 'By token'}</h3></div>
          <ul className={`hb-parts ${id === 'change' ? 'is-split' : ''}`}>
            {parts.map(({ asset, value, share: part, size }, i) => (
              <li
                key={asset.id}
                className={part < 0 ? 'is-minus' : ''}
                style={{ '--i': i, '--fill': size, '--tint': id === 'change' ? (part < 0 ? '#ff3d7f' : '#00ff9d') : TINTS[asset.id] }}
                onPointerEnter={() => setPicked(asset.id)}
                onPointerLeave={() => setPicked(null)}
              >
                <button type="button" onClick={() => onOpenToken(asset)}>
                  <TokenLogo symbol={asset.symbol} address={asset.address} customUrl={asset.logoUrl} size={36} />
                  <span className="hb-part-body">
                    <span className="hb-part-line">
                      <b>{asset.symbol}</b>
                      <span className="hb-part-value">{metricText(id, value, id === 'change' ? 1 : 2)}</span>
                      <span className="hb-part-share">{id === 'change' ? signed(part) : `${part.toFixed(1)}%`}</span>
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
