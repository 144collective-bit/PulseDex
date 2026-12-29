import { DEFAULT_CHART_SETTINGS, OVERLAYS, PANES, normalizeChartSettings } from './chartTools'
import { CHART_INTERVALS } from '../services/geckoterminal'

/**
 * Named chart setups: what one holds, and the ones on offer to start from.
 *
 * A layout is a whole set of chart settings under a name. Its drawings are
 * kept beside it, per pool - see `chartLayoutStore`.
 */

export const MAX_LAYOUTS = 20
export const MAX_LAYOUT_NAME = 24

/** The chart as it is when no layout is chosen. Always there. */
export const MAIN_LAYOUT_NAME = 'My chart'

const starter = (id, name, blurb, settings) => ({
  id,
  name,
  blurb,
  settings: normalizeChartSettings({ ...DEFAULT_CHART_SETTINGS, ...settings }),
})

/**
 * Templates rather than layouts.
 *
 * Choosing one makes the reader their own copy, because every change to a
 * layout is saved as it is made and there would otherwise be no way back to
 * what the starter was.
 */
export const STARTERS = [
  starter('clean', 'Clean', 'Candles and volume, nothing else', { interval: '1h' }),
  starter('scalp', 'Scalp', 'Quick moves on short candles', {
    interval: '5m', vwap: true, ema: [9, 20], trades: true,
  }),
  starter('trend', 'Trend', 'Direction over days', {
    interval: '4h', ema: [50, 200], supertrend: true, panes: { macd: true },
  }),
  starter('liquidity', 'Liquidity', 'Where the money sits', {
    interval: '1h', liquidity: true, profile: true, trades: true,
  }),
]

export const starterById = (id) => STARTERS.find((s) => s.id === id) || null

export const cleanLayoutName = (raw) =>
  String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LAYOUT_NAME).trim()

/** "Scalp", then "Scalp 2": two rows with one name cannot be told apart. */
export function uniqueLayoutName(wanted, taken) {
  const used = new Set([MAIN_LAYOUT_NAME, ...taken].map((n) => n.toLowerCase()))
  const name = cleanLayoutName(wanted) || 'Layout'
  if (!used.has(name.toLowerCase())) return name
  for (let n = 2; ; n++) {
    const next = `${name.slice(0, MAX_LAYOUT_NAME - String(n).length - 1).trim()} ${n}`
    if (!used.has(next.toLowerCase())) return next
  }
}

/** Reject anything hand-edited in storage before it reaches the chart. */
export function normalizeLayouts(raw) {
  const ids = new Set()
  const items = []
  for (const l of Array.isArray(raw?.items) ? raw.items : []) {
    // The id is part of a storage key, where a colon separates the parts.
    if (typeof l?.id !== 'string' || !/^l-[a-z0-9]+$/.test(l.id) || ids.has(l.id)) continue
    if (items.length === MAX_LAYOUTS) break
    ids.add(l.id)
    items.push({
      id: l.id,
      name: cleanLayoutName(l.name) || 'Layout',
      starter: starterById(l.starter)?.id ?? null,
      settings: normalizeChartSettings(l.settings),
    })
  }
  return { active: ids.has(raw?.active) ? raw.active : null, items }
}

/** One line on what a setup shows, for the menu. */
export function describeSettings(s) {
  const parts = [
    ...OVERLAYS.filter((o) => s[o.id]).map((o) => o.label.replace(/ [\d/ ]+$/, '')),
    s.ema.length && `EMA ${s.ema.join('/')}`,
    s.sma.length && `SMA ${s.sma.join('/')}`,
    ...PANES.filter((p) => p.id !== 'volume' && s.panes[p.id]).map((p) => p.label.split(' ')[0]),
    s.liquidity && 'Liquidity',
    s.trades && 'Trades',
    s.unit === 'cap' && 'MCap',
  ].filter(Boolean)
  const interval = CHART_INTERVALS.find((i) => i.id === s.interval)?.label ?? s.interval
  return [interval, ...parts].join(' · ')
}
