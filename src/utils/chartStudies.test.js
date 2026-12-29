import { describe, expect, it } from 'vitest'
import fixture from './fixtures.indicators.json'
import tv from './fixtures.tradingview.json'
import {
  adx, atr, bollinger, cci, ema, ichimoku, macd, mfi, obv, parabolicSar, rsi, sma, smaOf, stochastic, supertrend,
  volumeProfile, vwap, vwapAnchor, williamsR,
} from './indicators'
import { breakAtFlips, histogramShades } from '../components/chart/studies'

const candles = fixture.candles.map(([open, high, low, close, volume], i) => ({
  time: 1_699_999_200 + i * 3600, open, high, low, close, volume,
}))

/**
 * Against TA-Lib, on prices of three millionths of a dollar.
 *
 * The scale is part of the test: arithmetic that is fine at 100 can lose its
 * last useful digits down here, and most PulseChain tokens live down here.
 */
describe('studies agree with TA-Lib', () => {
  const close = (value, want) => expect(Math.abs(value / want - 1)).toBeLessThan(1e-4)
  const last = (points) => points.at(-1).value
  const want = fixture.reference

  it('EMA, RSI and ATR', () => {
    close(last(ema(candles, 20)), want.ema20)
    close(last(rsi(candles, 14)), want.rsi)
    close(last(atr(candles, 14)), want.atr)
  })
  it('MACD, its signal and its histogram', () => {
    const m = macd(candles)
    close(last(m.macd), want.macd)
    close(last(m.signal), want.signal)
    close(last(m.histogram), want.histogram)
  })
  it('stochastic', () => {
    const s = stochastic(candles, 14, 3, 3)
    close(last(s.k), want.k)
    close(last(s.d), want.d)
  })
})

/*
 * The same bars TradingView's own engine gives a figure on, and the same figure.
 *
 * Early bars matter most: that is where packages part ways over how an average
 * starts, and on a token launched this morning they are all the bars there are.
 */
describe('studies agree with TradingView', () => {
  const m = macd(candles)
  const wide = macd(candles, 5, 35, 5)
  const bb = bollinger(candles)
  const fast = stochastic(candles)
  const slow = stochastic(candles, 14, 3, 3)
  const st = supertrend(candles)
  const day = vwap(candles).filter((p) => !p.partial)
  const ich = ichimoku(candles)
  const dmi = adx(candles)
  const edge = (key) =>
    ich.cloud.filter((p) => p[key] !== null).map((p) => ({ time: candles[0].time + (p.index - 25) * 3600, value: p[key] }))

  const ours = {
    sma20: sma(candles, 20), ema9: ema(candles, 9), ema50: ema(candles, 50), bbu: bb.upper, bbl: bb.lower,
    rsi14: rsi(candles), rsima: smaOf(rsi(candles), 14), macd: m.macd, signal: m.signal, hist: m.histogram,
    macdB: wide.macd, signalB: wide.signal, k1: fast.k, d1: fast.d, k3: slow.k, d3: slow.d, atr14: atr(candles),
    st, dir: st.map((p) => ({ time: p.time, value: p.up ? -1 : 1 })), stB: supertrend(candles, 7, 2),
    sar: parabolicSar(candles), sarB: parabolicSar(candles, 0.05, 0.03, 0.5), vwapD: day,
    vwapU: day.map((p) => ({ time: p.time, value: p.value + p.deviation })), conv: ich.conversion, base: ich.base,
    leadA: edge('a'), leadB: edge('b'), obv: obv(candles), cci: cci(candles), willr: williamsR(candles),
    mfi: mfi(candles), plus: dmi.plus, minus: dmi.minus, adx: dmi.adx,
    volma: smaOf(candles.map((c) => ({ time: c.time, value: c.volume })), 20),
  }

  it.each(Object.keys(tv.values))('%s', (name) => {
    const at = new Map(ours[name].map((p) => [p.time, p.value]))
    tv.bars.forEach((bar, i) => {
      const want = tv.values[name][i]
      const got = at.get(candles[bar].time) ?? null
      if (want === null) expect(got, `bar ${bar}`).toBeNull()
      else expect(Math.abs(got - want), `bar ${bar}: ${got}`).toBeLessThanOrEqual(Math.abs(want) * 1e-7 + 1e-15)
    })
  })
})

describe('studies on awkward candles', () => {
  const flat = Array.from({ length: 40 }, (_, i) => ({
    time: i * 3600, open: 3, high: 3, low: 3, close: 3, volume: i % 2,
  }))
  it('never print a figure that is not a number', () => {
    const lines = [
      ...Object.values(macd(flat)), ...Object.values(stochastic(flat)), ...Object.values(adx(flat)), rsi(flat),
      atr(flat), supertrend(flat), parabolicSar(flat), cci(flat), williamsR(flat), mfi(flat), obv(flat), vwap(flat),
    ]
    for (const line of lines) expect(line.every((p) => Number.isFinite(p.value))).toBe(true)
  })
  it('have nothing to say about no candles, rather than throwing', () => {
    for (const study of [atr, supertrend, parabolicSar, cci, williamsR, mfi, obv, vwap, rsi]) expect(study([])).toEqual([])
    for (const study of [macd, stochastic, adx, ichimoku]) expect(Object.values(study([])).flat()).toEqual([])
  })
})

describe('how studies are drawn', () => {
  it('shades MACD bars by side of zero and whether they are still growing', () => {
    const shades = histogramShades([1, 2, 1, -1, -2, -1].map((value) => ({ value }))).map((p) => p.color)
    const [, strongUp, paleUp, strongDown, strongDown2, paleDown] = shades
    expect(new Set([strongUp, paleUp, strongDown, paleDown]).size).toBe(4)
    expect(strongDown2).toBe(strongDown)
  })
  it('leaves a gap where a trailing stop changes side', () => {
    const line = [true, true, false, false].map((up) => ({ up, color: up ? 'g' : 'r' }))
    expect(breakAtFlips(line).map((p) => p.color)).toEqual(['g', 'transparent', 'r', 'r'])
  })
})

describe('vwap', () => {
  const bar = (time, price, volume) => ({ time, open: price, high: price, low: price, close: price, volume })
  it('weights by volume and starts again each UTC day', () => {
    const out = vwap([bar(86_000, 1, 1), bar(86_100, 4, 2), bar(86_400, 10, 5)])
    expect(out.map((p) => p.value)).toEqual([1, 3, 10])
  })
  it('restarts when it is told to, and never on every candle', () => {
    expect(['15m', '4h', '1d'].map((i) => vwapAnchor(i))).toEqual(['day', 'day', 'month'])
    expect(vwapAnchor('1d', 'week')).toBe('week')
  })
  it('says when the first session was joined halfway', () => {
    const bars = [bar(86_400 * 3 - 60, 1, 1), bar(86_400 * 3, 2, 1)]
    expect(vwap(bars).map((p) => p.partial)).toEqual([true, false])
    expect(vwap(bars, 'day', { whole: true })[0].partial).toBe(false)
    expect(vwap([bar(86_400, 1, 1)])[0].partial).toBe(false)
  })
  it('measures how far trades sat from the average', () => {
    expect(vwap([bar(0, 1, 1), bar(60, 3, 1)]).at(-1)).toMatchObject({ value: 2, deviation: 1 })
  })
  it('says nothing before anything has traded', () => {
    expect(vwap([bar(0, 1, 0)])).toEqual([])
  })
})

describe('supertrend', () => {
  it('sits under a rise and over a fall', () => {
    for (const p of supertrend(candles)) {
      const c = candles.find((x) => x.time === p.time)
      if (p.up) expect(p.value).toBeLessThanOrEqual(c.close)
      else expect(p.value).toBeGreaterThanOrEqual(c.close)
    }
  })
})

describe('ichimoku', () => {
  it('draws the cloud ahead of the candles and the lagging line behind', () => {
    const out = ichimoku(candles)
    expect(out.cloud.at(-1).index).toBe(candles.length - 1 + 25)
    expect(out.lagging.at(-1)).toEqual({ time: candles.at(-26).time, value: candles.at(-1).close })
  })
})

describe('volumeProfile', () => {
  it('accounts for every dollar traded', () => {
    const { bins } = volumeProfile(candles, 30)
    const placed = bins.reduce((sum, b) => sum + b.up + b.down, 0)
    expect(placed).toBeCloseTo(candles.reduce((sum, c) => sum + c.volume, 0), 4)
  })
  it('grows the value area from the busiest row towards the busier side', () => {
    // One candle a row: 10, 20, 50, 30, 5 of volume. 70% of 115 is 80.5.
    const rows = [10, 20, 50, 30, 5].map((volume, i) => ({ open: i, close: i + 1, low: i, high: i + 1, volume }))
    expect(volumeProfile(rows, 5, 70)).toMatchObject({ poc: 2, low: 1, high: 3 })
    expect(volumeProfile(rows, 5, 60)).toMatchObject({ low: 2, high: 3 })
    expect(volumeProfile(rows, 5, 100)).toMatchObject({ low: 0, high: 4 })
  })
  it('has nothing to say about a flat line', () => {
    expect(volumeProfile([{ high: 1, low: 1, open: 1, close: 1, volume: 5 }])).toBeNull()
  })
})
