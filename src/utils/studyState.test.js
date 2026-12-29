import { describe, expect, it } from 'vitest'
import { crossings, flips, studyState } from './studyState'
import { OVERLAYS, PANES, normalizeChartSettings } from '../config/chartTools'

const at = (...values) => values.map((value) => ({ value }))
const says = (kind, points, price) => studyState(kind, points, price)?.text

describe('what a study amounts to', () => {
  it('calls the stretched ones at their own levels', () => {
    for (const [kind, high, low] of [['rsi', 70, 30], ['stoch', 80, 20], ['mfi', 80, 20], ['cci', 100, -100], ['willr', -20, -80]]) {
      expect(says(kind, at(high))).toBe('Overbought')
      expect(says(kind, at(high - 0.1))).toBe('Neutral')
      expect(says(kind, at(low))).toBe('Oversold')
    }
  })
  it('reads price against bands and cloud', () => {
    expect([11, 5.5, 4.5, 1].map((p) => says('bollinger', at(5, 10, 2), p)))
      .toEqual(['Above the bands', 'Upper half', 'Lower half', 'Below the bands'])
    expect([9, 5, 1].map((p) => says('ichimoku', at(0, 0, 4, 6), p)))
      .toEqual(['Above the cloud', 'In the cloud', 'Below the cloud'])
  })
  it('names a trend only when ADX says there is one', () => {
    expect(says('adx', at(24.9, 30, 10))).toBe('No clear trend')
    expect(says('adx', at(25, 30, 10))).toBe('Strong uptrend')
    expect(says('adx', at(25, 10, 30))).toBe('Strong downtrend')
  })
  it('follows a trailing stop to whichever side it is on', () => {
    expect(says('supertrend', [{ value: 1, up: true }])).toBe('Uptrend')
    expect(says('sar', [{ value: 1, up: false }])).toBe('Downtrend')
  })
  it('puts volume and range in proportion', () => {
    expect(studyState('volume', at(30, 15))).toEqual({ text: '2.0× average', tone: 'hot' })
    expect(says('atr', at(0.05), 2)).toBe('2.5% of price')
  })
  it('has nothing to say before there are figures', () => {
    for (const { id } of [...OVERLAYS, ...PANES]) expect(studyState(id, [], 1)).toBeNull()
    expect(says('ichimoku', at(1, 1), 1)).toBeUndefined()
    expect(says('volume', at(5))).toBeUndefined()
  })
})

describe('turning points', () => {
  const run = (values) => values.map((value, index) => ({ index, value }))
  it('puts a cross where the lines meet, between bars', () => {
    expect(crossings(run([0, 2]), run([1, 1]))).toEqual([{ index: 0.5, value: 1, up: true, on: 1 }])
  })
  it('does not count a touch, and counts a cross that rests on the line once', () => {
    expect(crossings(run([2, 1, 2]), run([1, 1, 1]))).toEqual([])
    expect(crossings(run([2, 1, 0]), run([1, 1, 1]))).toMatchObject([{ index: 1, value: 1, up: false }])
  })
  it('starts where both lines have begun', () => {
    expect(crossings(run([0, 0, 2]), [{ index: 1, value: 1 }, { index: 2, value: 1 }])).toHaveLength(1)
  })
  it('finds the bars a stop changed side on, and not the first', () => {
    expect(flips([true, true, false, true].map((up, index) => ({ up, index }))).map((p) => p.index)).toEqual([2, 3])
  })
})

describe('hidden studies', () => {
  it('are kept while they are on, and forgotten with them', () => {
    const set = { ema: [9], supertrend: true, hidden: ['ema9', 'supertrend', 'rsi', 'junk'] }
    expect(normalizeChartSettings(set).hidden).toEqual(['ema9', 'supertrend'])
    expect(normalizeChartSettings({ ...set, supertrend: false }).hidden).toEqual(['ema9'])
    expect(normalizeChartSettings({ hidden: 'all' }).hidden).toEqual([])
  })
})
