import { describe, expect, it } from 'vitest'
import {
  barStep, channelOffset, createDrawing, DEFAULT_FIB, DEFAULT_STYLE, DRAWING_COLORS, DRAWING_GRADIENTS, FIB_LEVELS,
  FIB_PRIORITY, spreadLabels, styleOptions, logicalAtTime, timeAtLogical,
  fibPrices, hitTest, measureStats, moveAnchor, normalizeDrawings, positionPoints, positionStats, TOOLS, TOOL_GROUPS,
} from './chartDrawings'
import { barScale } from './chartScale'
import { axisTime, formatCap, formatDuration, formatPrice } from './chartFormat'
import { tradeMarks } from './chartTrades'
import {
  createAlert, createStudyAlert, describeStudyAlert, isHit, normalizeAlerts, parseAmount, sameStudyAlert, setRepeat,
  settle, studyCrossing,
} from './priceAlerts'
import { macd, rsi, stochastic, supertrend } from './indicators'
import { resolveSupply } from './tokenSupply'
import { extraPaneHeight, fitParam, normalizeChartSettings, studyCount, studyLabel, OVERLAYS, PANES } from '../config/chartTools'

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

describe('on a pool with quiet spells', () => {
  // Hourly, with nothing traded at 2, 3 or 6.
  const candles = [0, 1, 4, 5, 7].map((h) => ({ time: h * 3600, volume: h + 1 }))
  it('counts the candles there are, not the hours', () => {
    expect(measureStats([at(3600, 100), at(5 * 3600, 90)], candles)).toEqual({
      change: -10, pct: -10, seconds: 4 * 3600, bars: 2, volume: 2 + 5 + 6,
    })
  })
  it('spaces what is drawn past the last candle by the real step', () => {
    expect(barStep(candles)).toBe(3600)
    expect(timeAtLogical(candles, 6)).toBe(9 * 3600)
  })
  it('turns a place on the chart into a time and back', () => {
    for (const l of [-3.5, 0, 0.4, 1.7, 4, 9.25]) expect(logicalAtTime(candles, timeAtLogical(candles, l))).toBeCloseTo(l, 9)
  })
})

describe('drawings land where they were put', () => {
  const project = (p) => ({ x: p.time, y: p.price })
  it("runs a channel's second rail through the third click", () => {
    const pts = [at(0, 100), at(100, 200), at(50, 100)].map(project)
    expect(channelOffset(pts)).toBe(-50)
    const channel = { id: 'c', tool: 'channel', points: [at(0, 100), at(100, 200), at(50, 100)] }
    expect(hitTest([channel], 80, 130, project)?.drawing.id).toBe('c')
  })
  it('keeps the fib levels chosen, and never none', () => {
    const points = [at(0, 100), at(1, 200)]
    const d = createDrawing('fib', points, { levels: [0.5, 0, 9] })
    expect(d.levels).toEqual([0, 0.5])
    expect(fibPrices('fib', points, d.levels).map((l) => l.price)).toEqual([200, 150])
    const [none, old] = normalizeDrawings([{ ...d, levels: [] }, { id: 'old', tool: 'fib', points }])
    expect([none.levels, old.levels]).toEqual([DEFAULT_FIB, DEFAULT_FIB])
    expect(createDrawing('trend', points, { levels: [0] }).levels).toBeUndefined()
  })
})

describe('bar positions', () => {
  it('are where the chart puts its own candles', () => {
    // The library's sum for a 600px plot, 10px a bar, last bar 99, 4 of room.
    const [width, spacing, right] = [600, 10, 103]
    const own = (i) => width - (right - i + 0.5) * spacing - 1
    const bars = barScale({ width: () => width, getVisibleLogicalRange: () => ({ from: right - width / spacing + 1, to: right }) })
    for (const i of [44, 60, 99, 103]) expect(bars.xAt(i)).toBeCloseTo(own(i), 9)
    expect(bars.logicalAt(bars.xAt(71.3))).toBeCloseTo(71.3, 9)
    expect(barScale({ width: () => 0, getVisibleLogicalRange: () => null })).toBeNull()
  })
})

describe('how a drawing looks', () => {
  const points = [at(0, 100), at(1, 200)]
  it('starts with a blend, and older drawings keep the one colour they had', () => {
    expect(createDrawing('trend', points, DEFAULT_STYLE)).toMatchObject({ color: '#00e5ff', color2: '#a78bfa', ends: 'none' })
    const [old] = normalizeDrawings([{ id: 'o', tool: 'trend', points, color: '#fbbf24', width: 2, lineStyle: 'dashed' }])
    expect(old).toMatchObject({ color: '#fbbf24', color2: null, width: 2, lineStyle: 'dashed', fill: 0.12 })
  })
  it('survives storage, and drops what it does not know', () => {
    const d = createDrawing('rect', points, { color: '#ff7ac6', color2: '#a78bfa', fill: 0, ends: 'both' })
    expect(normalizeDrawings([d])).toEqual([d])
    expect(normalizeDrawings([{ ...d, color2: 'red', fill: 9, ends: 'x' }])[0]).toMatchObject({ color2: null, fill: 0.12, ends: 'none' })
  })
  it('offers each tool only what it can use', () => {
    for (const t of TOOLS) expect(Array.isArray(styleOptions(t.id))).toBe(true)
    expect(styleOptions('measure')).toEqual([])
    expect(styleOptions(null)).toContain('color')
  })
  it('can pair any blend it offers, and rank any level', () => {
    for (const g of DRAWING_GRADIENTS) for (const c of g.colors) expect(DRAWING_COLORS).toContain(c)
    expect([...FIB_PRIORITY].sort((a, b) => a - b)).toEqual(FIB_LEVELS.map((l) => l.level))
  })
})

describe('labels', () => {
  const items = (...ys) => ys.map((y, rank) => ({ y, rank }))
  const apart = (out, gap) => out.every((l, i) => !i || l.at - out[i - 1].at >= gap - 1e-9)
  it('stay on what they name when there is room', () => {
    expect(spreadLabels(items(10, 50, 90), 17, 0, 200).map((l) => l.at)).toEqual([10, 50, 90])
  })
  it('never overlap and never leave the plot', () => {
    for (const ys of [[50, 52, 54], [0, 1, 2, 3], [198, 199, 200], [10, 20, 100, 101, 180, 199], [5, 400, -80]]) {
      const out = spreadLabels(items(...ys), 17, 0, 200)
      expect(apart(out, 17)).toBe(true)
      expect(out.every((l) => l.at >= -1e-9 && l.at <= 200 + 1e-9)).toBe(true)
    }
  })
  it('give up the least important first', () => {
    const out = spreadLabels(items(...Array.from({ length: 10 }, (_, i) => 100 + i)), 17, 0, 200)
    expect(out.length).toBeLessThan(10)
    expect(out.map((l) => l.rank).sort()).toEqual(out.map((_, i) => i))
    expect(spreadLabels([], 17, 0, 200)).toEqual([])
  })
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

describe('indicator alerts', () => {
  // Falls for a while, then climbs, so both studies cross on the way back up.
  const candles = Array.from({ length: 90 }, (_, i) => ({ time: i * 3600, close: 100 + Math.abs(i - 55) + (i % 3) }))
  const made = (over) => ({
    ...createStudyAlert({
      kind: 'rsi', pairAddress: `0x${'A'.repeat(40)}`, symbol: 'X', interval: '1h', direction: 'up', level: 60,
      params: { length: 14, average: 14 }, ...over,
    }),
    since: 0,
  })
  const macdAlert = made({ kind: 'macd', params: { fast: 12, slow: 26, signal: 9 } })
  const later = 200 * 3600

  it('go off on the candle that crossed', () => {
    const line = rsi(candles, 14)
    const i = line.findIndex((p, n) => n && p.value > 60 && line[n - 1].value <= 60)
    expect(studyCrossing(made(), candles, later)).toBe(line[i].time)

    const bars = macd(candles).histogram
    const j = bars.findIndex((p, n) => n && p.value > 0 && bars[n - 1].value <= 0)
    expect(studyCrossing(macdAlert, candles, later)).toBe(bars[j].time)
  })
  it('wait for the candle to finish, and ignore what came before them', () => {
    const when = studyCrossing(made(), candles, later)
    expect(studyCrossing(made(), candles, when + 3599)).toBeNull()
    expect(studyCrossing(made(), candles, when + 3600)).toBe(when)
    expect(studyCrossing({ ...made(), since: later }, candles, later)).toBeNull()
  })
  // Up and down in waves, so there is more than one of everything.
  const waves = Array.from({ length: 160 }, (_, i) => {
    const close = 100 + Math.sin(i / 9) * 20 + (i % 4)
    return { time: i * 3600, open: close, close, high: close + 1, low: close - 1, volume: 1 }
  })
  const superAlert = made({ kind: 'supertrend', params: { length: 10, mult: 1.5 } })
  const stochAlert = made({ kind: 'stoch', params: { length: 14, smooth: 1, signal: 3 } })

  it('hear Supertrend turn, each way', () => {
    const flipped = supertrend(waves, 10, 1.5).filter((p, i, all) => i && p.up !== all[i - 1].up)
    expect(flipped.length).toBeGreaterThan(3)
    expect(studyCrossing(superAlert, waves, later)).toBe(flipped.find((p) => p.up).time)
    expect(studyCrossing({ ...superAlert, direction: 'down' }, waves, later)).toBe(flipped.find((p) => !p.up).time)
  })
  it('hear Stochastic cross only where the chart marks it', () => {
    const { k, d } = stochastic(waves, 14, 1, 3)
    const at = (line, time) => line.find((p) => p.time === time).value
    for (const direction of ['up', 'down']) {
      const on = studyCrossing({ ...stochAlert, direction }, waves, later)
      const sign = direction === 'up' ? 1 : -1
      expect((at(k, on) - at(d, on)) * sign).toBeGreaterThan(0)
      const before = at(k, on - 3600)
      expect(direction === 'up' ? before <= 20 : before >= 80).toBe(true)
    }
    // Straight up: overbought the whole way, and never a cross up to report.
    const climb = waves.map((c, i) => ({ ...c, close: 100 + i, high: 101 + i, low: 99 + i }))
    expect(studyCrossing(stochAlert, climb, later)).toBeNull()
  })
  it('go off once, or at every turn from the last one on', () => {
    const first = studyCrossing(superAlert, waves, later)
    expect(settle(superAlert, first, 7)).toMatchObject({ hitAt: 7, since: 0 })

    let every = setRepeat(superAlert, true)
    const heard = []
    for (let hour = 1; hour <= 170; hour += 1) {
      const on = studyCrossing(every, waves, hour * 3600)
      if (on === null) continue
      heard.push(on)
      every = settle(every, on)
      expect(every).toMatchObject({ hitAt: null, lastAt: on })
    }
    const line = supertrend(waves, 10, 1.5)
    expect(heard).toEqual(line.filter((p, i) => i && p.up && !line[i - 1].up).map((p) => p.time))
    // Asleep through all of it, only the latest is worth saying.
    expect(studyCrossing(setRepeat(superAlert, true), waves, later)).toBe(heard.at(-1))
  })
  it('start again from now when a finished one is asked to repeat', () => {
    expect(setRepeat({ ...superAlert, hitAt: 5 }, true, 9000)).toMatchObject({ hitAt: null, since: 9, repeat: true })
    expect(setRepeat({ ...superAlert, hitAt: 5 }, false)).toMatchObject({ hitAt: 5, repeat: false })
  })
  it('know when two are the same', () => {
    expect(sameStudyAlert(superAlert, { ...superAlert, id: 'other', repeat: true })).toBe(true)
    expect(sameStudyAlert(superAlert, { ...superAlert, direction: 'down' })).toBe(false)
    expect(sameStudyAlert(macdAlert, { ...macdAlert, params: { fast: 5, slow: 26, signal: 9 } })).toBe(false)
  })
  it('are never mistaken for a price', () => {
    expect(isHit(made(), 999)).toBe(false)
  })
  it('survive storage, and are dropped when they make no sense', () => {
    const all = [made(), macdAlert, setRepeat(superAlert, true), stochAlert]
    expect(normalizeAlerts(all)).toEqual(all)
    const broken = [{ level: 100 }, { interval: '7m' }, { params: {} }, { kind: 'constructor' }, { interval: 'toString' }, { kind: 'supertrend', params: { length: 10, mult: 0 } }, { since: null }]
    expect(normalizeAlerts(broken.map((b) => ({ ...made(), ...b })))).toEqual([])
  })
  it('say what they are waiting for', () => {
    expect(describeStudyAlert(made())).toBe('RSI 14 above 60 on 1H')
    expect(describeStudyAlert(macdAlert)).toBe('MACD crosses up on 1H')
    expect(describeStudyAlert({ ...superAlert, direction: 'down' })).toBe('Supertrend 10/1.5 turns to Sell on 1H')
    expect(describeStudyAlert(stochAlert)).toBe('Stochastic 14/1/3 crosses up while oversold on 1H')
  })
  it('keep alerts set before there were kinds', () => {
    const { kind, ...old } = createAlert({ pairAddress: `0x${'a'.repeat(40)}`, symbol: 'X', price: 2, now: 1 })
    expect(kind).toBe('price')
    expect(normalizeAlerts([old])[0].kind).toBe('price')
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
  it("start every study from TradingView's numbers", () => {
    const s = normalizeChartSettings({})
    expect(['bollinger', 'supertrend', 'rsi', 'macd', 'stoch', 'atr'].map((id) => studyLabel(id, s))).toEqual([
      'Bollinger 20/2', 'Supertrend 10/3', 'RSI 14', 'MACD 12/26/9', 'Stochastic 14/1/3', 'ATR 14',
    ])
  })
  it('keep changed numbers, hold them in range, and drop nonsense', () => {
    const { params } = normalizeChartSettings({
      params: { macd: { fast: 5, slow: 99_999, signal: 'x' }, vwap: { anchor: 'year', bands: 1.5 } },
    })
    expect(params.macd).toEqual({ fast: 5, slow: 500, signal: 9 })
    expect(params.vwap).toEqual({ anchor: 'day', bands: 1.5 })
    const again = normalizeChartSettings({ params })
    expect(again.params).toEqual(params)
    expect(fitParam({ min: 1, max: 9, step: 1 }, '')).toBeNull()
  })
  it('carry over an RSI length chosen before the rest could be', () => {
    expect(normalizeChartSettings({ rsiPeriod: 21 }).params.rsi.length).toBe(21)
  })
  it('take any length of average, up to eight', () => {
    expect(normalizeChartSettings({ ema: [21, 7, 21, 1, 9999, 3.5, '8'] }).ema).toEqual([7, 21])
    expect(normalizeChartSettings({ sma: [2, 3, 4, 5, 6, 7, 8, 9, 10] }).sma).toHaveLength(8)
  })
  it('give every study its own id', () => {
    const ids = [...OVERLAYS, ...PANES].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the room panes ask a phone for', () => {
  it('counts what is under the candles, but not volume', () => {
    const none = Object.fromEntries(PANES.map((p) => [p.id, p.id === 'volume']))
    expect(extraPaneHeight({ panes: none })).toBe(0)
    expect(extraPaneHeight({ panes: { ...none, rsi: true, macd: true } })).toBe(102 + 112 + 2)
    expect(extraPaneHeight(undefined)).toBe(0)
  })
})
