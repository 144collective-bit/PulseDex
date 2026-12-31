import { describe, expect, it } from 'vitest'
import { OVERLAYS, PANES, normalizeChartSettings } from '../../config/chartTools'
import { studyShapes } from '../chart/studies'
import { reaches } from './paintSetup'

const candles = Array.from({ length: 200 }, (_, i) => {
  const close = 10 + Math.sin(i / 7)
  return { time: i * 3600, open: 10 + Math.sin((i - 1) / 7), high: close + 0.3, low: close - 0.3, close, volume: 5 + (i % 9) }
})
const card = candles.slice(-64)
const [start, end] = [card[0].time, card.at(-1).time]
const at = (tool, ...points) => ({ tool, points: points.map(([time, price]) => ({ time, price })) })

describe('which drawings reach a share card', () => {
  it('goes by price for a level and by time for a time line', () => {
    expect(reaches(at('hline', [0, 10]), card)).toBe(true)
    expect(reaches(at('hline', [end, 40]), card)).toBe(false)
    expect(reaches(at('vline', [start + 3600, 40]), card)).toBe(true)
    expect(reaches(at('vline', [0, 10]), card)).toBe(false)
  })

  it('keeps a line that only crosses the card, and an old ray that runs on to it', () => {
    expect(reaches(at('trend', [0, 9], [end + 9e5, 11]), card)).toBe(true)
    expect(reaches(at('trend', [0, 9], [3600, 11]), card)).toBe(false)
    expect(reaches(at('ray', [0, 9], [3600, 11]), card)).toBe(true)
  })
})

describe('the indicators on a share card', () => {
  const all = normalizeChartSettings({
    ema: [9], sma: [20],
    ...Object.fromEntries(OVERLAYS.map((o) => [o.id, true])),
    panes: Object.fromEntries(PANES.map((p) => [p.id, true])),
  })

  it('has every one the chart can show, but volume', () => {
    const { overlays, panes, profile } = studyShapes(candles, all, '1h')
    expect(overlays.map((s) => s.id)).toEqual(['ema9', 'sma20', ...OVERLAYS.map((o) => o.id).filter((id) => id !== 'profile')])
    expect(profile.label).toBe('Volume profile')
    expect(panes.map((s) => s.id)).toEqual(PANES.map((p) => p.id).filter((id) => id !== 'volume'))
    for (const s of [...overlays, ...panes]) expect(s.lines[0].points.length, s.id).toBeGreaterThan(0)
  })

  it('leaves out what is hidden, and names them before there are candles', () => {
    const { overlays, panes } = studyShapes([], { ...all, hidden: ['ema9', 'rsi'] }, '1h')
    expect(overlays.map((s) => s.label)).not.toContain('EMA 9')
    expect(panes.map((s) => s.id)).not.toContain('rsi')
  })

  it('has none for a chart nobody has added to', () => {
    expect(studyShapes(candles, normalizeChartSettings({}), '1h')).toEqual({ overlays: [], panes: [], profile: null })
  })
})
