import { describe, expect, it } from 'vitest'
import fixture from './fixtures.indicators.json'
import {
  atr, ema, ichimoku, macd, rsi, stochastic, supertrend, volumeProfile, vwap, vwapAnchor,
} from './indicators'

const candles = fixture.candles.map(([open, high, low, close, volume], i) => ({
  time: 1_700_000_000 + i * 3600, open, high, low, close, volume,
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
    const s = stochastic(candles)
    close(last(s.k), want.k)
    close(last(s.d), want.d)
  })
})

describe('vwap', () => {
  const bar = (time, price, volume) => ({ time, open: price, high: price, low: price, close: price, volume })
  it('weights by volume and starts again each UTC day', () => {
    const out = vwap([bar(86_000, 1, 1), bar(86_100, 4, 2), bar(86_400, 10, 5)])
    expect(out.map((p) => p.value)).toEqual([1, 3, 10])
  })
  it('restarts less often on longer candles', () => {
    expect(['15m', '4h', '1d'].map(vwapAnchor)).toEqual(['day', 'week', 'month'])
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
  it('has nothing to say about a flat line', () => {
    expect(volumeProfile([{ high: 1, low: 1, open: 1, close: 1, volume: 5 }])).toBeNull()
  })
})
