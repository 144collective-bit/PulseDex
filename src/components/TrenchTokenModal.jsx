import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  AreaSeries,
} from 'lightweight-charts'
import {
  ChartCandlestick,
  X,
  ExternalLink,
  Copy,
  Check,
  Rocket,
  Lock,
  Flame,
  Filter,
  Maximize2,
} from 'lucide-react'
import { Blank, Waiting } from './States'
import TrenchTokenLogo from './TrenchTokenLogo'
import RollingFigure from './RollingFigure'
import TokenBanner from './TokenBanner'
import TokenActions, { TokenDock } from './TokenActions'
import TokenMarket from './TokenMarket'
import SocialLinks from './SocialLinks'
import Glow from './pools/Glow'
import TokenInsights from './TokenInsights'
import {
  useTokenCandles,
  useTokenTransactions,
  useTokenDetail,
  useTokenPairs,
} from '../hooks/usePumpTires'
import { plsToUsd } from '../services/pumptires'
import { CANDLE_INTERVALS, TOKENS_FOR_SALE } from '../config/pumptires'
import { arrivals, tradeKey } from '../utils/liveFigures'
import { tokenBanner } from '../utils/tokenBanner'
import { tokenLinks } from '../utils/tokenLinks'
import { tokenMarket } from '../utils/tokenMarket'
import { explorerAddressUrl, explorerTxUrl } from '../utils/explorer'
import { loadWithRetry } from '../utils/lazyRetry'
import '../styles/trades.css'
// Imported here as well as by the board: a direct link to /token/<address>
// never loads the board, and was arriving without any of these styles.
import '../styles/trenches.css'
import '../styles/token-hero.css'
import {
  formatUsd,
  formatCryptoPrice,
  formatCompactCount,
  formatTimeAgo,
  formatAddress,
  formatPercent,
} from '../utils/formatters'

const TokenShare = lazy(() => loadWithRetry(() => import('./share/TokenShare')))

/**
 * Render a PLS-denominated curve price without collapsing micro values to zero.
 * The chart library's default formatter rounds these to 0.00.
 */
function formatPlsAxis(value) {
  const num = Number(value)
  if (!isFinite(num) || num === 0) return '0'
  if (num >= 1000) return num.toLocaleString('en-US', { maximumFractionDigits: 0 })
  if (num >= 1) return num.toFixed(3)
  if (num >= 0.001) return num.toFixed(5)
  if (num >= 0.000001) return num.toFixed(8)
  return num.toExponential(2)
}

/** USD floor for the whale filter and the top size band. */
const WHALE_FLOOR = 250

/** Size band for a trade, used for colour weight and the row wash. */
function sizeBand(usd) {
  if (usd >= 250) return 'whale'
  if (usd >= 50) return 'lg'
  if (usd >= 10) return 'md'
  return 'sm'
}

/**
 * How far the row wash extends. Capped so a single outlier doesn't flood every
 * row; $500 is treated as full width.
 */
function washWidth(usd) {
  const pct = (Math.max(0, usd) / 500) * 100
  return Math.max(6, Math.min(100, pct))
}

/** One labelled figure in the stat grid. */
function Stat({ label, value, tone = '', lit = false }) {
  return (
    <div className={`tm-stat ${lit ? 'is-lit' : ''}`}>
      {lit && <Glow />}
      <span className="tm-stat-label">{label}</span>
      <RollingFigure className={`tm-stat-val ${tone}`} text={value} />
    </div>
  )
}

/** A signed percentage chip, or a muted dash when the window has no data. */
function ChangeChip({ label, value }) {
  const text = formatPercent(value)
  const tone = text === null ? 'is-flat' : value >= 0 ? 'is-up' : 'is-down'
  return (
    <div className={`tm-chip ${tone}`}>
      <span className="tm-chip-label">{label}</span>
      <span className="tm-chip-val">{text || '—'}</span>
    </div>
  )
}

/**
 * Token detail terminal: curve chart, order-flow pressure, live trades and
 * holder distribution.
 *
 * Candles are quoted in PLS, which is the unit the curve actually prices in.
 * They are deliberately not converted to USD - that would mean applying today's
 * PLS rate to historical bars and misstating past prices.
 */
export default function TrenchTokenModal({
  token,
  plsPrice,
  onClose,
  onOpenFullPage,
  // The board's own watchlist, passed in so its rows and this star agree.
  isWatched = false,
  onToggleWatch,
  // 'modal' floats over the board; 'page' is the same body rendered inline at
  // /token/<address>. Only the chrome differs.
  variant = 'modal',
}) {
  const [candleInterval, setCandleInterval] = useState(300)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState('trades')
  // Candles read poorly on a curve with few trades - long flat runs broken by
  // one huge bar - so the view can be switched to a filled line instead.
  const [chartMode, setChartMode] = useState('candles')
  // Whale filter: hides everything under a USD floor so the tape shows size.
  const [whaleOnly, setWhaleOnly] = useState(false)
  const [storyOpen, setStoryOpen] = useState(false)
  const [actionsAway, setActionsAway] = useState(false)
  const [sharing, setSharing] = useState(false)

  const chartRef = useRef(null)
  const containerRef = useRef(null)

  const address = token?.address
  const { data: candles, isLoading: candlesLoading } = useTokenCandles(address, candleInterval)
  const { data: txnData } = useTokenTransactions(address, 60)
  const { data: detail } = useTokenDetail(address)

  const allTrades = txnData?.transactions || []
  const trades = whaleOnly
    ? allTrades.filter((t) => (t.usdValue || 0) >= WHALE_FLOOR)
    : allTrades
  const holders = detail?.holders || []

  // What was already on the tape, so only trades that land while watching light
  // up. Taken again when the list is redrawn, or old arrivals would relight.
  const [knownTrades, setKnownTrades] = useState(null)
  const markTradesKnown = () => setKnownTrades(new Set(allTrades.map(tradeKey)))
  if (!knownTrades && txnData) markTradesKnown()
  const newTrades = arrivals(knownTrades, allTrades)

  // Detail figures win once loaded; the board row keeps the panel populated
  // from the instant it opens.
  const live = detail?.address ? { ...token, ...detail } : token

  const { data: pairs, isPending: pairsPending } = useTokenPairs(live)
  const market = useMemo(() => tokenMarket(pairs, address), [pairs, address])
  const links = tokenLinks(live, pairs)

  /*
   * Dialog-only behaviour. Escape-to-close and locking the page behind belong
   * to the modal; at /token/<address> this component *is* the page, so locking
   * body scroll there left the dashboard below the fold unreachable by wheel or
   * touch - the content was rendered, just impossible to scroll to.
   */
  useEffect(() => {
    if (variant === 'page') return undefined

    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose, variant])

  // Build the chart once per mount; data updates go through setData below.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: '#94a3b8',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        // Volume lives in its own pane, so the price scale is never asked to
        // reserve room for it - that reservation was pushing the price axis
        // below zero and printing values like -2.00e-1.
        panes: { separatorColor: 'rgba(255,255,255,0.08)', separatorHoverColor: 'rgba(0,229,255,0.2)' },
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.04)' },
        horzLines: { color: 'rgba(255,255,255,0.04)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        scaleMargins: { top: 0.12, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        /*
         * Bars are given a real width instead of being fitted to the container.
         * Fitting 200 candles into ~1180px left 5.9px per bar - a hairline once
         * the border and wick are drawn, which is what made the chart look
         * cheap next to the screener's embed. The most recent stretch is shown
         * at a readable width and the rest is reachable by scrolling.
         */
        barSpacing: 11,
        minBarSpacing: 4,
      },
      crosshair: {
        mode: 1,
        vertLine: { color: 'rgba(0,229,255,0.4)', width: 1, style: 3, labelBackgroundColor: '#00e5ff' },
        horzLine: { color: 'rgba(0,229,255,0.4)', width: 1, style: 3, labelBackgroundColor: '#00e5ff' },
      },
      localization: { priceFormatter: formatPlsAxis },
    })

    const priceFormat = {
      type: 'custom',
      formatter: formatPlsAxis,
      minMove: 0.0000000001,
    }

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#00ff9d',
      downColor: '#f43f5e',
      // No border: at these widths a 1px border eats most of the body and the
      // candle reads as an outline rather than a filled bar.
      borderVisible: false,
      wickUpColor: 'rgba(0,255,157,0.8)',
      wickDownColor: 'rgba(244,63,94,0.8)',
      priceFormat,
    })

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: '#00e5ff',
      lineWidth: 2,
      topColor: 'rgba(0,229,255,0.28)',
      bottomColor: 'rgba(0,229,255,0.01)',
      priceFormat,
      visible: false,
    })

    // Pane 1 keeps volume off the price axis entirely.
    const volumeSeries = chart.addSeries(
      HistogramSeries,
      { priceFormat: { type: 'volume' }, priceScaleId: '' },
      1
    )

    chart.panes()[1]?.setHeight(70)

    chartRef.current = { chart, candleSeries, areaSeries, volumeSeries }

    return () => {
      chart.remove()
      chartRef.current = null
    }
  }, [])

  // Swap between candles and the filled line without rebuilding the chart.
  useEffect(() => {
    const refs = chartRef.current
    if (!refs) return
    refs.candleSeries.applyOptions({ visible: chartMode === 'candles' })
    refs.areaSeries.applyOptions({ visible: chartMode === 'line' })
  }, [chartMode])

  // Push data whenever candles or the selected interval change.
  useEffect(() => {
    const refs = chartRef.current
    if (!refs || !candles) return

    refs.candleSeries.setData(
      candles.map((c) => ({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    )

    refs.areaSeries.setData(
      candles.map((c) => ({ time: c.time, value: c.close }))
    )

    refs.volumeSeries.setData(
      candles.map((c) => ({
        time: c.time,
        value: c.buyVolume + c.sellVolume,
        color: c.close >= c.open ? 'rgba(0,255,157,0.4)' : 'rgba(244,63,94,0.4)',
      }))
    )

    // Deliberately not fitContent(): that overrides barSpacing and squeezes
    // every candle back to a hairline. Land on the most recent bars instead.
    refs.chart.timeScale().scrollToRealTime()
  }, [candles])

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard blocked (insecure context or denied permission) - the address
      // is still readable in the header.
    }
  }

  // Long pitches open on request, so they do not push the chart away.
  const longStory = (live?.description || '').length > 200

  /*
   * A graduated token has a real PulseX pair, so it can use DexScreener's own
   * chart - the same embed the screener tab uses. A token still on the curve
   * has no pair to embed (pair_address is null until it launches), so it keeps
   * the native chart, which is also the only one that can show curve context.
   */
  const embedPair = live?.isLaunched ? live?.pairAddress : null
  const embedUrl = embedPair
    ? `https://dexscreener.com/pulsechain/${embedPair}?embed=1&theme=dark&trades=0&info=0`
    : null

  // The launchpad values a graduated token by its curve, which overstates it.
  // The market's own figure stands in, and nothing is shown until it arrives.
  const marketCapUsd = market?.marketCap ?? plsToUsd(live?.marketValuePls, plsPrice)
  const awaitingMarket = Boolean(live?.isLaunched && pairsPending)
  const priceUsd = plsToUsd(live?.pricePls, plsPrice)
  const progress = live?.bondingProgress || 0
  const remaining = Math.max(0, TOKENS_FOR_SALE - (live?.tokensSold || 0))

  // Distance from the extremes, which is the context a curve price needs.
  const price = live?.pricePls || 0
  const fromAth = live?.priceAth > 0 ? ((price - live.priceAth) / live.priceAth) * 100 : null
  const fromAtl = live?.priceAtl > 0 ? ((price - live.priceAtl) / live.priceAtl) * 100 : null

  // Order flow across the loaded candle window.
  const flow = (candles || []).reduce(
    (acc, c) => ({ buy: acc.buy + c.buyVolume, sell: acc.sell + c.sellVolume }),
    { buy: 0, sell: 0 }
  )
  const flowTotal = flow.buy + flow.sell
  const buyShare = flowTotal > 0 ? (flow.buy / flowTotal) * 100 : 0

  // Only windows the feed actually reports. Curve tokens carry a 5-minute
  // change; the longer windows arrive with a graduated token's DEX pair.
  const changeWindows = [
    { label: '5M', value: live?.change5m },
    { label: '1H', value: live?.change1h },
    { label: '6H', value: live?.change6h },
    { label: '24H', value: live?.change24h },
  ].filter((w) => w.value !== null && w.value !== undefined)

  // Position of the current price within its lifetime range.
  const span = (live?.priceAth || 0) - (live?.priceAtl || 0)
  const rangePos =
    span > 0
      ? Math.min(100, Math.max(0, ((price - live.priceAtl) / span) * 100))
      : null

  // Concentration is quoted against total supply, not against the balances the
  // API happens to return - dividing by the returned set makes the top holders
  // look like 100% of the token no matter how much supply sits elsewhere.
  const holdersSum = holders.reduce((sum, h) => sum + h.balance, 0)
  const supplyBase = live?.totalSupply > 0 ? live.totalSupply : holdersSum
  const top10Share = supplyBase
    ? (holders.slice(0, 10).reduce((s, h) => s + h.balance, 0) / supplyBase) * 100
    : 0

  if (!token) return null

  const isPage = variant === 'page'

  const body = (
    <div
      className={`trench-modal ${isPage ? 'is-page' : ''}`}
      onClick={(e) => e.stopPropagation()}
      role={isPage ? 'region' : 'dialog'}
      aria-modal={isPage ? undefined : 'true'}
      aria-label={`${live.name} detail`}
    >
        {/* A project's own banner when it has uploaded one; otherwise only the
            glow, never artwork made up on its behalf. */}
        <div className="tm-hero" aria-hidden="true" />
        <TokenBanner url={tokenBanner(pairs, address)} />

        {/* ---------------- Header ---------------- */}
        <header className="tm-head">
          <span className="tm-head-logo">
            <span className="tm-halo" aria-hidden="true" />
            <TrenchTokenLogo
              cid={live.imageCid}
              address={live.address}
              symbol={live.symbol}
              size={isPage ? 124 : 92}
              eager
            />
            <Glow tone={live.isLaunched ? 'green' : ''} />
          </span>

          <div className="tm-ident">
            <div className="tm-ident-top">
              <h2 className="tm-symbol">{live.symbol}</h2>
              <span className="tm-name truncate">{live.name}</span>
              {live.isLaunched ? (
                <span className="tm-badge is-grad">
                  <Rocket size={12} /> Graduated
                </span>
              ) : (
                <span className="tm-badge is-curve">
                  <Flame size={12} /> On the curve
                </span>
              )}
              {live.lockedLp && (
                <span className="tm-badge is-lock">
                  <Lock size={12} /> LP locked
                </span>
              )}
            </div>

            <div className="tm-ident-foot">
              <button
                type="button"
                className="tm-address font-mono"
                onClick={copyAddress}
                title="Copy contract address"
              >
                {formatAddress(live.address, 6, 6)}
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>

              {/* Route through to the standalone page. Sits with the identity
                  rather than in the footer, where it was a scroll away. */}
              {onOpenFullPage && !isPage && (
                <button
                  type="button"
                  className="tm-profile-btn"
                  onClick={() => onOpenFullPage(live)}
                >
                  <Maximize2 size={12} />
                  Token profile
                </button>
              )}
            </div>
          </div>

          <SocialLinks links={links} />

          <div className="tm-deal">
            <div className="tm-price-block">
              <RollingFigure className="tm-price" text={formatCryptoPrice(priceUsd)} value={priceUsd} />
              <div className="tm-price-foot">
                <span className="tm-price-pls">{formatPlsAxis(price)} PLS</span>
                {!market && changeWindows.map((w) => (
                  <ChangeChip key={w.label} label={w.label} value={w.value} />
                ))}
              </div>
            </div>

            <TokenActions
              token={live}
              isWatched={isWatched}
              onToggleWatch={onToggleWatch}
              onShare={() => setSharing(true)}
              onOutOfView={setActionsAway}
            />
          </div>

          {!isPage && (
            <button
              type="button"
              className="tm-close"
              onClick={onClose}
              aria-label="Close detail"
            >
              <X size={15} />
            </button>
          )}

          {live.description && (
            <div className="tm-description">
              <p className={longStory && !storyOpen ? 'is-short' : ''}>{live.description}</p>
              {longStory && (
                <button type="button" onClick={() => setStoryOpen((v) => !v)} aria-expanded={storyOpen}>
                  {storyOpen ? 'Show less' : 'Read more'}
                </button>
              )}
            </div>
          )}
        </header>

        {/* Where the current print sits between its all-time low and high. The
            curve only publishes a 5-minute change, so for most tokens this is
            the only momentum context that exists. */}
        {rangePos !== null && (
          <div className="tm-range">
            <span className="tm-range-cap">All-time low</span>
            <span className="tm-range-track">
              <span className="tm-range-fill" style={{ width: `${rangePos}%` }} />
              <span className="tm-range-marker" style={{ left: `${rangePos}%` }} />
            </span>
            <span className="tm-range-cap">All-time high</span>
          </div>
        )}

        {/* ---------------- Stat grid ---------------- */}
        <div className="tm-stats">
          <Stat lit label="Market cap" value={awaitingMarket ? '—' : formatUsd(marketCapUsd)} />
          <Stat label="Total volume" value={formatUsd(live.volumeUsd)} />
          {!market && live.isLaunched && live.liquidityUsd > 0 && (
            <Stat label="Liquidity" value={formatUsd(live.liquidityUsd)} />
          )}
          <Stat
            label="From high"
            value={formatPercent(fromAth) || '—'}
            tone={fromAth !== null && fromAth < 0 ? 'is-down' : ''}
          />
          <Stat
            label="From low"
            value={formatPercent(fromAtl) || '—'}
            tone={fromAtl !== null && fromAtl > 0 ? 'is-up' : ''}
          />
          <Stat label="Holders" value={holders.length ? holders.length.toLocaleString() : '—'} />
          <Stat
            label={live.isLaunched ? 'Launched' : 'Created'}
            value={formatTimeAgo(live.isLaunched ? live.launchedAt : live.createdAt)}
          />
        </div>

        {market && <TokenMarket market={market} />}

        {/* ---------------- Bonding progress ---------------- */}
        <div className={`tm-bond ${live.isLaunched ? 'is-done' : ''}`}>
          <div className="tm-bond-head">
            <span className="tm-bond-title">
              {live.isLaunched ? 'Bonding curve complete' : 'Bonding curve'}
            </span>
            {live.isLaunched
              ? <Rocket size={16} className="tm-bond-rocket" aria-hidden="true" />
              : <RollingFigure className="tm-bond-pct" text={`${progress.toFixed(2)}%`} />}
          </div>
          <div className="tm-bond-track">
            <div
              className="tm-bond-fill"
              style={{ width: live.isLaunched ? '100%' : `${progress > 0 ? Math.max(1, progress) : 0}%` }}
            />
          </div>
          <div className="tm-bond-foot">
            {live.isLaunched ? (
              <span>Graduated from the launchpad and trading on the open market</span>
            ) : (
              <>
                <span>{formatCompactCount(live.tokensSold)} sold</span>
                <span>{formatCompactCount(remaining)} left to graduate</span>
              </>
            )}
          </div>
        </div>

        {/* ---------------- Chart ---------------- */}
        <div className="tm-chart-block">
          {!embedUrl && (
          <div className="tm-chart-bar font-mono">
            <div
              className="tm-flow"
              title={`Buy ${formatCompactCount(flow.buy)} / Sell ${formatCompactCount(flow.sell)} PLS`}
            >
              <span className="tm-flow-label">FLOW</span>
              {flowTotal > 0 ? (
                <>
                  <span className="tm-flow-track">
                    <span className="tm-flow-buy" style={{ width: `${buyShare}%` }} />
                  </span>
                  <span className="tm-flow-pct">{buyShare.toFixed(0)}% buy</span>
                </>
              ) : (
                <span className="tm-flow-pct">no trades yet</span>
              )}
            </div>

            <div className="tm-chart-controls">
              <div className="tm-mode-toggle">
                <button
                  type="button"
                  className={`tm-mode ${chartMode === 'candles' ? 'active' : ''}`}
                  onClick={() => setChartMode('candles')}
                  title="Candlesticks"
                >
                  Candles
                </button>
                <button
                  type="button"
                  className={`tm-mode ${chartMode === 'line' ? 'active' : ''}`}
                  onClick={() => setChartMode('line')}
                  title="Filled line - reads better on thin trading"
                >
                  Line
                </button>
              </div>

            <div className="tm-intervals">
              {CANDLE_INTERVALS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`tm-interval ${candleInterval === opt.value ? 'active' : ''}`}
                  onClick={() => setCandleInterval(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            </div>
          </div>
          )}

          {embedUrl ? (
            <iframe
              /* Matches the screener's working embed: keyed so a token change
                 remounts it, eager because a lazy iframe below the fold never
                 initialises reliably, and the same allow-list. */
              key={embedPair}
              src={embedUrl}
              title={`${live.symbol} chart on DexScreener`}
              className="tm-chart-embed"
              allow="clipboard-write"
              loading="eager"
            />
          ) : (
            <>
              <div className="tm-chart" ref={containerRef} />

              {candlesLoading && !candles?.length && (
                <div className="tm-chart-state"><Waiting label="Loading candles" /></div>
              )}
              {!candlesLoading && candles?.length === 0 && (
                <div className="tm-chart-state"><Blank small icon={ChartCandlestick} title="No trades on this interval yet" /></div>
              )}
            </>
          )}
        </div>

        {/* Side by side on a wide page, stacked everywhere else. */}
        <div className="tm-pair">
        <TokenInsights token={live} holders={holders} trades={allTrades} />

        {/* ---------------- Trades / holders ---------------- */}
        <div className="tm-lower">
          <div className="tm-tabs font-mono">
            <button
              type="button"
              className={`tm-tab ${tab === 'trades' ? 'active' : ''}`}
              onClick={() => {
                markTradesKnown()
                setTab('trades')
              }}
            >
              Trades{txnData?.total ? ` (${formatCompactCount(txnData.total)})` : ''}
            </button>
            <button
              type="button"
              className={`tm-tab ${tab === 'holders' ? 'active' : ''}`}
              onClick={() => setTab('holders')}
            >
              Holders{holders.length ? ` (${holders.length})` : ''}
            </button>
            {tab === 'trades' && (
              <button
                type="button"
                className={`tm-whale ${whaleOnly ? 'active' : ''}`}
                onClick={() => {
                  markTradesKnown()
                  setWhaleOnly((v) => !v)
                }}
                title={`Show only trades of $${WHALE_FLOOR} or more`}
              >
                <Filter size={12} />
                Whales
              </button>
            )}

            {tab === 'holders' && supplyBase > 0 && (
              <span className="tm-tab-note font-mono">
                top 10 hold {top10Share.toFixed(1)}% of supply
              </span>
            )}
          </div>

          {tab === 'trades' && (
            <div className="tm-table-labels font-mono is-trades" aria-hidden="true">
              <span>Side</span>
              <span className="tcl-right">Value</span>
              <span className="tcl-right">Tokens</span>
              <span className="tcl-right">PLS</span>
              <span>Maker</span>
              <span className="tcl-right">Age</span>
            </div>
          )}
          {tab === 'holders' && (
            <div className="tm-table-labels font-mono is-holders" aria-hidden="true">
              <span>#</span>
              <span>Holder</span>
              <span className="tcl-right">Balance</span>
              <span className="tcl-right">Share</span>
            </div>
          )}

          <div className="tm-table-scroll">
            {tab === 'trades' &&
              trades.map((t, i) => (
                <a
                  key={tradeKey(t)}
                  href={explorerTxUrl(t.txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="See this trade on the block explorer"
                  className={`tm-trade font-mono ${t.type === 'buy' ? 'is-buy' : 'is-sell'} size-${sizeBand(t.usdValue)} ${newTrades.has(tradeKey(t)) ? 'is-new' : ''}`}
                  /* Same wash mechanism and ceiling as the screener's tape. */
                  style={{ '--wash': `${washWidth(t.usdValue)}%`, '--row': Math.min(i, 14) }}
                >
                  <span className="tm-trade-side">{t.type.toUpperCase()}</span>
                  <span className="tcl-right tm-trade-usd">{formatUsd(t.usdValue)}</span>
                  <span className="tcl-right tm-trade-fig">{formatCompactCount(t.tokenAmount)}</span>
                  <span className="tcl-right tm-trade-fig">{formatCompactCount(t.plsAmount)}</span>
                  <span className="tm-trade-maker truncate">
                    {t.username || formatAddress(t.userAddress)}
                  </span>
                  <span className="tcl-right tm-trade-age">{formatTimeAgo(t.timestamp)}</span>
                </a>
              ))}

            {tab === 'trades' && !trades.length && (
              <div className="trench-panel-state font-mono">
                <span>
                  {whaleOnly
                    ? `No trades of $${WHALE_FLOOR} or more in this window`
                    : 'No trades yet'}
                </span>
              </div>
            )}

            {tab === 'holders' &&
              holders.slice(0, 60).map((h, i) => {
                const share = supplyBase > 0 ? (h.balance / supplyBase) * 100 : 0
                return (
                  <div key={h.address} className="tm-holder font-mono">
                    <span className="tm-holder-rank">{i + 1}</span>
                    <a className="tm-wallet truncate" href={explorerAddressUrl(h.address)} target="_blank" rel="noopener noreferrer">
                      {h.username || formatAddress(h.address, 6, 4)}
                    </a>
                    <span className="tcl-right tm-dim">{formatCompactCount(h.balance)}</span>
                    <span className="tcl-right tm-holder-share">
                      <span
                        className="tm-holder-bar"
                        style={{ width: `${Math.min(100, share)}%` }}
                      />
                      {share.toFixed(2)}%
                    </span>
                  </div>
                )
              })}

            {tab === 'holders' && !holders.length && (
              <div className="trench-panel-state font-mono">
                <span>Holder data unavailable</span>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* ---------------- Footer ---------------- */}
        <footer className="tm-foot font-mono">
          {live.creatorAddress && (
            <span className="tm-creator">
              Deployer{' '}
              <a className="tm-creator-val tm-wallet" href={explorerAddressUrl(live.creatorAddress)} target="_blank" rel="noopener noreferrer">
                {live.creatorUsername || formatAddress(live.creatorAddress, 4, 4)}
              </a>
            </span>
          )}
          <div className="tm-links">
            <a
              href={`https://pump.tires/token/${encodeURIComponent(live.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tm-link"
            >
              pump.tires <ExternalLink size={9} />
            </a>
            <a
              href={`https://otter.pulsechain.com/address/${encodeURIComponent(live.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tm-link"
            >
              Explorer <ExternalLink size={9} />
            </a>
          </div>
        </footer>

        <TokenDock token={live} price={formatCryptoPrice(priceUsd)} value={priceUsd} shown={actionsAway} />

        {sharing && (
          <Suspense fallback={null}>
            <TokenShare
              token={live}
              ready={!awaitingMarket}
              priceUsd={priceUsd}
              marketCap={marketCapUsd}
              market={market}
              banner={tokenBanner(pairs, address)}
              holders={holders.length}
              seconds={candleInterval}
              onClose={() => setSharing(false)}
            />
          </Suspense>
        )}
    </div>
  )

  if (isPage) return body

  return (
    <div className="trench-modal-backdrop" onClick={onClose} role="presentation">
      {body}
    </div>
  )
}
