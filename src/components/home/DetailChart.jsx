import { useEffect, useRef } from 'react'
import { AreaSeries, CandlestickSeries, HistogramSeries, createChart } from 'lightweight-charts'

const SERIES = { candles: CandlestickSeries, area: AreaSeries, bars: HistogramSeries }

const LOOK = {
  candles: () => ({ upColor: '#00ff9d', downColor: '#f43f5e', borderVisible: false, wickUpColor: 'rgba(0,255,157,0.8)', wickDownColor: 'rgba(244,63,94,0.8)' }),
  area: (color) => ({ lineColor: color, lineWidth: 3, topColor: `${color}55`, bottomColor: `${color}00`, crosshairMarkerRadius: 6 }),
  bars: (color) => ({ color: `${color}cc` }),
}

/** How many candles to land on; the rest are a drag away. */
const VISIBLE = 90

/**
 * The chart in a Home box: candles for a token, a line or bars for a total.
 *
 * @param {'candles'|'area'|'bars'} kind
 * @param {object[]} data      As the chart library takes it, oldest first.
 * @param {(v: number) => string} format
 * @param {string} color       Six-digit hex.
 */
export default function DetailChart({ kind, data, format, color = '#00e5ff' }) {
  const holder = useRef(null)
  const parts = useRef(null)
  // Which data the view was last fitted to; none, for a chart just made.
  const fitted = useRef(null)
  const write = useRef(format)
  useEffect(() => { write.current = format })

  useEffect(() => {
    const chart = createChart(holder.current, {
      autoSize: true,
      // Its size from the start: fitting the data before it is known would not fill it.
      width: holder.current.clientWidth,
      height: holder.current.clientHeight,
      layout: { background: { color: 'transparent' }, textColor: '#94a3b8', fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: kind === 'bars' ? 0 : 0.08 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: {
        mode: kind === 'candles' ? 0 : 1,
        vertLine: { color: 'rgba(0,229,255,0.45)', width: 1, style: 3, labelBackgroundColor: '#0e7490' },
        horzLine: { color: 'rgba(0,229,255,0.45)', width: 1, style: 3, labelBackgroundColor: '#0e7490' },
      },
      // The wheel and a finger moving up or down belong to the box itself.
      handleScroll: { mouseWheel: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false },
    })
    const series = chart.addSeries(SERIES[kind], {
      ...LOOK[kind](color),
      priceFormat: { type: 'custom', formatter: (v) => write.current(v), minMove: 1e-10 },
    })
    parts.current = { chart, series }
    fitted.current = null
    return () => {
      parts.current = null
      chart.remove()
    }
  }, [kind, color])

  useEffect(() => {
    const { chart, series } = parts.current
    series.setData(data)
    const start = `${kind}-${color}-${data[0]?.time}-${data[1]?.time}`
    // A refresh keeps the reader's place; only a new first bar is a new chart.
    if (fitted.current === start) return
    fitted.current = start
    const all = kind !== 'candles' || data.length <= VISIBLE
    // Set outright: fitContent is undone when the chart first measures itself.
    chart.timeScale().setVisibleLogicalRange(all ? { from: -0.5, to: data.length - 0.5 } : { from: data.length - VISIBLE, to: data.length + 3 })
  }, [data, kind, color])

  return <div ref={holder} className="hb-chart-canvas" />
}
