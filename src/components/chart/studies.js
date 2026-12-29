import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts'
import { OVERLAYS, PANES, averageColor, studyLabel } from '../../config/chartTools'
import {
  adx, atr, bollinger, cci, ema, ichimoku, macd, mfi, obv, parabolicSar, rsi, sma, smaOf, stochastic, supertrend,
  vwap, vwapAnchor, williamsR,
} from '../../utils/indicators'
import { formatCap, formatVolumeAxis } from '../../utils/chartFormat'
import { createBandPrimitive } from './bandPrimitive'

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
const VIOLET = '#a78bfa'
const LIME = '#c6ff3d'
const GREY = '#7c8b99'
const BLUE = '#3ba9ff'
const ORANGE = '#f97316'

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
          topColor: 'rgba(0,229,255,0.34)',
          bottomColor: 'rgba(167,139,250,0.02)',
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

/**
 * The lines each study over the candles is made of, in the order it returns
 * them. `quiet` ones are drawn but not read out beside the rest.
 */
const OVERLAY_LINES = {
  bollinger: [{ color: GREY }, { color: GREY, lineWidth: 1 }, { color: GREY, lineWidth: 1 }],
  vwap: [
    { color: LIME, lineWidth: 2 },
    { color: LIME, lineWidth: 1, lineStyle: 2 },
    { color: LIME, lineWidth: 1, lineStyle: 2 },
  ],
  supertrend: [{ color: UP, lineWidth: 2 }],
  // Dots, because the stop is a level per bar and not a path between them.
  sar: [{ color: GOLD, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 }],
  // The cloud itself is painted by the layer below the candles.
  ichimoku: [
    { color: BLUE, lineWidth: 1 },
    { color: ORANGE, lineWidth: 1 },
    { color: VIOLET, lineWidth: 1, lineStyle: 1, quiet: true },
  ],
}

const HISTOGRAM = 'histogram'

/** The same for the studies with panes of their own. */
const PANE_LINES = {
  volume: [{ kind: HISTOGRAM, format: 'volume' }, { color: GOLD, format: 'volume' }],
  rsi: [{ color: VIOLET }, { color: GOLD, lineWidth: 1 }],
  /*
   * All three on one scale. The bars used to have their own, so their zero
   * was not the lines' zero, and a cross the lines showed could sit beside
   * bars that said it had not happened.
   */
  macd: [{ kind: HISTOGRAM, format: 'price' }, { color: ACCENT, format: 'price' }, { color: ORANGE, format: 'price' }],
  stoch: [{ color: ACCENT }, { color: ORANGE, lineWidth: 1 }],
  mfi: [{ color: VIOLET }],
  cci: [{ color: BLUE }],
  willr: [{ color: VIOLET }],
  adx: [{ color: ORANGE, lineWidth: 2 }, { color: UP, lineWidth: 1 }, { color: DOWN, lineWidth: 1 }],
  obv: [{ color: BLUE, format: 'count' }],
  atr: [{ color: VIOLET, format: 'price' }],
}

const plain = (v) => (v < 0 ? `−${(-v).toFixed(2)}` : v.toFixed(2))

/** Create every series the settings ask for. `format` prints prices or caps. */
export function buildStudies(chart, settings, format, height) {
  const formats = {
    price: { type: 'custom', formatter: format, minMove: 1e-18, base: 1e18 },
    volume: { type: 'custom', formatter: formatVolumeAxis, minMove: 0.01 },
    count: { type: 'custom', formatter: formatCap, minMove: 0.01 },
    plain: { type: 'custom', formatter: plain, minMove: 0.01 },
  }
  const [Ctor, options] = priceSeriesSpec(settings.type, formats.price)
  const price = chart.addSeries(Ctor, options)

  const part = ({ kind, format: unit = 'plain', quiet = false, ...look }, pane) => {
    const shared = { priceFormat: formats[unit], priceLineVisible: false, lastValueVisible: false }
    const series =
      kind === HISTOGRAM
        ? chart.addSeries(HistogramSeries, shared, pane)
        : chart.addSeries(LineSeries, { lineWidth: 1.5, crosshairMarkerVisible: false, ...shared, ...look }, pane)
    return { series, color: look.color, quiet, print: formats[unit].formatter }
  }

  const overlays = [
    ...['ema', 'sma'].flatMap((kind) =>
      settings[kind].map((period) => ({
        id: `${kind}${period}`,
        kind,
        period,
        parts: [part({ color: averageColor(kind, period), format: 'price' }, 0)],
      }))
    ),
    ...OVERLAYS.filter((o) => settings[o.id] && OVERLAY_LINES[o.id]).map((o) => ({
      id: o.id,
      kind: o.id,
      parts: OVERLAY_LINES[o.id].map((look) => part({ ...look, format: 'price' }, 0)),
    })),
  ]

  // Numbered from the price pane down, over whichever are enabled.
  const enabled = PANES.filter((p) => settings.panes[p.id])
  const panes = enabled.map((spec, i) => {
    const index = i + 1
    const parts = PANE_LINES[spec.id].map((look) => part(look, index))
    // The line a pane is named after says where it stands on the axis.
    parts[spec.id === 'macd' ? 1 : 0].series.applyOptions({ lastValueVisible: spec.id !== 'macd' })

    const { bands } = spec
    if (bands) {
      const lead = parts[0].series
      const [high, low] = [bands[0], bands.at(-1)]
      for (const level of bands) {
        const edge = level === high || level === low
        lead.createPriceLine({
          price: level, color: `rgba(255,255,255,${edge ? 0.22 : 0.1})`, lineWidth: 1, lineStyle: 2,
          axisLabelVisible: false, title: '',
        })
      }
      if (high > low) {
        lead.attachPrimitive(createBandPrimitive(high, low, 'rgba(167,139,250,0.07)'))
        /*
         * The bands are always in view and the rest follows the line. A scale
         * fixed at 0-100 spent most of the pane on readings nobody was seeing.
         */
        const room = (high - low) * 0.12
        lead.applyOptions({
          autoscaleInfoProvider: (own) => {
            const seen = own()?.priceRange
            return {
              priceRange: {
                minValue: Math.min(low - room, seen?.minValue ?? low),
                maxValue: Math.max(high + room, seen?.maxValue ?? high),
              },
            }
          },
        })
      }
    }
    return { spec, id: spec.id, index, parts }
  })

  /*
   * Shared out as proportions, all at once.
   *
   * Setting heights one after another had each call take its share from the
   * ones before it, so five studies ended at a third of the size they asked
   * for. The candles keep half however many are open, or 300px of a chart that
   * has grown to fit them. The height is the element's: the chart itself only
   * catches up on the next frame.
   */
  const all = chart.panes()
  const total = height || chart.options().height || 480
  const wanted = enabled.reduce((sum, p) => sum + p.height, 0)
  const fit = Math.min(1, (total - Math.min(300, total * 0.5)) / (wanted || 1))
  enabled.forEach((p, i) => all[i + 1]?.setStretchFactor(p.height * fit))
  all[0].setStretchFactor(Math.max(1, total - wanted * fit))

  return { price, overlays, panes }
}

export function removeStudies(chart, { price, overlays, panes }) {
  for (const study of [...panes, ...overlays]) for (const p of study.parts) chart.removeSeries(p.series)
  chart.removeSeries(price)
}

const HIST = {
  above: ['rgba(0,255,157,0.75)', 'rgba(0,255,157,0.32)'],
  below: ['rgba(244,63,94,0.75)', 'rgba(244,63,94,0.32)'],
}

/**
 * MACD bars in four shades: which side of zero, and whether still going.
 *
 * The strong shade is moving away from zero and the pale one coming back, so
 * momentum running out is seen before the lines cross.
 */
export function histogramShades(points) {
  return points.map((p, i) => {
    const rising = i > 0 && p.value > points[i - 1].value
    const [away, back] = p.value >= 0 ? HIST.above : HIST.below
    return { ...p, color: rising === p.value >= 0 ? away : back }
  })
}

/**
 * Break a two-coloured line where it changes side.
 *
 * Joined up, a flip draws a stroke straight through the candles that belongs
 * to neither side. A point's colour paints the stretch after it, so hiding the
 * last one before each flip is what leaves the gap.
 */
export function breakAtFlips(points) {
  return points.map((p, i) => (points[i + 1] && points[i + 1].up !== p.up ? { ...p, color: 'transparent' } : p))
}

const sided = (points) => points.map((p) => ({ ...p, color: p.up ? UP : DOWN }))

/** Each study's lines as points, matching the lists above. */
const FIGURES = {
  ema: (c, _, { period }) => [ema(c, period)],
  sma: (c, _, { period }) => [sma(c, period)],
  bollinger: (c, p) => {
    const b = bollinger(c, p.length, p.mult)
    return [b.middle, b.upper, b.lower]
  },
  vwap: (c, p, { interval, whole }) => {
    const line = vwap(c, vwapAnchor(interval, p.anchor), { whole })
    const at = (sign) => (p.bands ? line.map((v) => ({ time: v.time, value: v.value + sign * p.bands * v.deviation })) : [])
    return [line.map((v) => (v.partial ? { ...v, color: 'rgba(198,255,61,0.4)' } : v)), at(1), at(-1)]
  },
  supertrend: (c, p) => [sided(supertrend(c, p.length, p.mult))],
  sar: (c, p) => [sided(parabolicSar(c, p.start, p.step, p.max))],
  ichimoku: (c, p) => {
    const i = ichimoku(c, p.conversion, p.base, p.span, p.shift)
    return Object.assign([i.conversion, i.base, i.lagging], { cloud: i.cloud })
  },
  volume: (c, p) => [
    c.map((x) => ({
      time: x.time, value: x.volume, color: x.close >= x.open ? 'rgba(0,255,157,0.35)' : 'rgba(244,63,94,0.35)',
    })),
    smaOf(c.map((x) => ({ time: x.time, value: x.volume })), p.average),
  ],
  rsi: (c, p) => {
    const line = rsi(c, p.length)
    return [line, smaOf(line, p.average)]
  },
  macd: (c, p) => {
    const m = macd(c, p.fast, p.slow, p.signal)
    return [histogramShades(m.histogram), m.macd, m.signal]
  },
  stoch: (c, p) => {
    const { k, d } = stochastic(c, p.length, p.smooth, p.signal)
    return [k, d]
  },
  mfi: (c, p) => [mfi(c, p.length)],
  cci: (c, p) => [cci(c, p.length)],
  willr: (c, p) => [williamsR(c, p.length)],
  adx: (c, p) => {
    const d = adx(c, p.length, p.smooth)
    return [d.adx, d.plus, d.minus]
  },
  obv: (c) => [obv(c)],
  atr: (c, p) => [atr(c, p.length)],
}

/** Solid again for text, where a bar's own tint is too faint to read. */
const inkOf = (color) => color?.replace(/^(rgba\([^)]*,)[\d.]+\)$/, '$11)')

/**
 * Fill every series.
 *
 * Returns what is painted rather than plotted - the Ichimoku cloud and the
 * washes between bands - and `readings`, the figures each study has per bar.
 */
export function feedStudies({ price, overlays, panes }, candles, settings, interval) {
  price.setData(priceData(settings.type, candles))

  // Fewer candles than were asked for is a pool shown from its first trade.
  const whole = interval !== '1d' && candles.length < 900
  let cloud = []
  const washes = []
  const readings = []

  for (const study of [...overlays, ...panes]) {
    const kind = study.kind || study.id
    const lines = FIGURES[kind](candles, settings.params[kind], { period: study.period, interval, whole })
    study.parts.forEach(({ series }, i) => series.setData(study.id === 'supertrend' ? breakAtFlips(lines[i]) : lines[i]))

    if (lines.cloud) cloud = lines.cloud
    if (study.id === 'bollinger') washes.push({ color: '124,139,153', upper: lines[1], lower: lines[2] })
    if (study.id === 'vwap') washes.push({ color: '198,255,61', upper: lines[1], lower: lines[2] })

    readings.push({
      id: study.id,
      pane: study.index || 0,
      label: study.period ? `${kind.toUpperCase()} ${study.period}` : studyLabel(study.id, settings, { short: true }),
      parts: study.parts
        .map((p, i) => ({ ...p, points: new Map(lines[i].map((x) => [x.time, x])) }))
        .filter((p) => !p.quiet && p.points.size)
        .map(({ color, print, points }) => ({ color, print, points })),
    })
  }

  return { cloud, washes, readings }
}

/** What every study says about one bar. */
export function readStudies(readings, time) {
  return readings
    .map(({ id, pane, label, parts }) => ({
      id,
      pane,
      label,
      // A session joined halfway is only as good as the part of it that is here.
      partial: Boolean(parts[0]?.points.get(time)?.partial),
      values: parts.map(({ color, print, points }) => {
        const at = points.get(time)
        return { text: at ? print(at.value) : '–', color: inkOf(at?.color) || color }
      }),
    }))
    .filter((r) => r.values.length)
}
