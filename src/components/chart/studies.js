import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from 'lightweight-charts'
import { OVERLAYS, PANES, studyColors, studyLabel } from '../../config/chartTools'
import { themeById } from '../../config/studyThemes'
import {
  adx, atr, bollinger, cci, ema, ichimoku, macd, mfi, obv, parabolicSar, rsi, sma, smaOf, stochastic, supertrend,
  vwap, vwapAnchor, williamsR,
} from '../../utils/indicators'
import { formatCap, formatPrice, formatVolumeAxis } from '../../utils/chartFormat'
import { crossings, flips, studyState } from '../../utils/studyState'
import { DOWN, UP, createStudyPrimitive, rgb } from './studyPaint'

/**
 * Every series on the chart: making them, and feeding them.
 *
 * Kept as two steps because they happen at different times. Which series exist
 * changes when the reader changes a setting; what is in them changes on every
 * refresh, and rebuilding them for that would lose the reader's zoom.
 */

/** Which series constructor each chart type needs, and what never changes about it. */
function priceSeriesSpec(type, priceFormat) {
  switch (type) {
    case 'bars':
      return [BarSeries, { thinBars: false, priceFormat }]
    case 'line':
      return [LineSeries, { lineWidth: 2, priceFormat }]
    case 'area':
      return [AreaSeries, { lineWidth: 2, priceFormat }]
    default:
      // No border: at this bar width a 1px border eats most of the body.
      return [CandlestickSeries, { borderVisible: false, priceFormat }]
  }
}

const shade = (hex, strength) => `rgba(${rgb(hex)},${strength})`

/** The price's own colours, which can change without the series being made again. */
function priceLook(type, { up, down, line }) {
  switch (type) {
    case 'bars':
      return { upColor: up, downColor: down }
    case 'line':
      return { color: line }
    case 'area':
      return { lineColor: line, topColor: shade(line, 0.34), bottomColor: shade(line, 0.02) }
    default:
      return { upColor: up, downColor: down, wickUpColor: shade(up, 0.8), wickDownColor: shade(down, 0.8) }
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
 * them, and what each is called beside its figure.
 *
 * `ink` is which of the study's colours it takes. `tag` puts a line's latest value on the scale. `quiet` ones are drawn but
 * not read out. `minor` figures wait to be asked for on a phone.
 */
const OVERLAY_LINES = {
  bollinger: [
    { ink: 'middle', label: 'Middle', minor: true },
    { ink: 'line', label: 'Upper', tag: true },
    { ink: 'line', label: 'Lower', tag: true },
  ],
  vwap: [
    { ink: 'line', lineWidth: 2, tag: true },
    { ink: 'line', lineWidth: 1, lineStyle: 2, label: 'Upper', minor: true },
    { ink: 'line', lineWidth: 1, lineStyle: 2, label: 'Lower', minor: true },
  ],
  supertrend: [{ ink: 'up', lineWidth: 2, tag: true }],
  // Dots, because the stop is a level per bar and not a path between them.
  sar: [{ ink: 'up', lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2, tag: true }],
  // The cloud itself is painted under the candles.
  ichimoku: [
    { ink: 'line', label: 'Conversion' },
    { ink: 'base', label: 'Base' },
    { ink: 'lagging', lineWidth: 1, lineStyle: 1, quiet: true },
  ],
}

const HISTOGRAM = 'histogram'

/** The same for the studies with panes of their own. */
const PANE_LINES = {
  volume: [{ kind: HISTOGRAM, format: 'volume', tag: true }, { ink: 'average', format: 'volume', label: 'Average', minor: true }],
  rsi: [{ ink: 'line', lineWidth: 2, tag: true }, { ink: 'average', lineWidth: 1, label: 'Average', minor: true }],
  /*
   * All three on one scale. The bars used to have their own, so their zero
   * was not the lines' zero, and a cross the lines showed could sit beside
   * bars that said it had not happened.
   */
  macd: [
    { kind: HISTOGRAM, format: 'price', label: 'Gap', minor: true },
    { ink: 'line', format: 'price', lineWidth: 2, tag: true },
    { ink: 'signal', format: 'price', label: 'Signal' },
  ],
  stoch: [{ ink: 'line', lineWidth: 2, tag: true }, { ink: 'signal', lineWidth: 1, label: '%D' }],
  mfi: [{ ink: 'line', lineWidth: 2, tag: true }],
  cci: [{ ink: 'line', lineWidth: 2, tag: true }],
  willr: [{ ink: 'line', lineWidth: 2, tag: true }],
  adx: [
    { ink: 'line', lineWidth: 2, tag: true },
    { ink: 'up', lineWidth: 1, label: '+DI', minor: true },
    { ink: 'down', lineWidth: 1, label: '−DI', minor: true },
  ],
  obv: [{ ink: 'line', lineWidth: 2, format: 'count', tag: true }],
  atr: [{ ink: 'line', lineWidth: 2, format: 'price', tag: true }],
}

const plain = (v) => {
  const size = Math.abs(v)
  return `${v < 0 ? '−' : ''}${Number.isInteger(size) ? size : size.toFixed(2)}`
}

/**
 * Create every series the settings ask for.
 *
 * `format` prints prices or caps; `clearTop` is how far down the readouts come.
 */
export function buildStudies(chart, settings, format, height, clearTop) {
  const formats = {
    price: { type: 'custom', formatter: format, minMove: 1e-18, base: 1e18 },
    volume: { type: 'custom', formatter: formatVolumeAxis, minMove: 0.01 },
    count: { type: 'custom', formatter: formatCap, minMove: 0.01 },
    plain: { type: 'custom', formatter: plain, minMove: 0.01 },
  }
  const [Ctor, options] = priceSeriesSpec(settings.type, formats.price)
  const price = chart.addSeries(Ctor, options)

  const part = ({ kind, ink, format: unit = 'plain', quiet = false, minor = false, label = null, tag = false, ...look }, pane) => {
    const shared = { priceFormat: formats[unit], priceLineVisible: false, lastValueVisible: tag }
    const series =
      kind === HISTOGRAM
        ? chart.addSeries(HistogramSeries, shared, pane)
        : chart.addSeries(LineSeries, { lineWidth: 1.5, crosshairMarkerVisible: false, ...shared, ...look }, pane)
    return { series, ink, width: look.lineWidth || 1.5, quiet, minor, label, print: formats[unit].formatter }
  }
  const lit = (study) => {
    const paint = createStudyPrimitive(study.spec ? undefined : clearTop)
    study.parts[0].series.attachPrimitive(paint)
    return { ...study, paint }
  }

  const overlays = [
    ...['ema', 'sma'].flatMap((kind) =>
      settings[kind].map((period) => ({
        id: `${kind}${period}`,
        kind,
        period,
        parts: [part({ ink: 'line', format: 'price', tag: true }, 0)],
      }))
    ),
    ...OVERLAYS.filter((o) => settings[o.id] && OVERLAY_LINES[o.id]).map((o) => ({
      id: o.id,
      kind: o.id,
      parts: OVERLAY_LINES[o.id].map((look) => part({ ...look, format: 'price' }, 0)),
    })),
  ].map(lit)

  // Numbered from the price pane down, over whichever are enabled.
  const enabled = PANES.filter((p) => settings.panes[p.id])
  const total = height || chart.options().height || 480
  const wanted = enabled.reduce((sum, p) => sum + p.height, 0)
  const fit = Math.min(1, (total - Math.min(300, total * 0.5)) / (wanted || 1))
  const panes = enabled.map((spec, i) => {
    const index = i + 1
    const parts = PANE_LINES[spec.id].map((look) => part(look, index))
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
    // The readout sits along the top, and the line keeps clear of it.
    const top = spec.id === 'volume' ? 0.3 : Math.min(0.42, 30 / (spec.height * fit))
    parts[0].series.priceScale().applyOptions({ scaleMargins: { top, bottom: 0.1 } })
    return lit({ spec, id: spec.id, index, parts })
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
  enabled.forEach((p, i) => all[i + 1]?.setStretchFactor(p.height * fit))
  all[0].setStretchFactor(Math.max(1, total - wanted * fit))

  return { price, overlays, panes }
}

export function removeStudies(chart, { price, overlays, panes }) {
  for (const study of [...panes, ...overlays]) for (const p of study.parts) chart.removeSeries(p.series)
  chart.removeSeries(price)
}

/**
 * MACD bars in four shades: which side of zero, and whether still going.
 *
 * The strong shade is moving away from zero and the pale one coming back, so
 * momentum running out is seen before the lines cross.
 */
export function histogramShades(points, { up = UP, down = DOWN } = {}) {
  return points.map((p, i) => {
    const rising = i > 0 && p.value > points[i - 1].value
    return { ...p, color: shade(p.value >= 0 ? up : down, rising === p.value >= 0 ? 0.75 : 0.32) }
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

const sided = (points, { up, down }) => points.map((p) => ({ ...p, color: p.up ? up : down }))

/** Each study's lines as points, matching the lists above. `inks` are its colours. */
const FIGURES = {
  ema: (c, _, { period }) => [ema(c, period)],
  sma: (c, _, { period }) => [sma(c, period)],
  bollinger: (c, p) => {
    const b = bollinger(c, p.length, p.mult)
    return [b.middle, b.upper, b.lower]
  },
  vwap: (c, p, { interval, whole, inks }) => {
    const line = vwap(c, vwapAnchor(interval, p.anchor), { whole })
    const at = (sign) => (p.bands ? line.map((v) => ({ time: v.time, value: v.value + sign * p.bands * v.deviation })) : [])
    return [line.map((v) => (v.partial ? { ...v, color: shade(inks.line, 0.4) } : v)), at(1), at(-1)]
  },
  supertrend: (c, p, { inks }) => [sided(supertrend(c, p.length, p.mult), inks)],
  sar: (c, p, { inks }) => [sided(parabolicSar(c, p.start, p.step, p.max), inks)],
  ichimoku: (c, p) => {
    const i = ichimoku(c, p.conversion, p.base, p.span, p.shift)
    return Object.assign([i.conversion, i.base, i.lagging], { cloud: i.cloud })
  },
  volume: (c, p, { inks }) => {
    const bars = c.map((x) => ({ time: x.time, value: x.volume }))
    const average = smaOf(bars, p.average)
    const usual = new Map(average.map((x) => [x.time, x.value]))
    // The busy bars are the bright ones.
    const strength = (x) => (x.volume >= (usual.get(x.time) ?? Infinity) ? 0.72 : 0.32)
    return [
      bars.map((x, i) => ({ ...x, color: shade(c[i].close >= c[i].open ? inks.up : inks.down, strength(c[i])) })),
      average,
    ]
  },
  rsi: (c, p) => {
    const line = rsi(c, p.length)
    return [line, smaOf(line, p.average)]
  },
  macd: (c, p, { inks }) => {
    const m = macd(c, p.fast, p.slow, p.signal)
    return [histogramShades(m.histogram, inks), m.macd, m.signal]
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
  // Against ten bars ago: one bar to the next says only what that bar did.
  obv: (c) => [obv(c).map((x, i, all) => (all[i - 10] ? { ...x, was: all[i - 10].value } : x))],
  atr: (c, p) => [atr(c, p.length)],
}

/** Fewer candles than were asked for is a pool shown from its first trade. */
const isWhole = (candles, interval) => interval !== '1d' && candles.length < 900

const PRINT = { price: formatPrice, count: formatCap }

/**
 * Every study in sight as plain points, for a picture that has no chart to
 * hold them. Volume is left out: a share card has its own.
 */
export function studyShapes(candles, settings, interval) {
  const whole = isWhole(candles, interval)
  const shape = (id, kind, looks, { period, spec = null, label } = {}) => {
    const inks = studyColors(id, settings)
    const lines = FIGURES[kind](candles, settings.params[kind], { period, interval, whole, inks })
    return {
      id, kind, label, inks,
      bands: spec?.bands,
      cloud: lines.cloud,
      lines: looks.map((look, i) => ({
        points: id === 'supertrend' ? breakAtFlips(lines[i]) : lines[i],
        color: inks[look.ink],
        width: look.lineWidth || 1.5,
        dashed: Boolean(look.lineStyle),
        bars: look.kind === HISTOGRAM,
        dots: Boolean(look.pointMarkersVisible),
        print: PRINT[look.format] || plain,
      })),
    }
  }
  const named = (id) => ({ label: studyLabel(id, settings, { short: true }) })
  const seen = (id) => !settings.hidden.includes(id)
  return {
    overlays: [
      ...['ema', 'sma'].flatMap((kind) => settings[kind].filter((period) => seen(`${kind}${period}`)).map((period) =>
        shape(`${kind}${period}`, kind, [{ ink: 'line' }], { period, label: `${kind.toUpperCase()} ${period}` }))),
      ...OVERLAYS.filter((o) => settings[o.id] && OVERLAY_LINES[o.id] && seen(o.id)).map((o) => shape(o.id, o.id, OVERLAY_LINES[o.id], named(o.id))),
    ],
    // Worked out from what the picture shows, so its settings are all it needs.
    profile: settings.profile && seen('profile')
      ? { ...named('profile'), ...settings.params.profile, inks: studyColors('profile', settings) } : null,
    panes: PANES.filter((p) => p.id !== 'volume' && settings.panes[p.id] && seen(p.id))
      .map((spec) => shape(spec.id, spec.id, PANE_LINES[spec.id], { spec, ...named(spec.id) })),
  }
}

/** Solid again for text, where a bar's own tint is too faint to read. */
const inkOf = (color) => color?.replace(/^(rgba\([^)]*,)[\d.]+\)$/, '$11)')

/**
 * What is painted round a study's lines, over and above the lines.
 *
 * `lines` are its points with the bar each belongs to. See `studyPaint`.
 */
const PAINT = {
  supertrend: ([line], candles) => ({
    lines: [{ points: line, width: 2, end: true }],
    // Towards the middle of each body, so the wash is as deep as the room left.
    fades: [{ points: line.map((p) => ({ ...p, to: (candles[p.index].open + candles[p.index].close) / 2 })), strength: 0.3 }],
    flips: flips(line),
  }),
  // Two tools calling Buy and Sell over each other is neither: Supertrend has the words.
  sar: ([line], _, { settings }) => ({ lines: [], dots: line, flips: flips(line), wordless: settings.supertrend }),
  bollinger: ([middle, upper, lower], _, { inks }) => ({
    fades: [upper, lower].map((edge) => ({
      points: edge.map((p, i) => ({ ...p, to: middle[i].value })), color: inks.line, strength: 0.2,
    })),
  }),
  vwap: ([middle, upper, lower], _, { inks }) => ({
    fades: [upper, lower].filter((e) => e.length).map((edge) => ({
      points: edge.map((p, i) => ({ ...p, to: middle[i].value })), color: inks.line, strength: 0.14,
    })),
  }),
  ichimoku: (lines, _, { cloud }) => ({ ribbons: [{ points: cloud, strength: 0.2, edges: true }] }),
  macd: ([, line, signal]) => ({ crosses: crossings(line, signal) }),
  // Only out where they mean something; in the middle they cross every few bars.
  stoch: ([k, d], _, { zone }) => ({
    crosses: crossings(k, d).filter((x) => (x.up ? x.value <= zone.low : x.value >= zone.high)),
  }),
  adx: ([, plus, minus]) => ({
    ribbons: [{ points: plus.map((p, i) => ({ index: p.index, a: p.value, b: minus[i]?.value })), strength: 0.14 }],
  }),
  obv: (_, __, { inks }) => ({ area: inks.line }),
  atr: (_, __, { inks }) => ({ area: inks.line }),
}

/**
 * Fill every series.
 *
 * Returns the figures each study has per bar, for the readouts.
 */
export function feedStudies({ price, overlays, panes }, candles, settings, interval) {
  price.applyOptions(priceLook(settings.type, studyColors('candles', settings)))
  price.setData(priceData(settings.type, candles))

  const whole = isWhole(candles, interval)
  const bar = new Map(candles.map((c, i) => [c.time, i]))
  const readings = []

  for (const study of [...overlays, ...panes]) {
    const kind = study.kind || study.id
    const inks = studyColors(study.id, settings)
    for (const p of study.parts) {
      p.color = inks[p.ink]
      if (p.color) p.series.applyOptions({ color: p.color })
    }
    const lines = FIGURES[kind](candles, settings.params[kind], { period: study.period, interval, whole, inks })
    study.parts.forEach(({ series }, i) => series.setData(study.id === 'supertrend' ? breakAtFlips(lines[i]) : lines[i]))

    const placed = lines.map((points) => points.map((p) => ({ index: bar.get(p.time), value: p.value, up: p.up })))
    const bands = study.spec?.bands
    const zone = bands?.length > 1 ? { high: bands[0], low: bands.at(-1) } : null
    study.paint.set({
      colors: inks,
      zone,
      levels: bands,
      lines: study.parts
        .map((p, i) => ({ points: placed[i], color: p.color, width: p.width, end: !p.quiet && p.width >= 1.5 }))
        // Bars have no line to light.
        .filter((l) => l.color),
      ...PAINT[kind]?.(placed, candles, { cloud: lines.cloud, zone, settings, inks }),
    })

    const parts = study.parts.map((p, i) => ({ ...p, points: new Map(lines[i].map((x) => [x.time, x])) }))
    if (lines.cloud) {
      for (const [key, label, color] of [['a', 'Span A', inks.up], ['b', 'Span B', inks.down]]) {
        const points = new Map()
        for (const p of lines.cloud) if (candles[p.index] && p[key] !== null) points.set(candles[p.index].time, { value: p[key] })
        parts.push({ label, color, minor: true, print: parts[0].print, points })
      }
    }
    readings.push({
      id: study.id,
      kind,
      period: study.period,
      pane: study.index || 0,
      color: inks.line || study.parts.find((p) => p.color)?.color,
      sides: sidesOf(study.id, settings),
      label: study.period ? `${kind.toUpperCase()} ${study.period}` : studyLabel(study.id, settings, { short: true }),
      parts: parts.filter((p) => !p.quiet && p.points.size).map(({ color, print, points, label, minor }) => ({ color, print, points, label, minor })),
    })
  }

  return readings
}

/** Take studies off the chart, or put them back, without rebuilding any. */
export function hideStudies({ overlays, panes }, hidden) {
  for (const study of [...overlays, ...panes]) {
    const off = hidden.includes(study.id)
    study.paint.hide(off)
    for (const { series } of study.parts) series.applyOptions({ visible: !off })
  }
}

/** The colours of a rising and a falling verdict: the study's own two, or the theme's. */
export function sidesOf(id, settings) {
  const { up, down } = { ...themeById(settings.theme), ...studyColors(id, settings) }
  return { up, down }
}

/** What every study says about one bar. */
export function readStudies(readings, { time, close }) {
  return readings
    .map(({ id, kind, period, pane, label, color, sides, parts }) => {
      const at = parts.map((p) => p.points.get(time))
      const state = studyState(kind, at, close)
      return {
        id,
        kind,
        period,
        pane,
        label,
        state: state && { ...state, color: sides[state.tone] },
        // A two-sided study takes the colour of the side it is on.
        color: inkOf(at[0]?.up === undefined ? color : at[0].color) || inkOf(at[0]?.color),
        // A session joined halfway is only as good as the part of it that is here.
        partial: Boolean(at[0]?.partial),
        values: parts.map((p, i) => ({
          label: p.label,
          minor: Boolean(p.minor),
          text: at[i] ? p.print(at[i].value) : '–',
          color: inkOf(at[i]?.color) || p.color,
        })),
      }
    })
    .filter((r) => r.values.length)
}
