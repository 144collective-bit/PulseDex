import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aggregateSeries, brandAt, brandStops, chartLogo, coreBanner, drawnCloses, largeLogo, tileLines, metricParts, metricPoints, metricTotal } from './homeMarket'
import { CORE_ASSETS } from '../config/coreAssets'
import { coreCard, marketCard, shareText } from './shareCard'

const rows = [
  { id: 'a', symbol: 'A', marketCap: 300, volume24h: 10, liquidityUsd: 5, change24h: 10, supply: 100 },
  { id: 'b', symbol: 'B', marketCap: 100, volume24h: 30, liquidityUsd: 0, change24h: -50, supply: 10 },
  { id: 'c', symbol: 'C', marketCap: 0, volume24h: 0, liquidityUsd: 0, change24h: null, supply: null },
]
const HOUR = 3600
const bar = (hour, close, volume = 1) => ({ time: hour * HOUR, open: close, high: close, low: close, close, volume })

describe('home totals', () => {
  it('adds up, and says nothing when nothing answered', () => {
    expect(metricTotal(rows, 'cap')).toBe(400)
    expect(metricTotal(rows, 'volume')).toBe(40)
    expect(metricTotal([], 'cap')).toBe(null)
    expect(metricTotal([rows[2]], 'change')).toBe(null)
  })

  it('weights the average move by market cap', () => {
    expect(metricTotal(rows, 'change')).toBe(-5)
  })

  it('splits a total into parts, largest first, leaving out the missing', () => {
    const parts = metricParts(rows, 'volume')
    expect(parts.map((p) => [p.asset.id, p.share, p.size])).toEqual([['b', 75, 1], ['a', 25, 1 / 3]])
  })

  it('makes the average move out of points that add back up to it', () => {
    const parts = metricParts(rows, 'change')
    expect(parts.map((p) => [p.asset.id, p.share])).toEqual([['b', -12.5], ['a', 7.5]])
    expect(parts.reduce((sum, p) => sum + p.share, 0)).toBe(metricTotal(rows, 'change'))
  })
})

describe('home history', () => {
  it('keeps the last price through an hour without trades', () => {
    const { times, marketCap, volume } = aggregateSeries([
      { asset: rows[0], candles: [bar(1, 1), bar(2, 2), bar(3, 3)] },
      { asset: rows[1], candles: [bar(1, 5), bar(3, 6), bar(4, 6)] },
    ])
    expect(times).toEqual([1, 2, 3, 4].map((h) => h * HOUR))
    expect(marketCap).toEqual([150, 250, 360, 360])
    expect(volume).toEqual([2, 1, 2, 1])
  })

  it('covers the window asked for and measures the move from its start', () => {
    const candles = Array.from({ length: 100 }, (_, i) => bar(i + 1, i + 1))
    const loaded = [{ asset: rows[0], candles }, { asset: rows[1], candles }]
    const day = aggregateSeries(loaded, 24)
    expect(day.times).toHaveLength(25)
    expect(day.change[0]).toBe(0)
    expect(day.change.at(-1)).toBeCloseTo((100 / 76 - 1) * 100)
  })

  it('runs each token through its own brand colours', () => {
    expect([brandAt('pls', 0), brandAt('pls', 1)]).toEqual(['#00d3ff', '#fa052c'])
    expect(brandStops('new')).toHaveLength(33)
    expect(brandAt('ehex', 0.2)).toBe('#627eea')
    for (const id of ['pls', 'plsx', 'hex', 'ehex', 'inc', 'prvx']) {
      expect(brandStops(id).every(([, color]) => /^#[0-9a-f]{6}$/.test(color))).toBe(true)
    }
  })

  it('draws only what is recent enough, and only what traded', () => {
    const candles = (volume) => Array.from({ length: 100 }, (_, i) => ({ time: (i + 1) * HOUR, close: i + 1, volume }))
    expect(drawnCloses(candles(5), 76 * HOUR)).toEqual({ values: Array.from({ length: 24 }, (_, i) => i + 77), days: 1 })
    expect(drawnCloses(candles(5))).toMatchObject({ days: 4 })
    expect(drawnCloses(candles(5)).values).toHaveLength(100)
    expect(drawnCloses(candles(0))).toBe(null)
    expect(drawnCloses(candles(5).slice(-5))).toBe(null)
    expect(drawnCloses(undefined)).toBe(null)
  })

  it('draws the tiles over every hour, coloured by the last day', () => {
    const times = Array.from({ length: 72 }, (_, i) => (i + 1) * HOUR)
    // Up for two days, then down for one.
    const marketCap = times.map((_, i) => (i < 48 ? 100 + i : 148 - (i - 48)))
    const lines = tileLines({ times, marketCap, volume: times.map(() => 10), change: marketCap.map((v) => v - 100) })
    expect(lines.cap).toMatchObject({ days: 3, rose: false })
    expect(lines.cap.values).toHaveLength(72)
    // Every point is a whole day's trading.
    expect(new Set(lines.volume.values)).toEqual(new Set([240]))
    expect(lines.volume.values).toHaveLength(49)
    expect(tileLines(aggregateSeries([]))).toEqual({ cap: null, volume: null, change: null })
  })

  it('adds volume up into whole bars, leaving out one cut short', () => {
    const times = Array.from({ length: 15 }, (_, i) => (i + 4) * HOUR)
    const bars = metricPoints('volume', times.map(() => 2), times, 168)
    expect(bars).toEqual([{ time: 6 * HOUR, close: 12 }, { time: 12 * HOUR, close: 12 }, { time: 18 * HOUR, close: 2 }])
    expect(metricPoints('cap', null, [], 24)).toBe(null)
  })

  it('draws nothing from a single token', () => {
    expect(aggregateSeries([{ asset: rows[0], candles: [bar(1, 1), bar(2, 1), bar(3, 1)] }]).marketCap).toBe(null)
  })
})

describe('home share images', () => {
  it('names the token as the board does, not as its pool does', () => {
    const asset = { ...rows[0], symbol: 'PLS', name: 'Pulse', priceUsd: 2, burned: 5e9, pair: { baseToken: { symbol: 'WPLS' }, priceUsd: '2' } }
    const card = coreCard({ asset, seconds: 3600, candles: [] })
    expect(card.symbol).toBe('PLS')
    expect(card.stats.at(-1)).toEqual(['Burned', '5.00B'])
  })

  it('says what a total is in its post', () => {
    const card = marketCard({ rows, id: 'change', points: null })
    expect(card.value).toBe('-5.00%')
    expect(card.parts[0]).toMatchObject({ symbol: 'B', shown: '-50.0%' })
    expect(shareText(card)).toBe('PulseChain’s core tokens: -5.00% in 24h, on PulseDEX')
  })
})

describe('largeLogo', () => {
  it('uses our redrawn picture where the market\'s is small, and it ships', () => {
    for (const id of ['plsx', 'hex', 'ehex', 'inc', 'prvx']) {
      const path = largeLogo({ id, logoUrl: 'https://cdn.example/small.png' })
      expect(path).toBe(`/tokens/large/${id}.webp`)
      expect(existsSync(`public${path}`)).toBe(true)
    }
  })

  it('leaves any other token its own', () => {
    expect(largeLogo({ id: 'pls', logoUrl: 'https://cdn.example/pls.png' })).toBe('https://cdn.example/pls.png')
    expect(largeLogo({ id: 'new' })).toBeUndefined()
  })
})

describe('chartLogo', () => {
  it('knows a core token by its contract, in any case', () => {
    expect(chartLogo('0x2B591E99AFE9F32EAA6214F7B7629768C40EEB39')).toBe('/tokens/large/hex.webp')
    expect(chartLogo('0xA1077a294dDE1B09bB078844df40758a5D0f9a27', 'https://cdn.example/pls.png')).toBe('https://cdn.example/pls.png')
  })

  it('gives any other token none, whatever picture it brings', () => {
    expect(chartLogo('0x1111111111111111111111111111111111111111', 'https://cdn.example/hex.png')).toBeUndefined()
    expect(chartLogo(undefined)).toBeUndefined()
  })
})

describe('coreBanner', () => {
  it('has a picture that ships for each core token without its own', () => {
    const drawn = CORE_ASSETS.map((asset) => coreBanner(asset.address)).filter(Boolean)
    expect(drawn).toHaveLength(5)
    expect(drawn.every((path) => existsSync(`public${path}`))).toBe(true)
  })

  it('gives any other token none', () => {
    expect(coreBanner('0x1111111111111111111111111111111111111111')).toBe(null)
    expect(coreBanner(undefined)).toBe(null)
  })
})
