import { describe, expect, it } from 'vitest'
import { STUDY_INKS, THEMES } from './studyThemes'
import {
  DEFAULT_CHART_SETTINGS, EMA_PERIODS, OVERLAYS, PANES, SMA_PERIODS, normalizeChartSettings, studyColors,
} from './chartTools'

const BACKGROUND = '#0b0f18'
const linear = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const light = (hex) => linear(hex).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)

/** What a red- or green-blind eye receives (Machado, Oliveira and Fernandes, 2009). */
const EYES = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
}
/** How far apart two colours look, in OKLab hundredths. */
function apart(a, b, eye = 'usual') {
  const lab = (hex) => {
    const [r, g, bl] = EYES[eye].map((row) => Math.min(1, Math.max(0, row.reduce((s, m, i) => s + m * linear(hex)[i], 0))))
    const [l, m, s] = [
      0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl,
      0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl,
      0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl,
    ].map(Math.cbrt)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }
  const [p, q] = [lab(a), lab(b)]
  return 100 * Math.hypot(...p.map((v, i) => v - q[i]))
}
const pairs = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b]))
const studies = [...OVERLAYS, ...PANES].map((s) => s.id)
const painted = ['candles', ...studies]

describe('indicator themes', () => {
  it('have a colour for every part of every study', () => {
    expect(Object.keys(STUDY_INKS).sort()).toEqual([...studies, 'candles', 'ema', 'sma'].sort())
    for (const theme of THEMES) {
      for (const id of [...painted, 'ema20', 'sma200', 'ema37']) {
        for (const c of Object.values(studyColors(id, { theme: theme.id }))) expect(c).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })
  it('can all be seen on the chart', () => {
    for (const theme of THEMES) {
      for (const id of [...painted, ...EMA_PERIODS.map((e) => `ema${e.period}`), ...SMA_PERIODS.map((e) => `sma${e.period}`)]) {
        for (const c of Object.values(studyColors(id, { theme: theme.id }))) {
          expect((light(c) + 0.05) / (light(BACKGROUND) + 0.05), `${theme.name} ${id} ${c}`).toBeGreaterThan(4.5)
        }
      }
    }
  })
  it('keep the parts of a study apart', () => {
    for (const theme of THEMES) {
      for (const id of painted) {
        for (const [a, b] of pairs(Object.values(studyColors(id, { theme: theme.id })))) {
          expect(apart(a, b), `${theme.name} ${id} ${a} ${b}`).toBeGreaterThan(10)
        }
      }
    }
  })
  it('keep them apart for colour-blind readers in the theme made for them', () => {
    for (const id of painted) {
      for (const [a, b] of pairs(Object.values(studyColors(id, { theme: 'clear' })))) {
        for (const eye of ['protan', 'deutan']) expect(apart(a, b, eye), `${id} ${a} ${b} ${eye}`).toBeGreaterThan(8)
      }
    }
  })
})

describe('candles', () => {
  it('stay green and red in every theme but the colour-blind one', () => {
    for (const { id } of THEMES) {
      const [up, down] = id === 'clear' ? ['#2f9bff', '#ff8a1f'] : ['#00ff9d', '#f43f5e']
      expect(studyColors('candles', { theme: id }), id).toMatchObject({ up, down })
    }
  })
  it('take the reader’s own colours in any theme', () => {
    const settings = normalizeChartSettings({ theme: 'ice', colors: { candles: { up: '#ffffff' } } })
    expect(studyColors('candles', settings)).toMatchObject({ up: '#ffffff', down: '#f43f5e' })
  })
})

describe('the reader’s own colours', () => {
  it('go over the theme, one part at a time', () => {
    const settings = normalizeChartSettings({ theme: 'ice', colors: { macd: { signal: '#ABCDEF' }, ema20: { line: '#123456' } } })
    expect(studyColors('macd', settings)).toMatchObject({ signal: '#abcdef', line: THEMES[1].cyan })
    expect(studyColors('ema20', settings).line).toBe('#123456')
  })
  it('are dropped where they make no sense', () => {
    const colors = {
      macd: { signal: 'red', nothing: '#ffffff' }, ema: { line: '#ffffff' }, ema0: { line: '#ffffff' }, constructor: { line: '#ffffff' },
      rsi: null, junk: { line: '#ffffff' },
    }
    expect(normalizeChartSettings({ theme: 'junk', colors })).toMatchObject({ theme: 'neon', colors: {} })
    expect(normalizeChartSettings({ colors: 'junk' }).colors).toEqual({})
  })
  it('start out as they always were', () => {
    expect(studyColors('ema50', DEFAULT_CHART_SETTINGS).line).toBe('#a78bfa')
    expect(studyColors('supertrend', DEFAULT_CHART_SETTINGS)).toEqual({ up: '#00ff9d', down: '#f43f5e' })
    expect(studyColors('candles', DEFAULT_CHART_SETTINGS)).toEqual({ up: '#00ff9d', down: '#f43f5e', line: '#00e5ff' })
  })
})
