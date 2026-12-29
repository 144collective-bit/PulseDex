import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts'
import { EMA_PERIODS, SMA_PERIODS, RSI_BANDS, STOCH_BANDS, PANES } from '../../config/chartTools'
import {
  atr, bollinger, ema, ichimoku, macd, rsi, sma, stochastic, supertrend, vwap, vwapAnchor,
} from '../../utils/indicators'
import { formatVolumeAxis } from '../../utils/chartFormat'

/**
 * Every series on the chart: making them, and feeding them.
 *
 * Kept as two steps because they happen at different times. Which series exist
 * changes when the reader changes a setting; what is in them changes on every
 * refresh, and rebuilding them for that would lose the reader's zoom.
 */

const UP = '#00ff9d'
const DOWN = '#f43f5e'
const ACCENT = '#00e5ff'
const GOLD = '#fbbf24'

/** Which series constructor and options each chart type needs. */
function priceSeriesSpec(type, priceFormat) {
  switch (type) {
    case 'bars':
      return [BarSeries, { upColor: UP, downColor: DOWN, thinBars: false, priceFormat }]
    case 'line':
      return [LineSeries, { color: ACCENT, lineWidth: 2, priceFormat }]
    case 'area':
      return [
        AreaSeries,
        {
          lineColor: ACCENT,
          lineWidth: 2,
          topColor: 'rgba(0,229,255,0.28)',
          bottomColor: 'rgba(0,229,255,0.02)',
          priceFormat,
        },
      ]
    default:
      return [
        CandlestickSeries,
        {
          upColor: UP,
          downColor: DOWN,
          // No border: at this bar width a 1px border eats most of the body.
          borderVisible: false,
          wickUpColor: 'rgba(0,255,157,0.8)',
          wickDownColor: 'rgba(244,63,94,0.8)',
          priceFormat,
        },
      ]
  }
}

/** Candlestick and bar series want OHLC; line and area want a single value. */
function priceData(type, candles) {
  if (type === 'line' || type === 'area') {
    return candles.map((c) => ({ time: c.time, value: c.close }))
  }
  return candles
}

const colorFor = (list, period) => list.find((o) => o.period === period)?.color || ACCENT

/** Create every series the settings ask for. `format` prints prices or caps. */
export function buildStudies(chart, settings, format) {
  const priceFormat = { type: 'custom', formatter: format, minMove: 1e-18, base: 1e18 }
  const [Ctor, options] = priceSeriesSpec(settings.type, priceFormat)
  const price = chart.addSeries(Ctor, options)

  const line = (color, extra = {}) =>
    chart.addSeries(LineSeries, {
      color,
      lineWidth: 1.5,
      priceFormat,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      ...extra,
    })

  const overlays = [
    ...settings.ema.map((period) => ({ kind: 'ema', period, series: line(colorFor(EMA_PERIODS, period)) })),
    ...settings.sma.map((period) => ({ kind: 'sma', period, series: line(colorFor(SMA_PERIODS, period)) })),
    // Three lines belonging to one toggle, created and removed together.
    ...(settings.bollinger
      ? ['upper', 'middle', 'lower'].map((part) => ({
          kind: 'bollinger',
          part,
          series: line('#7c8b99', { lineWidth: 1, lineStyle: part === 'middle' ? 0 : 2 }),
        }))
      : []),
    ...(settings.vwap ? [{ kind: 'vwap', series: line('#c6ff3d', { lineWidth: 2 }) }] : []),
    ...(settings.supertrend ? [{ kind: 'supertrend', series: line(UP, { lineWidth: 2 }) }] : []),
    // The cloud itself is painted by the layer below the candles.
    ...(settings.ichimoku
      ? [
          { kind: 'ichimoku', part: 'conversion', series: line('#3ba9ff', { lineWidth: 1 }) },
          { kind: 'ichimoku', part: 'base', series: line('#f97316', { lineWidth: 1 }) },
          { kind: 'ichimoku', part: 'lagging', series: line('#a78bfa', { lineWidth: 1, lineStyle: 1 }) },
        ]
      : []),
  ]

  // Numbered from the price pane down, over whichever are enabled.
  const enabled = PANES.filter((p) => settings.panes[p.id])
  const panes = enabled.map((spec, i) => {
    const index = i + 1
    const study = (color, extra = {}) =>
      chart.addSeries(
        LineSeries,
        { color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra },
        index
      )
    // A 0-100 study keeps the whole scale, so its bands never leave the pane.
    const bounded = {
      priceFormat: { type: 'custom', formatter: (v) => v.toFixed(1), minMove: 0.1 },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    }
    const withBands = (series, levels) => {
      for (const level of levels) {
        series.createPriceLine({
          price: level, color: 'rgba(255,255,255,0.18)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '',
        })
      }
      return series
    }

    const series = {
      volume: () => [
        chart.addSeries(
          HistogramSeries,
          { priceFormat: { type: 'custom', formatter: formatVolumeAxis, minMove: 0.01 }, priceLineVisible: false },
          index
        ),
      ],
      rsi: () => [withBands(study(ACCENT, { ...bounded, lastValueVisible: true }), RSI_BANDS)],
      /*
       * All three on one scale. The bars used to have their own, so their zero
       * was not the lines' zero, and a cross the lines showed could sit beside
       * bars that said it had not happened.
       */
      macd: () => [
        chart.addSeries(HistogramSeries, { priceFormat, priceLineVisible: false, lastValueVisible: false }, index),
        study(ACCENT, { priceFormat }),
        study(GOLD, { priceFormat }),
      ],
      stoch: () => [withBands(study(ACCENT, { ...bounded, lastValueVisible: true }), STOCH_BANDS), study(GOLD, bounded)],
      atr: () => [study('#a78bfa', { priceFormat, lastValueVisible: true })],
    }[spec.id]()

    return { spec, index, series }
  })

  /*
   * Shared out as proportions, all at once.
   *
   * Setting heights one after another had each call take its share from the
   * ones before it, so five studies ended at a third of the size they asked
   * for. The candles keep at least half however many are open.
   */
  const all = chart.panes()
  const total = chart.options().height || 480
  const wanted = enabled.reduce((sum, p) => sum + p.height, 0)
  const fit = Math.min(1, (total * 0.5) / (wanted || 1))
  enabled.forEach((p, i) => all[i + 1]?.setStretchFactor(p.height * fit))
  all[0].setStretchFactor(Math.max(1, total - wanted * fit))

  return { price, overlays, panes }
}

export function removeStudies(chart, { price, overlays, panes }) {
  for (const p of panes) for (const s of p.series) chart.removeSeries(s)
  for (const o of overlays) chart.removeSeries(o.series)
  chart.removeSeries(price)
}

const signed = (points) =>
  points.map((p) => ({ ...p, color: p.value >= 0 ? 'rgba(0,255,157,0.45)' : 'rgba(244,63,94,0.45)' }))

/** Fill every series. Returns the Ichimoku cloud, which is painted elsewhere. */
export function feedStudies({ price, overlays, panes }, candles, settings, interval) {
  price.setData(priceData(settings.type, candles))

  // Worked out once however many lines come from it.
  const bands = settings.bollinger ? bollinger(candles, 20, 2) : null
  const ichi = settings.ichimoku ? ichimoku(candles) : null

  for (const { kind, period, part, series } of overlays) {
    series.setData(
      {
        ema: () => ema(candles, period),
        sma: () => sma(candles, period),
        bollinger: () => bands[part],
        vwap: () => vwap(candles, vwapAnchor(interval)),
        supertrend: () =>
          supertrend(candles).map(({ time, value, up }) => ({ time, value, color: up ? UP : DOWN })),
        ichimoku: () => ichi[part],
      }[kind]()
    )
  }

  for (const { spec, series } of panes) {
    if (spec.id === 'volume') {
      series[0].setData(
        candles.map((c) => ({
          time: c.time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(0,255,157,0.35)' : 'rgba(244,63,94,0.35)',
        }))
      )
    }
    if (spec.id === 'rsi') series[0].setData(rsi(candles, settings.rsiPeriod))
    if (spec.id === 'atr') series[0].setData(atr(candles, 14))
    if (spec.id === 'stoch') {
      const { k, d } = stochastic(candles)
      series[0].setData(k)
      series[1].setData(d)
    }
    if (spec.id === 'macd') {
      const m = macd(candles, 12, 26, 9)
      series[0].setData(signed(m.histogram))
      series[1].setData(m.macd)
      series[2].setData(m.signal)
    }
  }

  return ichi?.cloud || []
}
