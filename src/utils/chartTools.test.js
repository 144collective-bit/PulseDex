import { describe, expect, it } from 'vitest'
import {
  fibPrices, hitTest, measureStats, moveAnchor, normalizeDrawings, positionPoints, positionStats, TOOLS, TOOL_GROUPS,
} from './chartDrawings'
import { axisTime, formatCap, formatDuration, formatPrice } from './chartFormat'
import { tradeMarks } from './chartTrades'
import { createAlert, isHit, normalizeAlerts, parseAmount } from './priceAlerts'
import { resolveSupply } from './tokenSupply'
import { normalizeChartSettings, studyCount } from '../config/chartTools'

const at = (time, price) => ({ time, price })

describe('fibonacci', () => {
  const level = (rows, l) => rows.find((r) => r.level === l).price
  it('retraces back from the end of the move', () => {
    const rows = fibPrices('fib', [at(0, 100), at(1, 200)])
    expect(level(rows, 0)).toBe(200)
    expect(level(rows, 0.618)).toBeCloseTo(138.2)
    expect(level(rows, 1)).toBe(100)
  })
  it('extends the move from the pullback', () => {
    const rows = fibPrices('fibext', [at(0, 100), at(1, 200), at(2, 150)])
    expect(level(rows, 1)).toBe(250)
    expect(level(rows, 1.618)).toBeCloseTo(311.8)
  })
  it('never names a price below zero', () => {
    const rows = fibPrices('fibext', [at(0, 100), at(1, 20), at(2, 50)])
    expect(rows.every((r) => r.price > 0)).toBe(true)
  })
})

describe('positions', () => {
  it('start at two to one, the right way up', () => {
    const [, longTarget, longStop] = positionPoints('long', at(0, 100), 60)
    expect(longTarget.price).toBeGreaterThan(100)
    expect(longStop.price).toBeLessThan(100)
    const short = positionPoints('short', at(0, 100), 60)
    expect(short[1].price).toBeLessThan(100)
    expect(positionStats(short).ratio).toBeCloseTo(2)
  })
  it('cannot have a stop dragged past the entry', () => {
    const long = { tool: 'long', points: positionPoints('long', at(0, 100), 60) }
    expect(moveAnchor(long, 2, at(60, 140))[2].price).toBe(100)
    expect(positionStats(moveAnchor(long, 2, at(60, 140))).ratio).toBeNull()
    expect(moveAnchor(long, 0, at(0, 999))[0].price).toBe(long.points[1].price)
  })
})

describe('the tool list', () => {
  it('reaches every tool from exactly one group, by its own key', () => {
    expect(TOOL_GROUPS.flatMap((g) => g.tools).sort()).toEqual(TOOLS.map((t) => t.id).sort())
    const keys = [...TOOLS.map((t) => t.key), 'v', 'm', 'a']
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('keeps a note through storage, cut to length', () => {
    const [d] = normalizeDrawings([{ id: 'x', tool: 'text', points: [at(1, 1)], text: 'a'.repeat(200) }])
    expect(d.text).toHaveLength(80)
  })
  it('grabs a fib by its levels and a box by its inside', () => {
    const project = (p) => ({ x: p.time, y: p.price })
    const fib = { id: 'f', tool: 'fib', points: [at(0, 100), at(200, 200)] }
    expect(hitTest([fib], 150, 138, project)?.drawing.id).toBe('f')
    const rect = { id: 'r', tool: 'rect', points: [at(0, 0), at(100, 100)] }
    expect(hitTest([rect], 50, 50, project)?.drawing.id).toBe('r')
    expect(hitTest([rect], 150, 50, project)).toBeNull()
  })
})

it('measures a move', () => {
  expect(measureStats([at(0, 100), at(7200, 90)], 3600)).toMatchObject({ change: -10, pct: -10, bars: 2 })
})

describe('chart figures', () => {
  it('prints caps and tiny or negative prices readably', () => {
    expect([442_340_000, 1_234_567, 14.1e12].map(formatCap)).toEqual(['442.3M', '1.235M', '14.10T'])
    expect(formatPrice(-3e-9)).toMatch(/^−0\.0₈3/)
    expect(formatDuration(5400)).toBe('1h 30m')
  })
  it('labels daily candles by their UTC day', () => {
    expect(axisTime(Date.UTC(2026, 11, 28) / 1000, 2, true)).toBe('28')
  })
})

describe('tradeMarks', () => {
  const candles = [0, 1, 2].map((i) => ({ time: i * 3600, close: 2 }))
  const swap = (s, side, baseAmount) => ({ timestamp: new Date(s * 1000).toISOString(), side, baseAmount })
  it('adds up one side of one candle, and drops what has no candle', () => {
    const { marks } = tradeMarks(
      [swap(3700, 'buy', 200), swap(3800, 'buy', 300), swap(99_999, 'buy', 9999), swap(3900, 'sell', 10)],
      candles, 3600
    )
    expect(marks).toEqual([{ index: 1, time: 3600, side: 'buy', usd: 1000, count: 2 }])
  })
  it('shows the biggest there were when none was large', () => {
    const out = tradeMarks([swap(10, 'sell', 1)], candles, 3600)
    expect(out.large).toBe(false)
    expect(out.marks).toHaveLength(1)
  })
})

describe('price alerts', () => {
  const alert = (price, now) => createAlert({ pairAddress: `0x${'A'.repeat(40)}`, symbol: 'X', price, now })
  it('go off in the direction they were set for', () => {
    expect(isHit(alert(2, 1), 1.9)).toBe(false)
    expect(isHit(alert(2, 1), 2.1)).toBe(true)
    expect(isHit(alert(0.5, 1), 0.4)).toBe(true)
    expect(isHit({ ...alert(2, 1), hitAt: 5 }, 3)).toBe(false)
  })
  it('survive storage', () => {
    expect(normalizeAlerts([alert(2, 1), { id: 'bad' }])).toHaveLength(1)
  })
  it('read what people type, and refuse what is ambiguous', () => {
    expect(['0.0000035', '$1,250.5', '480M', '3.5e-6'].map(parseAmount)).toEqual([0.0000035, 1250.5, 480e6, 3.5e-6])
    expect(['', 'abc', '0', '-1', '0,0000035', '1,5'].map(parseAmount)).toEqual([null, null, null, null, null, null])
  })
})

describe('resolveSupply', () => {
  it('uses the listed figure unless the contract rules it out', () => {
    expect(resolveSupply({ marketCap: 90, priceUsd: 1, total: 100 })).toMatchObject({ supply: 90, source: 'listed' })
    expect(resolveSupply({ marketCap: 500, priceUsd: 1, total: 100 })).toMatchObject({ supply: 100, source: 'chain' })
    expect(resolveSupply({ marketCap: null, priceUsd: 1, total: 100 })).toMatchObject({ supply: 100 })
    expect(resolveSupply({ priceUsd: 1 })).toBeNull()
  })
})

describe('chart settings', () => {
  it('keep the new layers, off unless chosen', () => {
    const s = normalizeChartSettings({ vwap: true, unit: 'cap', liquidity: 1, panes: { stoch: true } })
    expect(s).toMatchObject({ vwap: true, ichimoku: false, unit: 'cap', liquidity: true, trades: false })
    expect(studyCount(s)).toBe(2)
    expect(normalizeChartSettings({ unit: 'nonsense' }).unit).toBe('price')
  })
})
