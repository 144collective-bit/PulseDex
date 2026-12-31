import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  ExternalLink,
  FoldHorizontal,
  Maximize2,
  Minimize2,
  RefreshCw,
  UnfoldHorizontal,
  Zap,
  ArrowLeftRight,
  Share2,
  CandlestickChart,
  AlertTriangle,
} from 'lucide-react'
import { buildPulseXSwapUrl } from '../utils/formatters'
import PairChart from './PairChart'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { slimHeaderHeight } from '../hooks/useSlimHeader'
import { loadWithRetry } from '../utils/lazyRetry'
import '../styles/dex.css'
import '../styles/chart-phone.css'

const PairShare = lazy(() => loadWithRetry(() => import('./share/PairShare')))

const CHART_HEIGHT_KEY = 'pulsedex_chart_height'
const MIN_CHART_HEIGHT = 260
const MAX_CHART_HEIGHT = 1400
const HEIGHT_STEP = 40

/**
 * How tall the chart can be with its panel filling the window under the page's
 * own bar. Null until asked for.
 */
function useFillHeight(on, wrapperRef, frameRef) {
  const [height, setHeight] = useState(null)
  useEffect(() => {
    if (!on) return undefined
    const measure = () => {
      if (!wrapperRef.current || !frameRef.current) return
      // Slim, because bringing the chart up to it scrolls the page.
      const bar = slimHeaderHeight()
      const around = wrapperRef.current.offsetHeight - frameRef.current.offsetHeight
      setHeight(Math.max(420, window.innerHeight - bar - around - 2 * FILL_GAP))
      wrapperRef.current.style.scrollMarginTop = `${bar + FILL_GAP}px`
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [on, wrapperRef, frameRef])
  return on ? height : null
}
/** Left above and below it. */
const FILL_GAP = 10

export default function TradingChart({ pair, pairAddress, focused = false, onToggleFocus }) {
  const chartWrapperRef = useRef(null)
  const frameRef = useRef(null)
  const dragRef = useRef(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [keyCounter, setKeyCounter] = useState(0)
  const [isReloading, setIsReloading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [isResizing, setIsResizing] = useState(false)

  /*
   * Which chart to show. Ours by default: the DexScreener embed renders fine
   * as a top-level page but hangs on "Loading pair…" inside a cross-origin
   * frame, whatever permissions the frame is given, because its chart needs
   * storage the browser partitions away from third-party frames. The embed
   * stays available for anyone who prefers it, but it cannot be the thing the
   * page depends on.
   */
  const [source, setSource] = useState('native')

  /*
   * Whether the fallback below has already fired for this pair.
   *
   * Once only: if the embed also fails to render there is nothing to be gained
   * by bouncing between two blank charts, and a reader who switches back
   * deliberately should stay switched back.
   */
  const [autoSwitched, setAutoSwitched] = useState(false)

  // null = follow the responsive default height from CSS
  const [chartHeight, setChartHeight] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(CHART_HEIGHT_KEY))
      return saved >= MIN_CHART_HEIGHT && saved <= MAX_CHART_HEIGHT ? saved : null
    } catch {
      return null
    }
  })

  /*
   * With both side panels closed the chart takes the height of the window too.
   * A height dragged out there is for there: it goes when focus does, and the
   * one saved for the ordinary layout is left alone.
   */
  const fillHeight = useFillHeight(focused, chartWrapperRef, frameRef)
  const [focusHeight, setFocusHeight] = useState(null)
  const [wasFocused, setWasFocused] = useState(focused)
  if (focused !== wasFocused) {
    setWasFocused(focused)
    setFocusHeight(null)
  }
  const height = focused ? focusHeight ?? fillHeight : chartHeight
  const changeHeight = focused ? setFocusHeight : setChartHeight

  /*
   * Brought up to fill the window as it is focused, but not on arriving so.
   * It waits for the new height: before that the page can be too short to
   * scroll the chart all the way up.
   */
  const shownFocusedRef = useRef(focused)
  useEffect(() => {
    if (!focused) shownFocusedRef.current = false
    if (!focused || fillHeight === null || shownFocusedRef.current) return
    shownFocusedRef.current = true
    chartWrapperRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [focused, fillHeight])

  const clampHeight = (h) => Math.min(MAX_CHART_HEIGHT, Math.max(MIN_CHART_HEIGHT, Math.round(h)))

  const persistHeight = (h) => {
    if (focused) return
    try {
      localStorage.setItem(CHART_HEIGHT_KEY, String(h))
    } catch {
      // Storage unavailable (private mode) — the height still applies for this session.
    }
  }

  const startResize = (e) => {
    if (isFullscreen || !frameRef.current) return
    e.preventDefault()
    dragRef.current = { startY: e.clientY, startHeight: frameRef.current.offsetHeight }
    setIsResizing(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onResizeMove = (e) => {
    if (!dragRef.current) return
    const { startY, startHeight } = dragRef.current
    changeHeight(clampHeight(startHeight + (e.clientY - startY)))
  }

  const endResize = (e) => {
    if (!dragRef.current) return
    dragRef.current = null
    setIsResizing(false)
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (frameRef.current) persistHeight(frameRef.current.offsetHeight)
  }

  // Keyboard resizing so the handle is usable without a pointer
  const onHandleKeyDown = (e) => {
    if (!frameRef.current) return
    const current = frameRef.current.offsetHeight
    let next = null
    if (e.key === 'ArrowUp') next = clampHeight(current - HEIGHT_STEP)
    else if (e.key === 'ArrowDown') next = clampHeight(current + HEIGHT_STEP)
    else if (e.key === 'Home') next = MIN_CHART_HEIGHT
    else if (e.key === 'End') next = MAX_CHART_HEIGHT
    if (next === null) return
    e.preventDefault()
    changeHeight(next)
    persistHeight(next)
  }

  // Double-click the handle to return to the responsive default
  const resetHeight = () => {
    changeHeight(null)
    if (focused) return
    try {
      localStorage.removeItem(CHART_HEIGHT_KEY)
    } catch {
      // Nothing to clear if storage is unavailable.
    }
  }

  const activePairAddress =
    pairAddress || pair?.pairAddress || '0x1b45b9148791d3a104184Cd5DFE5CE57193a3ee9'
  // A new pair deserves a fresh attempt at our own chart.
  useEffect(() => {
    setAutoSwitched(false)
    setSource('native')
  }, [pairAddress, pair?.pairAddress])

  const baseSymbol = pair?.baseToken?.symbol || 'TOKEN'
  /*
   * Which token the series should price.
   *
   * The two APIs do not agree on which side of a pool is the base. DexScreener
   * calls the pinned PLS pool WPLS/DAI; GeckoTerminal, which serves the chart,
   * calls the same pool DAI/WPLS - so the chart plotted DAI at about $1.00
   * under a WPLS heading, beside a price that said $0.0000113. Naming the
   * token settles it, and the chart then always plots whatever the header says
   * it is showing.
   */
  const baseTokenAddress = pair?.baseToken?.address || null
  const quoteSymbol = pair?.quoteToken?.symbol || 'PLS'

  // Official DexScreener Real-Time Live Embed URL for PulseChain (Sound Muted)
  /**
   * Fall back to the embed when our own chart comes up empty.
   *
   * The data behind the live chart is rate limited by address, and it signals
   * a limit by dropping its CORS header rather than returning a status - so
   * from here it is indistinguishable from being offline. Rather than leave
   * the reader looking at an error, the embed gets a turn.
   *
   * It is not a guaranteed rescue: DexScreener's embed needs storage the
   * browser partitions away from third-party frames, and in many browsers it
   * hangs on its own loading state. Hence the notice, and the way back.
   */
  const handleDataError = useCallback(() => {
    setAutoSwitched((already) => {
      if (already) return already
      setSource('embed')
      return true
    })
  }, [])

  const embedUrl = `https://dexscreener.com/pulsechain/${activePairAddress}?embed=1&theme=dark&trades=0&info=0&sound=0`
  const swapUrl = buildPulseXSwapUrl(pair?.quoteToken?.address, pair?.baseToken?.address)

  /*
   * Fullscreen, with or without the browser's help.
   *
   * iPhones have no fullscreen for anything but video, so there the class
   * alone fills the page. Where the browser does take part it can also leave
   * by itself - Escape, or the back gesture - and the class has to follow.
   */
  const toggleFullscreen = () => {
    if (isFullscreen) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      setIsFullscreen(false)
      return
    }
    // A refusal is fine: the class below fills the page without it.
    chartWrapperRef.current?.requestFullscreen?.()?.catch(() => {})
    setIsFullscreen(true)
  }

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const reloadChart = () => {
    setIsReloading(true)
    setKeyCounter((prev) => prev + 1)
    setTimeout(() => setIsReloading(false), 600)
  }

  /* A phone has no row to spare for the header: its controls go to our chart's
     own bar. The embed has no such bar, so with that one the header stays. */
  const isPhone = useMediaQuery('(max-width: 768px)')
  const inBar = isPhone && source === 'native'
  const dexUrl = `https://dexscreener.com/pulsechain/${activePairAddress}`
  const phoneActions = inBar
    ? {
        swapUrl: pair?.baseToken?.address ? swapUrl : null,
        isFullscreen,
        onFullscreen: toggleFullscreen,
        onShare: pair ? () => setSharing(true) : null,
        onEmbed: () => setSource('embed'),
        dexUrl,
      }
    : null

  return (
    <div
      className={`trading-chart-wrapper glass-panel ${isFullscreen ? 'fullscreen-chart' : ''} ${isResizing ? 'is-resizing' : ''}`}
      ref={chartWrapperRef}
      style={height ? { '--chart-h': `${height}px` } : undefined}
    >
      {/* Pro Chart Top Header */}
      {!inBar && <div className="chart-header">
        <div className="chart-header-left">
          {/* Real-Time DexScreener Engine Indicator */}
          <div className="dex-chart-engine-badge font-mono">
            <Zap size={13} className="text-pulse-green" />
            {/* Names whichever chart is actually on screen. Left as
                "DEXSCREENER CHART" it labelled our own chart as someone
                else's. */}
            <span className="font-bold text-pulse-green">
              {source === 'native' ? 'LIVE CHART' : 'DEXSCREENER CHART'}
            </span>
          </div>

          <div className="chart-v-sep"></div>

          <div className="chart-source-toggle font-mono" role="group" aria-label="Chart source">
            <button
              type="button"
              className={`chart-source-btn ${source === 'native' ? 'active' : ''}`}
              onClick={() => setSource('native')}
            >
              PulseDex
            </button>
            <button
              type="button"
              className={`chart-source-btn ${source === 'embed' ? 'active' : ''}`}
              onClick={() => setSource('embed')}
              title="DexScreener's own embed. It does not render in every browser."
            >
              DexScreener
            </button>
          </div>

          {/* Clean Live Status Indicator */}
          <div className="chart-live-status font-mono">
            <span className="live-dot"></span>
            <span className="chart-live-text">LIVE</span>
          </div>

          {pair && (
            <div className="chart-pair-chip font-mono">
              <span className="chart-pair-sym">{baseSymbol}/{quoteSymbol}</span>
              <span className="chart-dex-name">{pair.dexId?.toUpperCase() || 'PULSEX'}</span>
            </div>
          )}
        </div>

        {/* Header Right: Controls & Direct Link */}
        <div className="chart-header-right font-mono">
          {/* The embed's only: this remounts the iframe, and did nothing to
              our own chart, which has a refresh in its own bar. */}
          {source === 'embed' && (
            <button
              className={`btn-icon chart-reload-btn ${isReloading ? 'is-loading' : ''}`}
              onClick={reloadChart}
              title="Reload DexScreener chart"
              aria-label="Reload DexScreener chart"
            >
              <RefreshCw size={13} className={isReloading ? 'animate-spin' : ''} />
              <span className="btn-icon-label">Reload</span>
            </button>
          )}

          <button
            className="btn-icon chart-share-btn"
            onClick={() => setSharing(true)}
            disabled={!pair}
            title="Share this chart as an image"
            aria-label="Share this chart as an image"
            aria-haspopup="dialog"
          >
            <Share2 size={13} />
            <span className="btn-icon-label">Share</span>
          </button>

          {pair?.baseToken?.address && (
            <a
              href={swapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-icon text-pulse-green chart-trade-btn"
              title="Trade on PulseX"
            >
              <ArrowLeftRight size={13} />
              <span className="btn-icon-label">Trade</span>
            </a>
          )}

          {/*
            Switches the chart in place rather than sending the reader away.
            The link out survives as the icon beside it, because that is the
            path that always works when the embed will not render.
          */}
          <button
            type="button"
            className={`btn-icon chart-switch-btn ${source === 'embed' ? 'text-pulse-cyan is-active' : ''}`}
            onClick={() => setSource(source === 'embed' ? 'native' : 'embed')}
            aria-pressed={source === 'embed'}
            title={
              source === 'embed'
                ? 'Showing the DexScreener chart — switch back to the live chart'
                : "Show DexScreener's chart here instead"
            }
          >
            <CandlestickChart size={13} />
            <span className="btn-icon-label">
              {source === 'embed' ? 'Live chart' : 'DexScreener'}
            </span>
          </button>

          <a
            href={dexUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`btn-icon chart-out-btn ${source === 'embed' ? '' : 'is-native'}`}
            title="Open this pair on DexScreener in a new tab"
            aria-label="Open on DexScreener"
          >
            <ExternalLink size={13} />
          </a>

          {onToggleFocus && !isFullscreen && (
            <button
              type="button"
              className={`btn-icon chart-focus-btn ${focused ? 'is-active' : ''}`}
              onClick={onToggleFocus}
              aria-pressed={focused}
              aria-label="Focus the chart"
              title={focused ? 'Bring the side panels back ( \\ )' : 'Close both side panels ( \\ )'}
            >
              {focused ? <FoldHorizontal size={13} /> : <UnfoldHorizontal size={13} />}
              <span className="btn-icon-label">Focus</span>
            </button>
          )}

          <button
            className="btn-icon ml-1"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Chart'}
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen chart'}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>}

      {/*
        Says why the chart changed under the reader.
        A silent swap to a different provider's chart is the kind of thing that
        reads as a bug.
      */}
      {autoSwitched && source === 'embed' && (
        <div className="chart-fallback-note font-mono">
          <AlertTriangle size={12} />
          <span>
            Live chart data is rate limited — showing DexScreener&apos;s chart instead.
          </span>
          <button type="button" className="chart-fallback-back" onClick={() => setSource('native')}>
            Try the live chart
          </button>
        </div>
      )}

      <div className="chart-iframe-container" ref={frameRef}>
        {source === 'native' ? (
          <PairChart
            key={activePairAddress}
            pairAddress={activePairAddress}
            tokenAddress={baseTokenAddress}
            baseSymbol={baseSymbol}
            quoteSymbol={quoteSymbol}
            pair={pair}
            height="100%"
            onDataError={handleDataError}
            phoneActions={phoneActions}
          />
        ) : (
          <iframe
            key={`${activePairAddress}-${keyCounter}`}
            src={embedUrl}
            title="DexScreener Real-Time Live Chart"
            className="dexscreener-iframe"
            allow="clipboard-write"
            loading="eager"
          ></iframe>
        )}
      </div>

      {/* Drag to resize the chart; the panels below take up the slack. */}
      {!isFullscreen && (
        <div
          className="chart-resize-handle"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize chart height"
          tabIndex={0}
          onPointerDown={startResize}
          onPointerMove={onResizeMove}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onKeyDown={onHandleKeyDown}
          onDoubleClick={resetHeight}
          title="Drag to resize · double-click to reset"
        >
          <span className="chart-resize-grip" aria-hidden="true" />
        </div>
      )}

      {sharing && (
        <Suspense fallback={null}>
          <PairShare pair={pair} onClose={() => setSharing(false)} />
        </Suspense>
      )}
    </div>
  )
}
