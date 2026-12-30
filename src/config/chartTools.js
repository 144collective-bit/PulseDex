/**
 * The chart's tool set: what can be switched on, and what it looks like.
 *
 * Kept as data rather than spread through the component so the toolbars and
 * the series builder read from one list - a toggle can never exist in a menu
 * without something drawing it, or the reverse.
 *
 * Every study here is computed from the candles the chart already holds, so
 * switching one on costs no request. That is deliberate: the upstream API
 * limits by address and signals a limit by dropping its CORS header rather
 * than returning a status, so features that would add calls are the expensive
 * kind and features that only add arithmetic are free.
 */

import { CHART_INTERVALS, DEFAULT_INTERVAL } from '../services/geckoterminal'
import { STUDY_INKS, THEMES, themeById } from './studyThemes'

export const CHART_TYPES = [
  { id: 'candles', label: 'Candles' },
  { id: 'bars', label: 'Bars' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
]

/**
 * Moving-average periods on offer, and the colour each one always takes.
 *
 * Fixed per period rather than assigned in the order they are switched on: a
 * reader who runs the 50 in violet wants it violet on the next pair too, and a
 * colour that moves when an unrelated average is toggled is worse than no
 * colour coding at all.
 */
export const EMA_PERIODS = [
  { period: 9, color: '#00ff9d' },
  { period: 12, color: '#3ba9ff' },
  { period: 20, color: '#fbbf24' },
  { period: 26, color: '#ff7ac6' },
  { period: 50, color: '#a78bfa' },
  { period: 100, color: '#f97316' },
  { period: 200, color: '#00e5ff' },
]

/** Paler than the exponential one of the same length. */
export const SMA_PERIODS = [
  { period: 20, color: '#ffe08a' },
  { period: 50, color: '#d3c4ff' },
  { period: 100, color: '#ffc09a' },
  { period: 200, color: '#b8f3ff' },
]

/** A number a study is built from, and the range it can sensibly take. */
const num = (key, label, def, min = 1, max = 500, step = 1) => ({ key, label, def, min, max, step })
const pick = (key, label, def, options) => ({ key, label, def, options })

/**
 * Studies drawn over the candles.
 *
 * Each is stored under its id as a flag. `params` is what can be changed about
 * it, starting from TradingView's own defaults, and `name` is printed with
 * whichever of those say what the line is.
 */
export const OVERLAYS = [
  {
    id: 'bollinger', name: 'Bollinger', about: 'How far price has stretched from its average', shown: ['length', 'mult'],
    params: [num('length', 'Length', 20, 2), num('mult', 'Deviations', 2, 0.1, 10, 0.1)],
  },
  {
    id: 'vwap', name: 'VWAP', about: 'The average price paid, by volume', shown: [],
    params: [
      pick('anchor', 'Restarts each', 'day', [['day', 'Day'], ['week', 'Week'], ['month', 'Month']]),
      num('bands', 'Bands (0 for none)', 0, 0, 10, 0.1),
    ],
  },
  {
    id: 'supertrend', name: 'Supertrend', about: 'Trend direction, with a trailing stop', shown: ['length', 'mult'],
    params: [num('length', 'ATR length', 10), num('mult', 'Factor', 3, 0.1, 50, 0.1)],
  },
  {
    id: 'sar', name: 'Parabolic SAR', about: 'Dots that trail the trend and flip with it', shown: [],
    params: [
      num('start', 'Start', 0.02, 0.001, 1, 0.01), num('step', 'Increment', 0.02, 0.001, 1, 0.01),
      num('max', 'Maximum', 0.2, 0.01, 1, 0.01),
    ],
  },
  {
    id: 'ichimoku', name: 'Ichimoku', about: 'Trend, support and momentum in one cloud', shown: [],
    params: [
      num('conversion', 'Conversion', 9), num('base', 'Base', 26), num('span', 'Leading span', 52),
      num('shift', 'Displacement', 26, 1, 200),
    ],
  },
  {
    id: 'profile', name: 'Volume profile', about: 'Where the most trading happened, by price', shown: [],
    params: [num('rows', 'Rows', 24, 5, 100), num('area', 'Value area %', 70, 10, 100)],
  },
]

/**
 * Studies that need their own scale, and so their own pane.
 *
 * Order matters: panes are laid out top to bottom in this order, and the
 * builder assigns indices from whichever are enabled - so turning volume off
 * moves the ones below it up rather than leaving a gap.
 *
 * `bands` are the levels ruled across a pane, highest first.
 */
export const PANES = [
  { id: 'volume', name: 'Volume', about: 'How much traded in each candle', height: 70, shown: [], params: [num('average', 'Average (0 for none)', 20, 0)] },
  {
    id: 'rsi', name: 'RSI', about: 'Whether buying or selling is overdone', height: 102, shown: ['length'], bands: [70, 50, 30],
    params: [num('length', 'Length', 14), num('average', 'Average (0 for none)', 14, 0)],
  },
  {
    id: 'macd', name: 'MACD', about: 'Momentum, and when it turns', height: 112, shown: ['fast', 'slow', 'signal'], bands: [0],
    params: [num('fast', 'Fast', 12), num('slow', 'Slow', 26), num('signal', 'Signal', 9, 1, 100)],
  },
  {
    id: 'stoch', name: 'Stochastic', about: 'Where price sits in its recent range', height: 102, shown: ['length', 'smooth', 'signal'], bands: [80, 50, 20],
    params: [num('length', '%K length', 14), num('smooth', '%K smoothing', 1, 1, 100), num('signal', '%D smoothing', 3, 1, 100)],
  },
  {
    id: 'mfi', name: 'Money flow', about: 'RSI weighted by volume', short: 'MFI', height: 102, shown: ['length'], bands: [80, 50, 20],
    params: [num('length', 'Length', 14)],
  },
  {
    id: 'cci', name: 'CCI', about: 'Distance from the usual price', height: 102, shown: ['length'], bands: [100, 0, -100],
    params: [num('length', 'Length', 20, 2)],
  },
  {
    id: 'willr', name: 'Williams %R', about: 'Closeness to the recent high or low', height: 102, shown: ['length'], bands: [-20, -50, -80],
    params: [num('length', 'Length', 14)],
  },
  {
    id: 'adx', name: 'ADX / DMI', about: 'How strong the trend is, and which way', short: 'ADX', height: 102, bands: [25], shown: ['length', 'smooth'],
    params: [num('smooth', 'ADX smoothing', 14, 1, 100), num('length', 'DI length', 14)],
  },
  { id: 'obv', name: 'On-balance volume', about: 'Whether volume backs buyers or sellers', short: 'OBV', height: 92, shown: [], params: [] },
  { id: 'atr', name: 'ATR', about: 'How much price usually moves per candle', height: 92, shown: ['length'], params: [num('length', 'Length', 14)] },
]

const STUDIES = [...OVERLAYS, ...PANES]

const DEFAULT_PARAMS = Object.fromEntries(
  STUDIES.map((s) => [s.id, Object.fromEntries(s.params.map((p) => [p.key, p.def]))])
)

/** The value a parameter can take nearest the one asked for, or null for none. */
export function fitParam(spec, raw) {
  if (spec.options) return spec.options.some(([id]) => id === raw) ? raw : null
  // Number('') is 0, which is a value; an empty box is not.
  if (raw === '' || raw === null || raw === undefined || !Number.isFinite(Number(raw))) return null
  const held = Math.min(spec.max, Math.max(spec.min, Number(raw)))
  return spec.step < 1 ? Math.round(held * 1000) / 1000 : Math.round(held)
}

function normalizeParams(raw) {
  return Object.fromEntries(
    STUDIES.map((s) => [
      s.id,
      Object.fromEntries(s.params.map((p) => [p.key, fitParam(p, raw?.params?.[s.id]?.[p.key]) ?? p.def])),
    ])
  )
}

/** The numbers that make a study that one: "12/26/9". */
export const studyFigures = (s, settings) => s.shown.map((key) => settings.params[s.id][key]).join('/')

/** "MACD 12/26/9": a study by name, with the numbers that make it that one. */
export function studyLabel(id, settings, { short = false } = {}) {
  const s = STUDIES.find((x) => x.id === id)
  const name = (short && s.short) || s.name
  const figures = studyFigures(s, settings)
  return figures ? `${name} ${figures}` : name
}

/** The most averages of one kind at once, and the longest worth drawing. */
export const MAX_AVERAGES = 8
const MA_RANGE = { min: 2, max: 500, step: 1 }
export const fitPeriod = (raw) => fitParam(MA_RANGE, raw)

const EXTRA_COLORS = ['#ff9ecb', '#9be15d', '#ffd1a6', '#8ab4ff', '#e0a3ff', '#7fe0d0']

/** Halfway to white, which is how a simple average is told from an exponential one. */
const pale = (hex) => `#${[1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, '0')).join('')}`

/** The colour an average always takes in a theme, whether or not it is one of the usual ones. */
export function averageColor(kind, period, theme = THEMES[0]) {
  const list = kind === 'ema' ? EMA_PERIODS : SMA_PERIODS
  const own = theme.averages
  if (own) {
    const at = EMA_PERIODS.findIndex((o) => o.period === period)
    const color = own[(at < 0 ? period : at) % own.length]
    return kind === 'ema' ? color : pale(color)
  }
  return list.find((o) => o.period === period)?.color ||
    EXTRA_COLORS[(period + (kind === 'ema' ? 0 : 3)) % EXTRA_COLORS.length]
}

const AVERAGE_ID = /^(ema|sma)([1-9]\d{0,2})$/

/** The parts of a study that take a colour. `id` is a study's, or an average's such as `ema20`. */
export const inksOf = (id) => STUDY_INKS[AVERAGE_ID.exec(id)?.[1] || id]

/**
 * What each part of a study is painted in: the reader's own choice where there
 * is one, and the theme's where there is not.
 */
export function studyColors(id, settings) {
  const theme = themeById(settings.theme)
  const [, kind, period] = AVERAGE_ID.exec(id) || []
  const themed = (role) => (role ? theme[role] : averageColor(kind, Number(period), theme))
  return Object.fromEntries(inksOf(id).map(({ key, role }) => [key, settings.colors?.[id]?.[key] || themed(role)]))
}

function normalizeColors(raw) {
  const out = {}
  for (const [id, chosen] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (!Object.hasOwn(STUDY_INKS, AVERAGE_ID.exec(id)?.[1] || id) || id === 'ema' || id === 'sma') continue
    const kept = inksOf(id).filter(({ key }) => /^#[0-9a-f]{6}$/i.test(chosen?.[key]))
    if (kept.length) out[id] = Object.fromEntries(kept.map(({ key }) => [key, chosen[key].toLowerCase()]))
  }
  return out
}

export const DEFAULT_CHART_SETTINGS = {
  interval: DEFAULT_INTERVAL,
  type: 'candles',
  logScale: false,
  ema: [],
  sma: [],
  bollinger: false,
  vwap: false,
  supertrend: false,
  sar: false,
  ichimoku: false,
  profile: false,
  params: DEFAULT_PARAMS,
  panes: Object.fromEntries(PANES.map((p) => [p.id, p.id === 'volume'])),
  // How they are coloured, and the parts the reader has coloured themselves.
  theme: THEMES[0].id,
  colors: {},
  // Studies switched on but out of sight.
  hidden: [],
  // Their readouts over the candles, folded into one.
  folded: false,
  // What the scale counts, and the two layers read from the chain.
  unit: 'price',
  liquidity: false,
  trades: false,
}

const asPeriodList = (raw) => {
  if (!Array.isArray(raw)) return []
  // Whole numbers in range only, de-duplicated and ordered, so two stored
  // copies of the same period cannot stack two identical lines on the chart.
  const valid = raw.filter((p) => Number.isInteger(p) && fitPeriod(p) === p)
  return [...new Set(valid)].slice(0, MAX_AVERAGES).sort((a, b) => a - b)
}

/**
 * Reject anything hand-edited in storage before it reaches the chart.
 *
 * Also migrates the previous shape, which held fixed booleans - `ema20`,
 * `ema50`, `sma200` - from before the periods were selectable. Someone who set
 * that up should not lose it to a release.
 */
export function normalizeChartSettings(raw) {
  const base = DEFAULT_CHART_SETTINGS

  const type = CHART_TYPES.some((t) => t.id === raw?.type) ? raw.type : base.type

  const legacy = raw?.overlays
  const ema = legacy
    ? [legacy.ema20 && 20, legacy.ema50 && 50].filter(Boolean)
    : asPeriodList(raw?.ema)
  const sma = legacy ? [legacy.sma200 && 200].filter(Boolean) : asPeriodList(raw?.sma)

  const overlays = {}
  for (const o of OVERLAYS) overlays[o.id] = Boolean(raw?.[o.id])
  if (legacy) overlays.bollinger = Boolean(legacy.bollinger)

  const params = normalizeParams(raw)
  // RSI's length was once the only number that could be changed.
  if (!raw?.params && raw?.rsiPeriod) {
    params.rsi.length = fitParam(PANES.find((p) => p.id === 'rsi').params[0], raw.rsiPeriod) ?? 14
  }

  const panes = {}
  for (const p of PANES) {
    // Volume defaults on, so an absent value must not read as false for it the
    // way it does for the rest.
    panes[p.id] = raw?.panes?.[p.id] === undefined ? base.panes[p.id] : Boolean(raw.panes[p.id])
  }

  const on = [
    ...ema.map((p) => `ema${p}`), ...sma.map((p) => `sma${p}`),
    ...OVERLAYS.filter((o) => overlays[o.id]).map((o) => o.id), ...PANES.filter((p) => panes[p.id]).map((p) => p.id),
  ]

  return {
    interval: CHART_INTERVALS.some((i) => i.id === raw?.interval) ? raw.interval : base.interval,
    type,
    logScale: Boolean(raw?.logScale),
    ema,
    sma,
    ...overlays,
    params,
    panes,
    theme: themeById(raw?.theme).id,
    colors: normalizeColors(raw?.colors),
    // Dropped with the study, so one switched back on is one you can see.
    hidden: Array.isArray(raw?.hidden) ? on.filter((id) => raw.hidden.includes(id)) : [],
    folded: Boolean(raw?.folded),
    unit: raw?.unit === 'cap' ? 'cap' : 'price',
    liquidity: Boolean(raw?.liquidity),
    trades: Boolean(raw?.trades),
  }
}

/**
 * The height every pane but volume asks for.
 *
 * On a phone the chart grows by this much, rather than the candles giving it up.
 */
export const extraPaneHeight = (settings) =>
  PANES.filter((p) => p.id !== 'volume' && settings?.panes?.[p.id]).reduce((sum, p) => sum + p.height + 1, 0)

/** How many studies are on, for the menu's badge. Volume is part of the chart. */
export function studyCount(settings) {
  return (
    (settings?.ema?.length || 0) +
    (settings?.sma?.length || 0) +
    OVERLAYS.filter((o) => settings?.[o.id]).length +
    PANES.filter((p) => p.id !== 'volume' && settings?.panes?.[p.id]).length
  )
}
