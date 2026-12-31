import { useEffect, useRef } from 'react'
import { CandlestickSeries, createChart } from 'lightweight-charts'

function axis(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n === 0) return '0'
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 3 })
  return n >= 0.0001 ? n.toFixed(6) : n.toExponential(2)
}

/** Candles in the coin's own quote currency. */
export default function DeskChart({ candles }) {
  const box = useRef(null)
  const refs = useRef(null)

  useEffect(() => {
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: '#94a3b8', fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 11 },
      grid: { vertLines: { color: 'rgba(255,255,255,0.04)' }, horzLines: { color: 'rgba(255,255,255,0.04)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.08)' },
      timeScale: { borderColor: 'rgba(255,255,255,0.08)', timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 11, minBarSpacing: 4 },
      localization: { priceFormatter: axis },
    })
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#00ff9d', downColor: '#f43f5e', borderVisible: false,
      wickUpColor: 'rgba(0,255,157,0.8)', wickDownColor: 'rgba(244,63,94,0.8)',
      priceFormat: { type: 'custom', formatter: axis, minMove: 1e-10 },
    })
    refs.current = { chart, series }
    return () => { chart.remove(); refs.current = null }
  }, [])

  useEffect(() => {
    refs.current.series.setData(candles.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })))
    refs.current.chart.timeScale().scrollToRealTime()
  }, [candles])

  return <div className="desk-chart" ref={box} />
}
