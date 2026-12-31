import { AlertTriangle } from 'lucide-react'
import CoreAssetCard from './CoreAssetCard'
import { useCoreAssets } from '../hooks/useCoreAssets'
import { useCoreAggregateSeries } from '../hooks/useCoreAggregateSeries'
import { useHomeBox } from '../hooks/useHomeBox'
import HomeBox from './home/HomeBox'
import PulseLine from './home/PulseLine'
import { CORE_ASSETS } from '../config/coreAssets'
import { METRICS, brandPaint, metricParts, metricTotal } from '../utils/homeMarket'
import { FALLING, FLOW, PULSE } from '../utils/pulseChart'
import { metricText } from '../utils/shareCard'
import '../styles/home.css'

/** Placeholder card so the grid holds its shape before data lands. */
function CardSkeleton() {
  return (
    <div className="core-card is-skeleton" aria-hidden="true">
      <div className="cc-head">
        <span className="ccs ccs-logo" />
        <div className="cc-ident">
          <span className="ccs ccs-symbol" />
          <span className="ccs ccs-name" />
        </div>
      </div>
      <span className="ccs ccs-price" />
      <div className="cc-chart" />
      <div className="cc-momentum">
        {[0, 1, 2, 3].map((i) => <span key={i} className="ccs ccs-mo" />)}
      </div>
      <div className="cc-stats">
        {[0, 1, 2].map((i) => <span key={i} className="ccs ccs-line" />)}
      </div>
      <span className="ccs ccs-foot" />
    </div>
  )
}

const stopsOf = (colors) => colors.map((color, i) => [i / (colors.length - 1), color])

/** Each token's part of a total, as one bar in their own colours. */
function ShareBar({ parts }) {
  return (
    <span className="ht-share" role="img" aria-label={parts.map(({ asset, share }) => `${asset.symbol} ${share.toFixed(1)}%`).join(', ')}>
      {parts.map(({ asset, share }) => <i key={asset.id} style={{ flexGrow: share, background: brandPaint(asset.id) }} />)}
    </span>
  )
}

/** One total above the cards, drawn as the box it opens into draws it. */
function SummaryTile({ id, value, tone = '', accent = METRICS[id].accent, live = false, series = null, parts = null, onOpen }) {
  const { label, chart } = METRICS[id]
  const colors = id === 'volume' ? FLOW : id === 'change' && series?.at(-1) < 0 ? FALLING : PULSE

  return (
    <div className={`home-tile accent-${accent}`} data-box={`metric:${id}`}>
      <button type="button" className="card-hit" aria-haspopup="dialog" aria-label={`${label} ${value}, open details`} onClick={() => onOpen(`metric:${id}`)} />
      <span className="home-tile-label">
        {label}
        {live && <span className="home-tile-live" title="Refreshing" aria-hidden="true" />}
      </span>
      <span className={`home-tile-val ${tone}`}>{value}</span>
      <div className="ht-chart">
        {parts?.length > 0 && <ShareBar parts={parts} />}
        {series?.length > 1 && <PulseLine values={series} stops={stopsOf(colors)} bars={chart === 'bars'} label={`${label}, last 24 hours`} />}
      </div>
    </div>
  )
}

/**
 * Home board: the core PulseChain assets at a glance.
 *
 * Market figures come from DexScreener; supply and burned are read on-chain,
 * since no market API carries them.
 */
export default function HomeView({ onSelectPairForChart }) {
  const { data: assets, isLoading, isError, isFetching } = useCoreAssets()
  const rows = assets || []

  /*
   * History for the tiles, assembled from the series the cards already fetch -
   * so it costs no extra requests. Liquidity is absent because OHLCV carries
   * no record of pool depth and no free source does; it shows who holds it.
   */
  const aggregate = useCoreAggregateSeries(rows)

  const box = useHomeBox()
  const avgChange = metricTotal(rows, 'change')
  const avgUp = avgChange !== null && avgChange >= 0
  // Six live markets cannot add up to nothing; a zero total is a missing feed,
  // which metricTotal answers with null and this writes as a dash.
  const figure = (id) => metricText(id, metricTotal(rows, id), id === 'change' ? 2 : 1)

  const openChart = (asset) => {
    if (asset.pair) onSelectPairForChart?.(asset.pair)
  }

  return (
    <div className="home-page">
      <header className="home-head">
        {rows.length > 0 && (
          <div className="home-tiles">
            <SummaryTile id="cap" value={figure('cap')} series={aggregate.marketCap} onOpen={box.open} />
            <SummaryTile id="volume" value={figure('volume')} series={aggregate.volume} onOpen={box.open} />
            <SummaryTile id="liquidity" value={figure('liquidity')} parts={metricParts(rows, 'liquidity')} onOpen={box.open} />
            <SummaryTile
              id="change"
              value={figure('change')}
              series={aggregate.change}
              tone={avgChange === null ? '' : avgUp ? 'is-up' : 'is-down'}
              accent={avgChange === null ? 'neutral' : avgUp ? 'green' : 'red'}
              live={isFetching}
              onOpen={box.open}
            />
          </div>
        )}
      </header>

      {isError && !rows.length && (
        <div className="home-state">
          <AlertTriangle size={16} />
          <span>Market data unavailable right now.</span>
        </div>
      )}

      <div className="home-grid">
        {isLoading && !rows.length
          ? CORE_ASSETS.map((a) => <CardSkeleton key={a.id} />)
          : rows.map((asset) => (
              <CoreAssetCard key={asset.id} asset={asset} onOpenChart={openChart} onOpen={box.open} />
            ))}
      </div>

      {box.view && (
        <HomeBox
          view={box.view}
          rows={rows}
          closing={box.closing}
          onView={box.change}
          onDismiss={box.dismiss}
          onClosed={box.closed}
          onOpenChart={(asset) => box.dismiss(() => openChart(asset))}
        />
      )}
    </div>
  )
}
