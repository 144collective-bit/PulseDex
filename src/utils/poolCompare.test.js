import { describe, expect, it } from 'vitest'
import { classicPool, depthTo, tradeThrough } from './liquidityDepth'
import { arrangePools, describePools, holdsBoth, mergePools, partnersOf, pickPools, ratioLine, tryTrade, warningsFor } from './poolCompare'

const T = `0x${'a'.repeat(40)}`
const token = { address: T, symbol: 'TKN', name: 'Token' }
const coin = (n, symbol) => ({ address: `0x${String(n).repeat(40)}`, symbol, name: symbol })
const [WPLS, DAI, COPY] = [coin(1, 'WPLS'), coin(2, 'DAI'), coin(3, 'DAI')]
const pair = (n, over = {}) => ({
  pairAddress: `0x${'0'.repeat(38)}${n}F`, dexId: 'pulsex', labels: ['v2'], baseToken: token, quoteToken: WPLS,
  priceUsd: '2', priceNative: '4', liquidity: { usd: 50_000, base: 1, quote: 2 }, volume: { h24: 100 },
  txns: { h24: { buys: 30, sells: 20 } }, priceChange: { h24: 5 }, pairCreatedAt: 1, ...over,
})

describe('a trade through a pool', () => {
  it('agrees with x*y=k', () => {
    // 1,000 tokens against $1,000. Paying $250 takes 200 and leaves the price at 1.5625.
    const buy = tradeThrough(classicPool(1000), 250, 'buy')
    expect(buy.value).toBeCloseTo(200, 9)
    expect(buy.move).toBeCloseTo(0.5625, 9)
    // Handing over 250 takes $200 and leaves it at 0.64.
    const sell = tradeThrough(classicPool(1000), 250, 'sell')
    expect(sell.value).toBeCloseTo(200, 9)
    expect(sell.move).toBeCloseTo(-0.36, 9)
    expect(buy.filled && sell.filled).toBe(true)
  })
  it('comes out the same however the pool is cut up', () => {
    const cut = [{ from: 1.05, to: Infinity, usd: 1000 }, { from: 0, to: 0.9, usd: 1000 }, { from: 0.9, to: 1.05, usd: 1000 }]
    for (const side of ['buy', 'sell']) {
      const [whole, parts] = [tradeThrough(classicPool(1000), 250, side), tradeThrough(cut, 250, side)]
      expect(parts.value).toBeCloseTo(whole.value, 9)
      expect(parts.move).toBeCloseTo(whole.move, 9)
    }
  })
  it('costs what the liquidity map says it costs', () => {
    const segments = [{ from: 0.8, to: 1.1, usd: 900 }, { from: 1.1, to: 1.4, usd: 300 }]
    expect(tradeThrough(segments, depthTo(segments, 1.69), 'buy').move).toBeCloseTo(0.69, 9)
  })
  it('says when there is not enough', () => {
    const narrow = [{ from: 0.99, to: 1.01, usd: 1000 }]
    expect(tradeThrough(narrow, 500, 'buy').filled).toBe(false)
    expect(tradeThrough(narrow, 500, 'sell').filled).toBe(false)
    expect(tradeThrough([], 1, 'buy').filled).toBe(false)
    expect(tradeThrough(narrow, 5, 'buy').filled).toBe(true)
  })
})

describe('pools made comparable', () => {
  it('sees the token’s price from either side of a pool', () => {
    const { pools } = describePools([pair(1), pair(2, { baseToken: WPLS, quoteToken: token, priceUsd: '0.5', priceNative: '0.25', liquidity: { usd: 9, base: 7, quote: 8 } })], T)
    expect(pools.map((p) => p.price)).toEqual([2, 2])
    expect(pools[1]).toMatchObject({ other: WPLS, held: 8, otherHeld: 7, change: null })
  })
  it('values a paired coin alike everywhere, by its deepest pool', () => {
    // The second listing thinks WPLS is worth 2% more. Its rate is the same.
    const { pools } = describePools([pair(1), pair(2, { priceUsd: '2.04', liquidity: { usd: 100 } })], T)
    expect(pools[1].price).toBe(2)
    expect(pools[1].off).toBe(0)
  })
  it('tells apart two coins with one symbol', () => {
    const { pools } = describePools([pair(1), pair(2, { quoteToken: DAI }), pair(3, { quoteToken: COPY })], T)
    expect(pools.map((p) => p.ambiguous)).toEqual([false, true, true])
  })
  it('survives a listing with holes in it', () => {
    const { pools, reference } = describePools([{ pairAddress: '0x1' }, null, pair(1, { liquidity: null, txns: undefined, volume: undefined, priceNative: undefined, dexId: undefined })], T)
    expect(pools).toHaveLength(1)
    expect(pools[0]).toMatchObject({ liquidity: 0, trades: 0, price: 0, exchange: 'Unknown exchange' })
    expect(reference).toBe(0)
  })
  it('takes the fresher copy of a pool', () => {
    const merged = mergePools([pair(1, { priceUsd: '9' })], [pair(1), pair(2)])
    expect(merged.map((p) => p.priceUsd)).toEqual(['9', '2'])
  })
})

describe('choosing between them', () => {
  const { pools, reference } = describePools([
    pair(1, { liquidity: { usd: 90_000 } }),
    pair(2, { liquidity: { usd: 20_000 }, volume: { h24: 900 } }),
    pair(3, { liquidity: { usd: 500 }, dexId: '9mm', txns: {}, priceNative: '3', pairCreatedAt: Date.now() }),
  ], T)
  const trades = (side, usd) => new Map(pools.map((p) => [p.id, tryTrade(p, { segments: classicPool(p.liquidity / 2), fee: null }, { side, usd, reference })]))

  it('points at the deepest, the busiest and the best price', () => {
    expect(pickPools(pools, trades('buy', 500))).toEqual({ deepest: pools[0].id, busiest: pools[1].id, cheapest: pools[0].id })
  })
  it('takes the fee off, and never pays out more than went in', () => {
    for (const side of ['buy', 'sell']) {
      const t = trades(side, 1).get(pools[0].id)
      expect(t.fee).toBe(0.0029)
      expect(t.worth).toBeLessThan(1 - 0.0029 + 1e-9)
      expect(t.worth).toBeGreaterThan(0.997)
    }
  })
  it('gives no figure where it has no liquidity to go on', () => {
    expect(tryTrade(pools[0], undefined, { side: 'buy', usd: 5, reference })).toBeNull()
    expect(tryTrade(pools[0], { segments: classicPool(1) }, { side: 'buy', usd: 0, reference })).toBeNull()
  })
  it('warns about the pool to be careful of', () => {
    expect(warningsFor(pools[0])).toEqual([])
    expect(warningsFor(pools[2]).map((w) => w.id)).toEqual(['thin', 'quiet', 'off', 'new'])
  })
  it('sorts, searches and hides, but never the pool in use', () => {
    expect(arrangePools(pools, { sort: 'volume' }).shown[0].id).toBe(pools[1].id)
    expect(arrangePools(pools, { sort: 'liquidity', ascending: true }).shown[0].id).toBe(pools[2].id)
    expect(arrangePools(pools, { hideTiny: true })).toMatchObject({ hidden: 1, shown: { length: 2 } })
    expect(arrangePools(pools, { hideTiny: true, current: pools[2].pair.pairAddress }).hidden).toBe(0)
    expect(arrangePools(pools, { text: 'wpls 9MM' }).shown).toHaveLength(1)
    expect(arrangePools(pools, { exchange: 'PulseX' }).shown).toHaveLength(2)
  })
})

describe('ratios', () => {
  const token = (address, symbol) => ({ address, symbol })
  const [A, B, C] = [token('0xAa', 'AAA'), token('0xBb', 'BBB'), token('0xCc', 'CCC')]
  const pair = (id, baseToken, quoteToken, usd) => ({ pairAddress: id, baseToken, quoteToken, liquidity: { usd } })

  it('knows a pool of the two whichever way round it is listed', () => {
    expect(holdsBoth(pair('1', A, B), '0xaa', '0xBB')).toBe(true)
    expect(holdsBoth(pair('1', B, A), '0xaa', '0xBB')).toBe(true)
    expect(holdsBoth(pair('1', A, C), '0xaa', '0xBB')).toBe(false)
    expect(holdsBoth(pair('1', A, B), '0xaa', '0xAA')).toBe(false)
  })

  it('lists what a token trades against, the most money first', () => {
    const got = partnersOf([pair('1', A, B, 10), pair('2', C, A, 50), pair('3', B, A, 20), pair('4', B, C, 999)], '0xaa')
    expect(got.map((p) => [p.symbol, p.liquidityUsd])).toEqual([['CCC', 50], ['BBB', 30]])
  })

  it('divides two lines only at the moments both have', () => {
    const c = (time, close) => ({ time, close, volume: 1 })
    expect(ratioLine([c(1, 10), c(2, 12), c(3, 9)], [c(1, 5), c(3, 3), c(4, 1)]).map((p) => [p.time, p.close])).toEqual([[1, 2], [3, 3]])
  })
})
