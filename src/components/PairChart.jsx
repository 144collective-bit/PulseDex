import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createChart, CrosshairMode } from 'lightweight-charts'
import {
  AlertTriangle, Bell, ChartCandlestick, ChevronDown, ChevronsRight, CircleDot, Droplets, PencilRuler, RefreshCw, X,
} from 'lucide-react'
import { Blank, Waiting } from './States'
import { getPoolCandles, CHART_INTERVALS, INTERVAL_SECONDS } from '../services/geckoterminal'
import { usePoolDepth } from '../services/poolDepth'
import { useSwapHistory } from '../services/poolSwaps'
import { legendForCandle, activeCandle, formatVolume, DIRECTION } from '../utils/chartLegend'
import { TOOLS, barStep } from '../utils/chartDrawings'
import { barScale } from '../utils/chartScale'
import { formatPrice, formatCap, formatDuration, axisTime, crosshairTime } from '../utils/chartFormat'
import { tradeMarks, LARGE_TRADE_USD } from '../utils/chartTrades'
import { depthTo } from '../utils/liquidityDepth'
import { formatUsd } from '../utils/formatters'
import { useOnchainCandles } from '../hooks/useOnchainCandles'
import ChartLayoutMenu from './ChartLayoutMenu'
import { useChartSettings } from '../hooks/useChartSettings'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { OVERLAYS, PANES, extraPaneHeight, studyColors } from '../config/chartTools'
import { useTokenSupply } from '../hooks/useTokenSupply'
import { useChartDrawings, attachDrawingHandlers } from '../hooks/useChartDrawings'
import ChartToolbar, { AverageLength, IndicatorMenu, StudyParams, ToolMenu } from './ChartToolbar'
import ChartDrawingTools from './ChartDrawingTools'
import { SelectionBar } from './chart/DrawingStyle'
import ToolIcon from './chart/ToolIcons'
import PhoneActions from './chart/PhoneActions'
import StudyChip from './chart/StudyChip'
import StudyColors from './chart/StudyColors'
import PriceAlertPanel from './PriceAlertPanel'
import { createDrawingPrimitive, makeProjector, priceView } from './chart/drawingPrimitive'
import { createLayersPrimitive } from './chart/layersPrimitive'
import { buildStudies, feedStudies, hideStudies, readStudies, removeStudies, sidesOf } from './chart/studies'
import { vwapAnchor } from '../utils/indicators'
import { studyState } from '../utils/studyState'
import { chartLogo } from '../utils/homeMarket'
import '../styles/chart-pro.css'
import '../styles/chart-tools.css'
import '../styles/chart-studies.css'

/** Narrower than this, the selection's bar sits along the bottom instead. */
const ROOM_FOR_BAR = 560

/** From this many over the candles, their readouts can be folded away. */
const FOLD_FROM = 3

/** Set the bar beside the drawing it belongs to, above it where there is room. */
function placeBar(bar, points, { width, height, top }) {
  if (!points.length || width < ROOM_FOR_BAR) {
    bar.style.translate = ''
    bar.classList.remove('is-placed')
    return
  }
  const held = (v, max) => Math.min(max, Math.max(0, v))
  const xs = points.map((p) => held(p.x, width))
  const ys = points.map((p) => held(p.y, height))
  const [w, h] = [bar.offsetWidth, bar.offsetHeight]
  const x = Math.max(8, Math.min(width - w - 8, (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2))
  const above = Math.min(...ys) - h - 16
  const y = above >= top ? above : Math.min(height - h - 8, Math.max(...ys) + 16)
  bar.style.translate = `${Math.round(x)}px ${Math.round(y)}px`
  bar.classList.add('is-placed')
}

/**
 * The pair chart, drawn from pool data.
 *
 * Replaces the DexScreener iframe as the default view. That embed renders fine
 * as a top-level page but hangs inside a cross-origin frame - re-tested and
 * still hanging - so the chart that shipped could silently show nothing at
 * all, which is the one thing a chart must not do.
 *
 * Series are managed in two effects rather than one. The first owns which
 * series exist and rebuilds them when the reader changes a setting; the second
 * only feeds them data. Kept together, every thirty-second refresh would tear
 * down and rebuild every study, losing the reader's zoom each time.
 */
export default function PairChart({
  pairAddress,
  tokenAddress,
  baseSymbol,
  quoteSymbol,
  pair = null,
  height = 460,
  onDataError,
  // On a phone, what the header would have held: see PhoneActions.
  phoneActions = null,
}) {
  const emblem = chartLogo(tokenAddress, pair?.info?.imageUrl)
  const containerRef = useRef(null)
  const readoutRef = useRef(null)
  const barRef = useRef(null)
  const liveRef = useRef(null)
  const chartRef = useRef(null)
  const seriesRef = useRef({ price: null, overlays: [], panes: [] })

  /** Set the instant teardown begins, before the chart is actually removed. */
  const disposedRef = useRef(false)

  const {
    settings, update, toggleMa, replaceMa, toggleHidden, togglePane, setParams, setColor, reset, layouts, layoutId, layoutActions, mainSettings,
  } = useChartSettings()
  const { interval } = settings
  const barSeconds = INTERVAL_SECONDS[interval]
  // The candle under the crosshair. Null means the pointer is off the chart,
  // which the readout treats as "the latest" rather than as nothing.
  const [hoveredTime, setHoveredTime] = useState(null)
  // The height the pointer is at, for the liquidity readout.
  const [hoveredY, setHoveredY] = useState(null)
  // Phones keep the drawing tools folded away until they are asked for.
  const [toolsOpen, setToolsOpen] = useState(false)
  const [atLatest, setAtLatest] = useState(true)
  // Every study's figures per bar, and where each pane starts, for the readouts.
  const [readings, setReadings] = useState([])
  const [paneTops, setPaneTops] = useState([])
  // The volume profile of what is on screen, as it was last painted.
  const [profile, setProfile] = useState(null)

  /*
   * The experiment: candles from the pool's Swap events.
   *
   * Off unless FEATURES.onchainCandles is on, and it stands in for the
   * aggregator's series rather than merging with it - the two are in different
   * units. This one is quoted in the pool's quote token, straight from what the
   * swaps say; the aggregator quotes USD. Laid over one another they would put
   * a five-order-of-magnitude cliff in the middle of the chart.
   *
   * Only offered on the short intervals. A day candle needs weeks of blocks,
   * and a log query that wide is refused by every public node worth using.
   */
  const onchainSeconds = { '1m': 60, '5m': 300, '15m': 900 }[interval] ?? null
  const onchain = useOnchainCandles({
    pair: pairAddress,
    intervalSeconds: onchainSeconds ?? 60,
    // A window sized to fill the visible chart without a wide log query.
    seconds: (onchainSeconds ?? 60) * 120,
    enabled: Boolean(onchainSeconds),
  })
  const draw = useChartDrawings(pairAddress, layoutId)
  const { alerts, add: addAlert } = usePriceAlerts(pairAddress)
  const supply = useTokenSupply(tokenAddress, pair)

  /*
   * What the drawing layer reads, held in a ref.
   *
   * The primitive is attached to the chart and outlives React's renders; if it
   * closed over state it would need detaching and reattaching on every pointer
   * move during a drag. Instead the ref is updated and the layer is asked to
   * repaint.
   */
  const drawStateRef = useRef({ drawings: [], draft: null, selectedId: null, candles: [], scale: 1, format: formatPrice })
  const primitiveRef = useRef(null)
  const layerStateRef = useRef({ candles: [], scale: 1 })
  const layersRef = useRef(null)
  // What the axis prints with. A ref because the series hold the function.
  const formatRef = useRef(formatPrice)
  const dailyRef = useRef(false)

  /*
   * A live view of the drawing state for the pointer handlers.
   *
   * They are attached once per chart rather than per render, so they cannot
   * close over the values directly - this ref is what keeps them current.
   */
  const drawApiRef = useRef({ state: {}, actions: {} })
  drawApiRef.current = {
    state: {
      tool: draw.tool,
      draft: draw.draft,
      style: draw.style,
      magnet: draw.magnet,
      drawings: draw.drawings,
      hidden: draw.hidden,
    },
    actions: {
      commit: draw.commit,
      setDraft: draw.setDraft,
      setTool: draw.setTool,
      setSelectedId: draw.setSelectedId,
      checkpoint: draw.checkpoint,
      placeAlert: (price) =>
        addAlert({
          pairAddress,
          symbol: baseSymbol,
          price,
          now: drawStateRef.current.candles.at(-1)?.close,
        }),
    },
  }

  /*
   * Bumped whenever the series are rebuilt, so the data effect knows to feed
   * the new ones. Without it, a settings change would create empty series and
   * nothing would draw until the next poll.
   */
  const [seriesVersion, setSeriesVersion] = useState(0)
  // Which history is on screen, and the stretch of it to go back to.
  const viewRef = useRef({ key: null, range: null })

  /*
   * Whether the container has real dimensions yet.
   *
   * The screener mounts this inside a sub-tab that starts `display: none`, so
   * the box is 0x0 at mount. A chart built at that size stayed at the
   * library's 300x150 default and never recovered when the tab was opened -
   * resizing it afterwards did not repaint it. So it is not built until there
   * is something to build it into.
   */
  const [measured, setMeasured] = useState(false)

  const { data: history, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['poolCandles', pairAddress?.toLowerCase(), tokenAddress?.toLowerCase(), interval],
    queryFn: () => getPoolCandles(pairAddress, interval, { tokenAddress }),
    enabled: Boolean(pairAddress),
    staleTime: 30_000,
    refetchInterval: 60_000,
    // Usually a rate limit, which passes in seconds. Asking again at once
    // only spent the second try inside the same limit.
    retry: 2,
    retryDelay: (attempt) => 2000 * (attempt + 1),
  })

  /*
   * Measure once, synchronously, before paint.
   *
   * The frame loop below cannot be the only way this happens. Animation frames
   * do not run in a background tab or a hidden pane, so a chart opened while
   * the tab was not in front waited for focus before it built at all - it sat
   * as an empty box with no spinner and no error, because as far as the
   * component was concerned it had simply never been measured. When the
   * container already has a size there is nothing to wait for.
   */
  useLayoutEffect(() => {
    const el = containerRef.current
    if (el && el.clientWidth > 0 && el.clientHeight > 0) setMeasured(true)
  }, [])

  /**
   * Then watch for changes on an animation frame.
   *
   * ResizeObserver was the obvious tool and proved unreliable here: for an
   * element inside a `display: none` sub-tab it did not deliver even the
   * initial callback, so the chart was either never built or built at the
   * library's default size and left drawing nothing at full width. A frame
   * loop cannot miss the transition, costs two integer comparisons, and stops
   * as soon as the component unmounts.
   */
  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined

    let raf = 0
    let lastW = 0
    let lastH = 0
    let room = { series: null, width: 0, top: 0 }

    const tick = () => {
      const w = el.clientWidth
      const h = el.clientHeight

      if (w > 0 && h > 0 && (w !== lastW || h !== lastH)) {
        lastW = w
        lastH = h
        setMeasured(true)

        /*
         * Resizing a disposed chart throws from inside the library, and the
         * ref alone does not prove the chart is alive: it is nulled in a
         * cleanup that runs after `remove()`, leaving a window in which the
         * ref still points at a dead object.
         */
        if (!disposedRef.current) chartRef.current?.resize(w, h)
      }

      // Panes move when a study is added and when their edges are dragged, and
      // the library announces neither.
      if (!disposedRef.current && chartRef.current) {
        let top = 0
        const tops = chartRef.current.panes().map((pane) => {
          const at = top
          top += pane.getHeight() + 1
          return at
        })
        setPaneTops((prev) => (prev.join() === tops.join() ? prev : tops))

        /*
         * Keep the candles clear of the readouts above them.
         *
         * Only ever more room until the studies or the width change: the
         * figures alter in length as the pointer moves, and a scale that
         * followed them would have the whole chart breathing. Nor for a
         * readout held open, which is only taller for the moment.
         */
        const { price } = seriesRef.current
        const tall = (readoutRef.current?.offsetHeight || 0) + 16
        const need = Math.min(0.42, Math.max(0.18, tall / (tops[1] ?? h)))
        const fold = readoutRef.current?.dataset.folded
        const fresh = room.series !== price || room.width !== w || room.fold !== fold
        if (price && h > 0 && (fresh || (need > room.top + 0.01 && !readoutRef.current?.querySelector('.is-open')))) {
          room = { series: price, width: w, fold, top: need }
          chartRef.current.priceScale('right').applyOptions({ scaleMargins: { top: need, bottom: 0.08 } })
        }

        /*
         * What floats over the plot follows it from here.
         *
         * The scales move while panning, zooming and easing to a new range, and
         * only some of that is announced. These set a style and nothing else.
         */
        setProfile(layersRef.current?.profile() ?? null)
        if (price && w > 0) {
          const timeScale = chartRef.current.timeScale()
          const plot = { width: timeScale.width(), height: tops[1] ? tops[1] - 1 : chartRef.current.panes()[0].getHeight() }
          const { drawings, selectedId, candles: all, scale: by } = drawStateRef.current

          const last = layerStateRef.current.candles.at(-1)
          const bars = barScale(timeScale)
          const dot = liveRef.current
          if (dot && last && bars) {
            const x = bars.xAt(layerStateRef.current.candles.length - 1)
            const y = price.priceToCoordinate(last.close)
            // Out of the way of a drawing's card, which is there to be read.
            const seen = y !== null && x > 0 && x < plot.width && y > 0 && y < plot.height && !primitiveRef.current?.covers(x, y)
            dot.style.opacity = seen ? 1 : 0
            if (seen) dot.style.translate = `${x}px ${y}px`
          }

          const held = barRef.current && drawings.find((d) => d.id === selectedId)
          if (held) {
            const project = makeProjector({ chart: chartRef.current, series: priceView(price, by), candles: all })
            placeBar(barRef.current, held.points.map(project).filter(Boolean), { ...plot, top: tall - 8 })
          }
        }
      }

      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // Build the chart once the container is real. Series are added separately.
  useEffect(() => {
    const el = containerRef.current
    if (!el || !measured) return undefined

    disposedRef.current = false

    const chart = createChart(el, {
      width: Math.max(el.clientWidth, 1),
      height: Math.max(el.clientHeight, 1),
      layout: {
        background: { color: 'transparent' },
        textColor: '#94a3b8',
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        panes: { separatorColor: 'rgba(255,255,255,0.08)' },
      },
      grid: {
        vertLines: { color: 'rgba(140,175,225,0.045)' },
        horzLines: { color: 'rgba(140,175,225,0.06)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        // The top is where the readouts sit.
        scaleMargins: { top: 0.18, bottom: 0.08 },
      },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.08)',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        // A real width per bar rather than squeezing the whole range in.
        barSpacing: 9,
        // Fine enough to fit the whole history on one screen.
        minBarSpacing: 0.6,
        // Room for a date and an hour together.
        tickMarkMaxCharacterLength: 12,
        tickMarkFormatter: (time, kind) => axisTime(time, kind, dailyRef.current),
      },
      crosshair: {
        /*
         * Follows the cursor, and only snaps when the magnet is on.
         *
         * This was set to Magnet - which is also the library's own default, so
         * it would have been wrong even left unset. The crosshair jumped to the
         * nearest candle whatever the pointer was doing, which makes reading a
         * price between bars impossible and fights every drawing placed at a
         * free position. The magnet button now drives it, below.
         */
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(148,190,230,0.45)', width: 1, style: 3, labelBackgroundColor: '#24324a' },
        horzLine: { color: 'rgba(148,190,230,0.45)', width: 1, style: 3, labelBackgroundColor: '#24324a' },
      },
      // No price formatter here: one set on the chart overrides every series'
      // own, which is how RSI and volume came to be printed as prices.
      localization: { timeFormatter: (time) => crosshairTime(time, dailyRef.current) },
    })

    chartRef.current = chart

    /*
     * Track which candle the pointer is over, for the readout.
     *
     * `param.time` is absent whenever the crosshair leaves the data - off the
     * plot, or past the last bar - and that is reported as null rather than
     * held at the last value, so the readout falls back to the latest candle
     * instead of freezing on whatever was under the cursor when it left.
     */
    const onCrosshair = (param) => {
      if (disposedRef.current) return
      setHoveredTime(param?.time ?? null)
      setHoveredY(param?.point && !param.paneIndex ? param.point.y : null)
      if (!param?.point) primitiveRef.current?.hover(null)
    }
    chart.subscribeCrosshairMove(onCrosshair)

    const onRange = () => {
      if (!disposedRef.current) setAtLatest(chart.timeScale().scrollPosition() > -3)
    }
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange)

    return () => {
      // Flagged before the removal, not after, so nothing can reach a chart
      // that is mid-teardown.
      disposedRef.current = true
      chart.unsubscribeCrosshairMove(onCrosshair)
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange)
      chartRef.current = null
      seriesRef.current = { price: null, overlays: [], panes: [] }

      /*
       * Disposed on the next frame, not this one.
       *
       * `resize()` does not repaint; it marks the chart invalid and schedules
       * the work on an animation frame of the library's own. The measuring
       * loop above calls it from a frame callback, so any frame in which the
       * size changed ends with a paint already queued - and removing the chart
       * before that paint runs left the library drawing into an object it had
       * just disposed:
       *
       *   Object is disposed
       *     at e.resizeCanvasElement (lightweight-charts...)
       *
       * Uncaught, from a frame callback, so no boundary could catch it, and it
       * fired every single time somebody left the Screener or switched pair.
       *
       * Frame callbacks run in the order they were registered, so the paint
       * the library queued first still finds a live chart, and this runs after
       * it. `disposedRef` is already set, so the loop issues no further
       * resizes in the meantime.
       */
      requestAnimationFrame(() => chart.remove())
    }
  }, [measured])

  // Derived rather than stored: the readout is a view of the candles, and
  // keeping a second copy in state is how the two drift apart.
  /*
   * Whichever series is in play. The on-chain one only wins when it is switched
   * on and actually returned something, so a failed or empty read falls back to
   * the chart that was already being drawn rather than to an empty frame.
   */
  const usingOnchain = onchain.enabled && onchain.candles.length > 0
  const candles = usingOnchain ? onchain.candles : history

  /*
   * On-chain candles are quoted in the pool's quote token, so the readout is
   * told which - printing a dollar sign over a figure that is 0.8372 WPLS
   * would state a price a hundred thousand times what was paid.
   */
  /*
   * Market cap is the price times the supply, so the whole chart is scaled.
   *
   * Everything downstream reads `shown`; drawings, alerts and liquidity stay in
   * price and are scaled as they are painted.
   */
  const asCap = settings.unit === 'cap' && Boolean(supply) && !usingOnchain
  const scale = asCap ? supply.supply : 1
  const format = asCap ? formatCap : formatPrice

  const shown = useMemo(() => {
    if (!candles || scale === 1) return candles
    return candles.map((c) => ({
      ...c,
      open: c.open * scale,
      high: c.high * scale,
      low: c.low * scale,
      close: c.close * scale,
    }))
  }, [candles, scale])

  const active = activeCandle(shown, hoveredTime)
  const studies = active ? readStudies(readings, active) : []
  if (active && settings.profile && (profile || settings.hidden.includes('profile'))) {
    const inks = studyColors('profile', settings)
    const state = profile && studyState('profile', [{ value: profile.busiest }], active.close)
    const row = (label, value, color, minor = false) => ({ label, text: format(value), color, minor })
    studies.push({
      id: 'profile',
      kind: 'profile',
      pane: 0,
      label: 'Volume profile',
      color: inks.line,
      state: state && { ...state, color: sidesOf('profile', settings)[state.tone] },
      values: profile ? [
        row('Most traded', profile.busiest, inks.line),
        row('Value high', profile.high, inks.value, true),
        row('Value low', profile.low, inks.value, true),
      ] : [],
    })
  }
  const onCandles = studies.filter((s) => s.pane === 0)
  const folded = settings.folded && onCandles.length >= FOLD_FROM
  const session = vwapAnchor(interval, settings.params.vwap.anchor)
  const candleColors = studyColors('candles', settings)
  const legend = legendForCandle(active, {
    quote: usingOnchain ? quoteSymbol : null,
    format: asCap ? (v) => `$${formatCap(v)}` : null,
  })

  /** A study's readout, with the same controls it has in the menu. */
  const chipFor = (s) => {
    const spec = [...OVERLAYS, ...PANES].find((o) => o.id === s.id)
    const remove = () => {
      if (s.period) toggleMa(s.kind, s.period)
      else if (s.pane > 0) togglePane(s.id)
      else update({ [s.id]: false })
    }
    return (
      <StudyChip
        key={s.id}
        study={s}
        hidden={settings.hidden.includes(s.id)}
        note={s.partial ? `part ${session}` : null}
        onHide={() => toggleHidden(s.id)}
        onRemove={remove}
      >
        {s.period ? (
          <AverageLength period={s.period} taken={settings[s.kind]} onChange={(to) => replaceMa(s.kind, s.period, to)} />
        ) : (
          <StudyParams study={spec} settings={settings} onSetParams={setParams} />
        )}
        <StudyColors id={s.id} settings={settings} onSetColor={setColor} />
      </StudyChip>
    )
  }

  const wantsDepth = settings.liquidity && !usingOnchain
  const depth = usePoolDepth(tokenAddress, wantsDepth)
  const lastPrice = candles?.at(-1)?.close ?? null

  const wantsTrades = settings.trades && !usingOnchain
  const swaps = useSwapHistory(pairAddress, tokenAddress, wantsTrades)
  const trades = useMemo(
    () => (wantsTrades ? tradeMarks(swaps.data, candles, barSeconds) : null),
    [wantsTrades, swaps.data, candles, barSeconds]
  )

  /*
   * Own the set of series.
   *
   * Re-runs only when the reader changes something structural - chart type, an
   * overlay, a study pane - and rebuilds every series from scratch. Rebuilding
   * rather than patching keeps pane indices honest: panes are addressed by
   * position, so switching volume off has to move RSI up a slot rather than
   * leave a hole.
   */
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !measured) return undefined

    const built = buildStudies(chart, settings, (v) => formatRef.current(v), containerRef.current?.clientHeight, () => (readoutRef.current?.offsetHeight || 0) + 9)
    seriesRef.current = built

    // Under the drawings, so a line can still be read across a busy layer.
    const layers = createLayersPrimitive(layerStateRef)
    built.price.attachPrimitive(layers)
    layersRef.current = layers

    // The drawing layer rides on the price series, so it repaints with it and
    // sits above every study.
    const primitive = createDrawingPrimitive(drawStateRef)
    built.price.attachPrimitive(primitive)
    primitiveRef.current = primitive

    setSeriesVersion((v) => v + 1)

    return () => {
      // Where the reader was looking. Taking the last series away resets the
      // time scale, and switching a study on should not move the chart.
      if (!disposedRef.current) viewRef.current.range = chart.timeScale().getVisibleLogicalRange()
      // Remove by hand rather than leaning on chart teardown: the chart
      // outlives this effect, and a leaked series keeps drawing.
      try {
        built.price.detachPrimitive(primitive)
        built.price.detachPrimitive(layers)
        removeStudies(chart, built)
      } catch {
        // The chart was disposed first; nothing left to detach from.
      }
      primitiveRef.current = null
      layersRef.current = null
      seriesRef.current = { price: null, overlays: [], panes: [] }
    }
    // Only what decides which series exist. The rest is fed or painted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    measured,
    settings.type,
    settings.ema,
    settings.sma,
    settings.bollinger,
    settings.vwap,
    settings.supertrend,
    settings.sar,
    settings.ichimoku,
    settings.panes,
  ])

  /*
   * The crosshair follows the magnet button.
   *
   * `MagnetOHLC` rather than plain `Magnet`: it snaps to the open, high, low
   * and close, which is exactly where drawing anchors snap when the magnet is
   * on. Plain Magnet snaps to the series value alone, so the crosshair and the
   * anchor it is helping to place would disagree about where the candle is.
   */
  useEffect(() => {
    if (!chartRef.current || !measured) return
    chartRef.current.applyOptions({
      crosshair: { mode: draw.magnet ? CrosshairMode.MagnetOHLC : CrosshairMode.Normal },
    })
  }, [draw.magnet, measured])

  // Log or linear, applied without rebuilding anything.
  useEffect(() => {
    if (!chartRef.current || !measured) return
    // 1 is logarithmic, 0 normal - the library's PriceScaleMode.
    chartRef.current.priceScale('right').applyOptions({ mode: settings.logScale ? 1 : 0 })
  }, [settings.logScale, measured, seriesVersion])

  // Room on the right for what is drawn past the last candle.
  const ahead = settings.ichimoku ? Math.min(60, settings.params.ichimoku.shift + 1) : wantsDepth ? 9 : 4

  // Feed whatever series currently exist.
  useEffect(() => {
    const chart = chartRef.current
    const refs = seriesRef.current
    if (!chart || !refs.price || !shown?.length) return

    formatRef.current = format
    dailyRef.current = interval === '1d'
    setReadings(feedStudies(refs, shown, settings, interval))
    layerStateRef.current.candles = shown
    layersRef.current?.refresh()

    /*
     * Go to the latest candle once per history, not once per refresh.
     *
     * It used to on every one, so scrolling back to study something lasted
     * until the next poll and then the chart jumped away from it.
     */
    const key = `${interval}|${usingOnchain}`
    const view = viewRef.current
    if (view.key !== key) {
      view.key = key
      // Nearly square on a phone, wide on a desk; the same number of candles
      // for the space either way.
      // At once: gliding there could be caught halfway by the next change, which
      // left the chart short of its room on the right.
      chart.timeScale().applyOptions({ barSpacing: 9 })
      chart.timeScale().scrollToPosition(ahead, false)
      chart.priceScale('right').applyOptions({ autoScale: true })
    } else if (view.range) {
      chart.timeScale().setVisibleLogicalRange(view.range)
    }
    view.range = null
    // `settings` is read whole but only these parts of it change the data; the
    // rest rebuild the series, which arrives here as a new version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, format, interval, usingOnchain, settings.params, settings.theme, settings.colors, seriesVersion])

  // Out of sight without being switched off. Nothing is rebuilt for it.
  useEffect(() => {
    if (seriesRef.current.price) hideStudies(seriesRef.current, settings.hidden)
  }, [settings.hidden, seriesVersion])

  useEffect(() => {
    if (!chartRef.current || !measured) return
    chartRef.current.timeScale().applyOptions({ rightOffset: ahead })
  }, [ahead, measured])

  // Push drawing state to the layer and ask it to repaint.
  const knownRef = useRef({ set: null, ids: new Set() })
  const drawingSet = `${pairAddress}|${layoutId}`
  useEffect(() => {
    drawStateRef.current = {
      drawings: draw.drawings,
      draft: draw.draft,
      selectedId: draw.selectedId,
      hidden: draw.hidden,
      candles: candles || [],
      scale,
      format,
      formatVolume: (v) => formatVolume(v, usingOnchain ? quoteSymbol : null),
      formatTime: (t) => crosshairTime(t, dailyRef.current),
      clearTop: () => (readoutRef.current?.offsetHeight || 0) + 14,
      // While a tool is in hand, or a drawing in motion, nothing else lights up.
      busy: Boolean(draw.tool),
    }
    primitiveRef.current?.refresh()

    // One that was not there a moment ago, and is in hand, was just placed.
    const known = knownRef.current
    const fresh = known.set === drawingSet && draw.drawings.find((d) => d.id === draw.selectedId && !known.ids.has(d.id))
    if (fresh) primitiveRef.current?.greet(fresh.id)
    knownRef.current = { set: drawingSet, ids: new Set(draw.drawings.map((d) => d.id)) }
  }, [draw.drawings, draw.draft, draw.selectedId, draw.hidden, draw.tool, drawingSet, candles, scale, format, usingOnchain, quoteSymbol, seriesVersion])

  // The same for what is painted from the chain and the candles.
  const segments = wantsDepth ? depth.data?.segments : null
  useEffect(() => {
    Object.assign(layerStateRef.current, {
      scale,
      format,
      profile: settings.profile && !settings.hidden.includes('profile') ? settings.params.profile : null,
      profileColors: studyColors('profile', settings),
      sides: studyColors('candles', settings),
      shaded: settings.type === 'candles',
      depth: segments?.length && lastPrice ? { segments, price: lastPrice } : null,
      marks: trades?.marks,
    })
    layersRef.current?.refresh()
  }, [scale, format, settings, segments, lastPrice, trades, seriesVersion])

  // Alerts are the library's own price lines, which label themselves on the axis.
  useEffect(() => {
    const { price } = seriesRef.current
    if (!price) return undefined
    const lines = alerts
      .filter((a) => !a.hitAt && a.kind === 'price')
      .map((a) =>
        price.createPriceLine({
          price: a.price * scale,
          color: '#fbbf24',
          lineWidth: 1,
          lineStyle: 1,
          axisLabelVisible: true,
          title: 'Alert',
        })
      )
    return () => {
      // The series may have been rebuilt from under these; its lines went too.
      if (seriesRef.current.price !== price) return
      for (const l of lines) price.removePriceLine(l)
    }
  }, [alerts, scale, seriesVersion])

  /*
   * While a tool is armed a drag draws with it, so it must not pan as well.
   *
   * A finger moving up or down on a phone is scrolling the page, which the
   * chart fills: taking that for itself left no way to reach what is under it.
   * In full screen there is no page to scroll, and it moves the prices.
   */
  const pageScrolls = Boolean(phoneActions) && !phoneActions.isFullscreen
  useEffect(() => {
    if (!chartRef.current || !measured) return
    const free = !draw.tool
    chartRef.current.applyOptions({
      handleScroll: { mouseWheel: free, pressedMouseMove: free, horzTouchDrag: free, vertTouchDrag: free && !pageScrolls },
      handleScale: free,
    })
  }, [draw.tool, measured, pageScrolls])

  /*
   * Pointer handling, wired once the chart and its series exist.
   *
   * The handlers need to convert pixels into a time and a price, which only
   * the live chart can do, so they are attached here rather than in the hook
   * and torn down whenever the series are rebuilt.
   */
  useEffect(() => {
    const el = containerRef.current
    const chart = chartRef.current
    const price = seriesRef.current.price
    if (!el || !chart || !price) return undefined

    return attachDrawingHandlers({
      element: el,
      getContext: () => {
        const { price: live } = seriesRef.current
        if (!chartRef.current || !live) return null
        const series = priceView(live, drawStateRef.current.scale)
        return {
          chart: chartRef.current,
          series,
          paneHeight: chartRef.current.panes()[0].getHeight(),
          candles: drawStateRef.current.candles,
          project: () =>
            makeProjector({
              chart: chartRef.current,
              series,
              candles: drawStateRef.current.candles,
            }),
        }
      },
      state: () => drawApiRef.current.state,
      // Read at each call, for the same reason the state is.
      actions: new Proxy({}, { get: (_, name) => (...args) => drawApiRef.current.actions[name](...args) }),
    })
    /*
     * Deliberately not keyed on the drawing state.
     *
     * The handlers read it through `state()` on every event, so they never go
     * stale - and keying the effect on it would tear them down and rebuild
     * them on every commit, which during a drag means every pointer move.
     * The in-progress gesture lives inside the closure, so that rebuild would
     * drop it and the drag would stop after one step.
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesVersion])

  /*
   * Tell the owner when there is nothing to draw.
   *
   * Reported only when the failure leaves the chart blank - a refresh that
   * fails over candles already on screen is not worth swapping the whole chart
   * for. The owner uses this to fall back to the embed.
   */
  const blankFailure = isError && !candles?.length
  useEffect(() => {
    if (blankFailure) onDataError?.(error)
  }, [blankFailure, error, onDataError])

  const selected = draw.selectedId ? draw.drawings.find((d) => d.id === draw.selectedId) : null
  const armed =
    draw.tool === 'alert'
      ? { label: 'Price alert', hint: 'Tap the price to be told about' }
      : TOOLS.find((t) => t.id === draw.tool)
  const waiting = alerts.filter((a) => !a.hitAt).length

  // What it would take to trade the price to where the pointer is.
  let reach = null
  if (segments?.length && lastPrice && hoveredY !== null && seriesRef.current.price) {
    const at = priceView(seriesRef.current.price, scale).coordinateToPrice(hoveredY)
    if (at > 0) reach = { pct: (at / lastPrice - 1) * 100, usd: depthTo(segments, at / lastPrice) }
  }

  const empty = !isLoading && !isError && candles && candles.length === 0

  return (
    <div className="pair-chart" style={{ '--panes-extra': `${extraPaneHeight(settings)}px` }}>
      <div className="pair-chart-bar">
        <span className="pair-chart-pair">
          {baseSymbol}/{quoteSymbol}
        </span>

        <span className="bar-sep is-first" aria-hidden="true" />

        <div className="pair-chart-intervals" role="group" aria-label="Chart interval">
          {CHART_INTERVALS.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`pair-chart-interval ${interval === i.id ? 'active' : ''}`}
              onClick={() => update({ interval: i.id })}
            >
              {i.label}
            </button>
          ))}
        </div>

        <span className="bar-sep" aria-hidden="true" />

        <ChartToolbar
          settings={settings}
          onTypeChange={(type) => update({ type })}
          onToggleLog={() => update({ logScale: !settings.logScale })}
        />

        {/* Quiet marker for a failed refresh over data we still hold. */}
        {isError && candles?.length > 0 && (
          <span className="pair-chart-stale" title={error?.message || 'Last refresh failed'}>
            <AlertTriangle size={11} />
          </span>
        )}

        {phoneActions ? (
          <PhoneActions
            actions={phoneActions}
            settings={settings}
            onTypeChange={(type) => update({ type })}
            onToggleLog={() => update({ logScale: !settings.logScale })}
            onRefresh={() => refetch()}
            isFetching={isFetching}
          />
        ) : (
          <button
            type="button"
            className="pair-chart-refresh"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Refresh"
            aria-label="Refresh chart"
          >
            <RefreshCw size={13} className={isFetching ? 'dex-spin' : ''} />
          </button>
        )}
      </div>

      <div className="chart-layer-bar">
        <ChartLayoutMenu layouts={layouts} activeId={layoutId} main={mainSettings} actions={layoutActions} />

        <div className="chart-unit" role="group" aria-label="Chart scale">
          <button type="button" className={asCap ? '' : 'active'} aria-pressed={!asCap} onClick={() => update({ unit: 'price' })}>
            Price
          </button>
          <button
            type="button"
            className={asCap ? 'active' : ''}
            aria-pressed={asCap}
            disabled={!supply || usingOnchain}
            onClick={() => update({ unit: 'cap' })}
            title={
              supply
                ? `Price × ${formatCap(supply.supply)} ${baseSymbol}${supply.checked ? ', checked against the token contract' : ''}`
                : 'Supply is not known for this token'
            }
          >
            MCap
          </button>
        </div>

        <IndicatorMenu
          settings={settings}
          onUpdate={update}
          onToggleMa={toggleMa}
          onTogglePane={togglePane}
          onSetParams={setParams}
          onSetColor={setColor}
          onReset={reset}
        />

        <button
          type="button"
          role="switch"
          aria-checked={settings.liquidity}
          className="chart-switch"
          onClick={() => update({ liquidity: !settings.liquidity })}
          title="Liquidity map: dollars it takes to move the price to each level"
        >
          <Droplets size={13} />
          <span>Liquidity</span>
          <i aria-hidden="true" />
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={settings.trades}
          className="chart-switch"
          onClick={() => update({ trades: !settings.trades })}
          title="Mark this pool's larger buys and sells on the candles"
        >
          <CircleDot size={13} />
          <span>Trades</span>
          <i aria-hidden="true" />
        </button>

        <ToolMenu
          label={
            <>
              <Bell size={13} />
              <span className="chart-label-wide">Alerts</span>
            </>
          }
          badge={waiting}
          title="Alerts"
          wide
        >
          <PriceAlertPanel
            pairAddress={pairAddress}
            tokenAddress={tokenAddress}
            study={settings}
            symbol={baseSymbol}
            price={lastPrice}
            scale={scale}
            format={asCap ? (v) => `$${formatCap(v)}` : undefined}
            unit={asCap ? 'cap' : 'price'}
          />
        </ToolMenu>

        <button
          type="button"
          className={`chart-menu-btn chart-draw-toggle ${toolsOpen ? 'active' : ''}`}
          onClick={() => {
            setToolsOpen((v) => !v)
            draw.setTool(null)
          }}
          aria-expanded={toolsOpen}
          aria-label="Drawing tools"
        >
          <PencilRuler size={14} />
        </button>
      </div>

      <div
        className={`pair-chart-body ${draw.tool ? 'is-drawing' : ''} ${toolsOpen ? 'has-tools' : ''}`}
        style={{ height }}
      >
        <ChartDrawingTools
          tool={draw.tool}
          onToolChange={draw.setTool}
          style={draw.activeStyle}
          onStyleChange={draw.applyStyle}
          magnet={draw.magnet}
          onToggleMagnet={() => draw.setMagnet((v) => !v)}
          selectedId={draw.selectedId}
          onClearAll={draw.clearAll}
          hasDrawings={draw.hasDrawings}
          hidden={draw.hidden}
          onToggleHidden={() => {
            draw.setHidden((v) => !v)
            draw.setSelectedId(null)
          }}
          canUndo={draw.canUndo}
          canRedo={draw.canRedo}
          onUndo={draw.undo}
          onRedo={draw.redo}
        />

        <div className="pair-chart-stage" style={{ '--rising': candleColors.up, '--falling': candleColors.down }}>
        {emblem && <span className="chart-emblem" style={{ backgroundImage: `url("${emblem}")` }} aria-hidden="true" />}
        <div ref={containerRef} className="pair-chart-canvas" />

        {/* The latest price, beating. */}
        <i
          ref={liveRef}
          className={`chart-live ${shown?.length && shown.at(-1).close < shown.at(-1).open ? 'is-down' : ''}`}
          aria-hidden="true"
        />

        {/* The OHLC readout.
            Sits over the plot rather than in the bar above it, because it
            describes whatever the pointer is on and belongs next to it. Pointer
            events pass straight through - a readout that swallowed the
            crosshair would blank itself wherever it sat. */}
        <div ref={readoutRef} className="chart-readout" data-folded={folded}>
        {legend && (
          <div className="pair-chart-legend" aria-live="off">
            <span className="pcl-pair">
              {baseSymbol}/{quoteSymbol}
            </span>
            <span className="pcl-tf">{interval.toUpperCase()}</span>
            <span className="pcl-cell">
              <em>O</em>
              {legend.open}
            </span>
            <span className="pcl-cell">
              <em>H</em>
              {legend.high}
            </span>
            <span className="pcl-cell">
              <em>L</em>
              {legend.low}
            </span>
            <span className="pcl-cell">
              <em>C</em>
              {legend.close}
            </span>
            {legend.changeLabel && (
              <span
                className={`pcl-change ${
                  legend.direction === DIRECTION.up
                    ? 'is-up'
                    : legend.direction === DIRECTION.down
                      ? 'is-down'
                      : ''
                }`}
              >
                {legend.changeLabel}
              </span>
            )}
            {/* Its own pane already says it. */}
            {legend.volume && !settings.panes.volume && (
              <span className="pcl-cell pcl-vol">
                <em>Vol</em>
                {legend.volume}
              </span>
            )}
          </div>
        )}

        {onCandles.length > 0 && (
          <div className="chart-studies">
            {!folded && onCandles.map(chipFor)}
            {onCandles.length >= FOLD_FROM && (
              <button
                type="button"
                className="study-fold"
                aria-expanded={!folded}
                onClick={() => update({ folded: !folded })}
              >
                {folded && onCandles.map((s) => <i key={s.id} style={{ '--ink': s.color }} aria-hidden="true" />)}
                <span>{folded ? `${onCandles.length} indicators` : 'Fold'}</span>
                <ChevronDown size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {(wantsDepth || wantsTrades) && (
          <div className="chart-notes">
            {wantsDepth && (
              <p>
                <Droplets size={11} />
                {depth.isError
                  ? 'Liquidity could not be read. Trying again shortly.'
                  : !depth.data
                    ? 'Reading pools…'
                    : !depth.data.pools
                      ? 'No pools large enough to map.'
                      : reach
                        ? `${formatUsd(reach.usd, 1)} of ${reach.pct >= 0 ? 'buys' : 'sells'} moves it ${reach.pct >= 0 ? '+' : '−'}${Math.abs(reach.pct).toFixed(1)}%`
                        : `${depth.data.capped ? 'Top ' : ''}${depth.data.pools}${depth.data.pools < depth.data.of ? ` of ${depth.data.of}` : ''} pools, before fees`}
              </p>
            )}
            {wantsTrades && (
              <p>
                <CircleDot size={11} />
                {swaps.isError
                  ? 'Trades could not be read.'
                  : !trades?.since
                    ? swaps.isLoading ? 'Reading trades…' : 'No recent trades found.'
                    : `${trades.large ? `Over $${LARGE_TRADE_USD}` : 'Largest'}, last ${formatDuration(Date.now() / 1000 - trades.since)}`}
              </p>
            )}
          </div>
        )}
        </div>

        {studies.map((s) =>
          s.pane > 0 && paneTops[s.pane] !== undefined ? (
            <div key={s.id} className="chart-studies is-pane" style={{ top: paneTops[s.pane] + 3 }}>
              {chipFor(s)}
            </div>
          ) : null
        )}

        {armed && (
          <div className="chart-hint" role="status">
            <ToolIcon name={draw.tool} size={18} />
            <strong>{armed.label}</strong>
            <span>{armed.hint}</span>
            <button type="button" onClick={() => { draw.setDraft(null); draw.setTool(null) }} aria-label="Cancel tool">
              <X size={13} />
            </button>
          </div>
        )}

        {selected && !armed && (
          <SelectionBar
            key={selected.id}
            barRef={barRef}
            drawing={selected}
            onChange={draw.applyStyle}
            onText={(text) => draw.commit((all) => all.map((d) => (d.id === selected.id ? { ...d, text } : d)))}
            onDuplicate={() => draw.duplicate(selected.id, barStep(candles) * 3)}
            onDelete={() => draw.remove(selected.id)}
            onDone={() => draw.setSelectedId(null)}
          />
        )}

        {!atLatest && (
          <button
            type="button"
            className="chart-latest"
            onClick={() => {
              chartRef.current?.timeScale().scrollToRealTime()
              chartRef.current?.priceScale('right').applyOptions({ autoScale: true })
            }}
            aria-label="Back to the latest candle"
            title="Back to the latest candle"
          >
            <ChevronsRight size={15} />
          </button>
        )}

        {isLoading && (
          <div className="pair-chart-state">
            <Waiting label="Loading chart" />
          </div>
        )}

        {/*
          A chart that fails says so and offers a way out, rather than sitting
          on a spinner the way the embed did - but only when it has nothing to
          show. A failed refresh over candles already drawn is not an outage:
          covering a good chart, and the reader's own drawings, with a blocking
          error because the next poll was rate limited is worse than quietly
          keeping the last good data.
        */}
        {isError && !candles?.length && (
          <div className="pair-chart-state is-error">
            <AlertTriangle size={17} />
            <span>{error?.message || 'Chart data could not be loaded.'}</span>
            <button type="button" className="btn-sm" onClick={() => refetch()}>
              Try again
            </button>
          </div>
        )}

        {empty && (
          <div className="pair-chart-state">
            <Blank small icon={ChartCandlestick} title="No price history for this pool yet" />
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
