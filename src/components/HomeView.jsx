import { AlertTriangle } from 'lucide-react'
import CoreAssetCard from './CoreAssetCard'
import { useCoreAssets } from '../hooks/useCoreAssets'
import { useCoreAggregateSeries } from '../hooks/useCoreAggregateSeries'
import { useHomeBox } from '../hooks/useHomeBox'
import { useHomeStyle } from '../hooks/useHomeStyle'
import Sparkline from './Sparkline'
import HomeBox from './home/HomeBox'
import PulseLine from './home/PulseLine'
import { CORE_ASSETS } from '../config/coreAssets'
import { METRICS, brandPaint, metricParts, metricTotal } from '../utils/homeMarket'
import { FALLING, FLOW, PULSE } from '../utils/pulseChart'
import { metricText } from '../utils/shareCard'
import '../styles/home.css'
import '../styles/sparkline.css'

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
      <div className="cc-momentum">
        {[0, 1, 2, 3].map((i) => <span key={i} className="ccs ccs-mo" />)}
      </div>
      <div className="cc-stats">
        {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="ccs ccs-line" />)}
      </div>
      <span className="ccs ccs-foot" />
    </div>
  )
}

const stopsOf = (colors) => colors.map((color, i) => [i / (colors.length - 1), color])

/** The Glow style's picture of a total: its day, or who holds it. */
function TileChart({ id, label, series, parts }) {
  if (parts) {
    return (
      <span className="ht-share" role="img" aria-label={parts.map(({ asset, share }) => `${asset.symbol} ${share.toFixed(1)}%`).join(', ')}>
        {parts.map(({ asset, share }) => <i key={asset.id} style={{ flexGrow: share, background: brandPaint(asset.id) }} />)}
      </span>
    )
  }
  if (!(series?.length > 1)) return null
  const colors = id === 'volume' ? FLOW : id === 'change' && series.at(-1) < 0 ? FALLING : PULSE
  return <PulseLine values={series} stops={stopsOf(colors)} bars={METRICS[id].chart === 'bars'} label={`${label}, last 24 hours`} />
}

/**
 * One aggregate figure in the page header.
 *
 * Built as its own glass panel rather than a cell in a strip, so the summary
 * row belongs to the same family as the asset cards below it.
 */
function SummaryTile({ id, value, tone = '', accent = METRICS[id].accent, live = false, series = null, parts = null, glow, onOpen }) {
  const { label } = METRICS[id]
  /*
   * The line follows the figure it sits under: green while the aggregate is
   * above where it started the day, red below. The tiles are the one place a
   * directional tint earns its keep - unlike an asset card, they carry no
   * change pill and no coloured badge, so the line is the only thing saying
   * which way the day went.
   */
  const direction =
    series && series.length > 1
      ? series[series.length - 1] >= series[0]
        ? 'up'
        : 'down'
      : 'accent'

  return (
    <div className={`home-tile accent-${accent}`} data-box={`metric:${id}`}>
      <button type="button" className="card-hit" aria-haspopup="dialog" aria-label={`${label} ${value}, open details`} onClick={() => onOpen(`metric:${id}`)} />
      {glow && <TileChart id={id} label={label} series={series} parts={parts} />}
      {!glow && series && (
        <Sparkline
          values={series}
          tone={direction}
          variant="tile"
          showDot={false}
          label={`${label}, last 24 hours`}
        />
      )}

      <span className="home-tile-label">
        {label}
        {live && <span className="home-tile-live" title="Refreshing" aria-hidden="true" />}
      </span>
      <span className={`home-tile-val ${tone}`}>{value}</span>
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
   * no record of pool depth and no free source does.
   */
  const aggregate = useCoreAggregateSeries(rows)

  const box = useHomeBox()
  const [glow] = useHomeStyle()
  const avgChange = metricTotal(rows, 'change')
  const avgUp = avgChange !== null && avgChange >= 0
  // Six live markets cannot add up to nothing; a zero total is a missing feed,
  // which metricTotal answers with null and this writes as a dash.
  const figure = (id) => metricText(id, metricTotal(rows, id), id === 'change' ? 2 : 1)

  const openChart = (asset) => {
    if (asset.pair) onSelectPairForChart?.(asset.pair)
  }

  return (
    <div className={`home-page ${glow ? 'is-glow' : ''}`}>
      <header className="home-head">
        {rows.length > 0 && (
          <div className="home-tiles">
            <SummaryTile id="cap" value={figure('cap')} series={aggregate.marketCap} glow={glow} onOpen={box.open} />
            <SummaryTile id="volume" value={figure('volume')} series={aggregate.volume} glow={glow} onOpen={box.open} />
            <SummaryTile id="liquidity" value={figure('liquidity')} parts={metricParts(rows, 'liquidity')} glow={glow} onOpen={box.open} />
            <SummaryTile
              id="change"
              value={figure('change')}
              series={aggregate.change}
              tone={avgChange === null ? '' : avgUp ? 'is-up' : 'is-down'}
              accent={avgChange === null ? 'neutral' : avgUp ? 'green' : 'red'}
              live={isFetching}
              glow={glow}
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
              <CoreAssetCard key={asset.id} asset={asset} glow={glow} onOpenChart={openChart} onOpen={box.open} />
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
