import { describe, expect, it } from 'vitest'
import { bucket, niceTicks, plot, smoothPath, tidy } from './pulseChart'

describe('pulse chart', () => {
  it('folds candles without losing a high, a low or any volume', () => {
    const c = (time, open, high, low, close) => ({ time, open, high, low, close, volume: 1 })
    expect(bucket([c(0, 1, 5, 1, 2), c(60, 2, 3, 0.5, 3), c(120, 3, 4, 3, 4)], 120)).toEqual([
      { time: 0, open: 1, high: 5, low: 0.5, close: 3, volume: 2 },
      { time: 120, open: 3, high: 4, low: 3, close: 4, volume: 1 },
    ])
  })

  it('picks round numbers inside the range', () => {
    expect(niceTicks(0, 45, 4)).toEqual([0, 20, 40])
    expect(niceTicks(-3, 1, 4)).toEqual([-3, -2, -1, 0, 1])
    expect(niceTicks(5, 5)).toEqual([5])
    expect(niceTicks(0.0000031, 0.0000033).every((t) => t >= 0.0000031 && t <= 0.00000331)).toBe(true)
  })

  it('tidies axis labels without changing what they say', () => {
    expect(['$600.00M', '$1.50M', '$100', '$0.001100', '+2.00%', '$0', '$0.0₅3190'].map(tidy))
      .toEqual(['$600M', '$1.5M', '$100', '$0.0011', '+2%', '$0', '$0.0₅3190'])
  })

  it('draws a curve that never passes its own points', () => {
    const path = smoothPath([[0, 0], [10, 10], [20, 10], [30, 0]])
    const ys = path.match(/-?[\d.]+/g).filter((_, i) => i % 2 === 1).map(Number)
    expect(Math.max(...ys)).toBeLessThanOrEqual(10)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
  })

  it('gives a flat or single price a place to sit', () => {
    const box = { x: 0, y: 0, w: 100, h: 100 }
    for (const data of [[{ close: 1 }], [{ close: 2 }, { close: 2 }]]) {
      expect(plot(data, box, 'line').points.flat().every(Number.isFinite)).toBe(true)
    }
  })
})
