import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CHART_SETTINGS, normalizeChartSettings } from '../config/chartTools'
import { MAX_LAYOUTS, STARTERS, describeSettings, normalizeLayouts, uniqueLayoutName } from '../config/chartLayouts'
import {
  addLayout, addStarter, drawingsName, openChart, removeLayout, renameLayout, saveSettings, selectLayout,
} from './chartLayoutStore'
import { readScoped, writeScoped } from './profileStorage'

const POOL = `0x${'A'.repeat(40)}`
const OTHER = `0x${'b'.repeat(40)}`
const ME = `0x${'c'.repeat(40)}`
let store
let full

beforeEach(() => {
  store = new Map()
  full = () => false
  vi.stubGlobal('localStorage', {
    get length() { return store.size },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (full(k)) throw new Error('quota')
      store.set(k, v)
    },
    removeItem: (k) => store.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

const settings = (patch) => normalizeChartSettings({ ...DEFAULT_CHART_SETTINGS, ...patch })
const draw = (pool, layout, id, account = null) =>
  writeScoped(drawingsName(pool, layout), account, { items: [{ id }] })
const drawn = (pool, layout, account = null) =>
  readScoped(drawingsName(pool, layout), account, null)?.items.map((d) => d.id) ?? null

it('keeps what was there before layouts existed, as My chart', () => {
  store.set('pulsedex_chart_settings:guest', JSON.stringify({ ema: [20], type: 'line' }))
  store.set(`pulsedex_chart_drawings:${POOL.toLowerCase()}:guest`, JSON.stringify({ items: [{ id: 'old' }] }))
  const chart = openChart(null)
  expect(chart).toMatchObject({ activeId: null, layouts: [], settings: { ema: [20], type: 'line', interval: '1h' } })
  expect(drawn(POOL, null)).toEqual(['old'])
})

it('saves changes into the open layout only', () => {
  saveSettings(null, null, settings({ ema: [9] }))
  addLayout(null, { name: 'Mine', settings: settings({ interval: '5m' }), from: null })
  const { activeId } = openChart(null)
  saveSettings(null, activeId, settings({ interval: '15m', vwap: true }))
  expect(openChart(null).settings).toMatchObject({ interval: '15m', vwap: true, ema: [] })
  expect(selectLayout(null, null).settings).toMatchObject({ interval: '1h', vwap: false, ema: [9] })
  expect(selectLayout(null, activeId).settings.interval).toBe('15m')
})

describe('drawings', () => {
  it('are copied from the chart being saved, for every pool, and then separate', () => {
    draw(POOL, null, 'a')
    draw(OTHER, null, 'b')
    addLayout(null, { name: 'Copy', settings: settings(), from: null })
    const { activeId } = openChart(null)
    expect([drawn(POOL, activeId), drawn(OTHER, activeId)]).toEqual([['a'], ['b']])
    draw(POOL, activeId, 'changed')
    expect(drawn(POOL, null)).toEqual(['a'])
  })

  it('start empty in a starter', () => {
    draw(POOL, null, 'a')
    addStarter(null, 'scalp')
    const { activeId, settings: s } = openChart(null)
    expect(drawn(POOL, activeId)).toBeNull()
    expect(s).toMatchObject({ interval: '5m', vwap: true, ema: [9, 20], trades: true })
  })

  it('go with their layout when it is deleted, and nothing else does', () => {
    draw(POOL, null, 'mine')
    draw(POOL, null, 'theirs', ME)
    addLayout(null, { name: 'One', settings: settings(), from: null })
    const one = openChart(null).activeId
    addLayout(null, { name: 'Two', settings: settings(), from: one })
    const two = openChart(null).activeId
    removeLayout(null, two)
    expect(openChart(null)).toMatchObject({ activeId: null, layouts: [{ name: 'One' }] })
    expect([drawn(POOL, two), drawn(POOL, one), drawn(POOL, null)]).toEqual([null, ['mine'], ['mine']])
    expect(drawn(POOL, null, ME)).toEqual(['theirs'])
  })
})

it('keeps each account to its own layouts', () => {
  addStarter(ME, 'trend')
  expect(openChart(null).layouts).toEqual([])
  expect(openChart(ME).layouts.map((l) => l.name)).toEqual(['Trend'])
})

it('leaves nothing half-made when the browser is full', () => {
  draw(POOL, null, 'a')
  full = (k) => k.includes('chart_layouts')
  expect(addLayout(null, { name: 'X', settings: settings(), from: null })).toMatch(/no room/)
  expect([...store.keys()]).toEqual([`pulsedex_chart_drawings:${POOL.toLowerCase()}:guest`])
})

it('stops at the limit and says so', () => {
  for (let i = 0; i < MAX_LAYOUTS; i++) expect(addStarter(null, 'clean')).toBeNull()
  expect(addStarter(null, 'clean')).toMatch(String(MAX_LAYOUTS))
})

describe('names', () => {
  it('never collide, nor with My chart', () => {
    expect(uniqueLayoutName('  my   chart ', [])).toBe('my chart 2')
    expect(uniqueLayoutName('Scalp', ['scalp', 'Scalp 2'])).toBe('Scalp 3')
    expect(uniqueLayoutName('x'.repeat(40), ['x'.repeat(24)])).toHaveLength(24)
  })
  it('can be kept through a rename', () => {
    addStarter(null, 'clean')
    const { activeId } = openChart(null)
    renameLayout(null, activeId, 'Clean')
    expect(openChart(null).layouts[0].name).toBe('Clean')
  })
})

it('drops damaged layouts and points at nothing missing', () => {
  const out = normalizeLayouts({ active: 'l-gone', items: [{ id: 'bad:id' }, null, { id: 'l-1', settings: { interval: '7y' } }] })
  expect(out).toMatchObject({ active: null, items: [{ id: 'l-1', name: 'Layout', settings: { interval: '1h' } }] })
  expect(normalizeLayouts('nonsense')).toEqual({ active: null, items: [] })
})

it('describes each starter', () => {
  expect(STARTERS.map((s) => describeSettings(s.settings))).toEqual([
    '1H', '5M · VWAP · EMA 9/20 · Trades', '4H · Supertrend · EMA 50/200 · MACD', '1H · Volume profile · Liquidity · Trades',
  ])
})
