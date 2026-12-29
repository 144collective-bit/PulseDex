import { describe, expect, it } from 'vitest'
import { classicPool, concentratedPool, depthBands, depthTo } from './liquidityDepth'
import { depthCandidates, ticksInWords } from '../services/poolDepth'

const Q96 = 2n ** 96n

describe('a classic pool', () => {
  it('takes exactly what x*y=k says to move the price', () => {
    // 1,000,000 tokens against $10,000. Paying in $2,000 leaves 833,333.33
    // tokens and $12,000: the price has gone from 0.01 to 0.0144, by 1.44.
    expect(depthTo(classicPool(10_000), 1.44)).toBeCloseTo(2000, 6)
  })
  it('holds its whole quote side below the price', () => {
    expect(depthTo(classicPool(10_000), 0)).toBeCloseTo(10_000, 6)
  })
})

describe('a concentrated pool', () => {
  const at1 = {
    sqrtPriceX96: Q96, liquidity: 1_000_000n, tick: 0,
    minTick: -10_000, maxTick: 10_000, quoteDecimals: 0, quotePriceUsd: 1, ticks: [],
  }

  it('covering every price is the classic pool of the same liquidity', () => {
    const wide = concentratedPool({ ...at1, baseIsToken0: true })
    for (const r of [0.8, 0.95, 1.05, 1.3]) {
      expect(depthTo(wide, r)).toBeCloseTo(depthTo(classicPool(1_000_000), r), 3)
    }
  })

  it('stops where its liquidity does', () => {
    const narrow = concentratedPool({
      ...at1, baseIsToken0: true,
      ticks: [{ tick: -100, net: 1_000_000n }, { tick: 100, net: -1_000_000n }],
    })
    const edge = 1.0001 ** 100
    expect(depthTo(narrow, 5)).toBeCloseTo(depthTo(narrow, edge), 6)
    expect(depthTo(narrow, 0.2)).toBeCloseTo(depthTo(narrow, 1 / edge), 6)
  })

  it('reads the same with the token on either side of the pool', () => {
    // Liquidity only above the price of token0 is only below that of token1.
    const ticks = [{ tick: 0, net: 0n }, { tick: 200, net: -1_000_000n }, { tick: -50, net: 1_000_000n }]
    const as0 = concentratedPool({ ...at1, ticks, baseIsToken0: true })
    const as1 = concentratedPool({ ...at1, ticks, baseIsToken0: false })
    expect(depthTo(as0, 1.0001 ** 200)).toBeGreaterThan(0)
    expect(as1.reduce((m, s) => Math.max(m, s.to), 0) ** 2).toBeCloseTo(1.0001 ** 50, 6)
    expect(as1.reduce((m, s) => Math.min(m, s.from), 9) ** 2).toBeCloseTo(1.0001 ** -200, 6)
  })
})

describe('depthBands', () => {
  it('adds back up to the depth it was cut from, split at the price', () => {
    const pool = classicPool(10_000)
    const bands = depthBands(pool, 2, 1, 4, 7)
    const sum = (side) => bands.filter((b) => b.side === side).reduce((s, b) => s + b.usd, 0)
    expect(sum('support')).toBeCloseTo(depthTo(pool, 0.5), 6)
    expect(sum('resistance')).toBeCloseTo(depthTo(pool, 2), 6)
  })
})

describe('reading pools', () => {
  it('finds ticks from their bitmap, below zero as well', () => {
    expect(ticksInWords([{ word: -1, bits: 1n << 255n }, { word: 0, bits: 5n }], 50)).toEqual([-50, 0, 100])
  })

  it('prices the other token whichever side it is listed on', () => {
    const pool = (n) => `0x${String(n).repeat(40)}`
    const token = `0x${'a'.repeat(40)}`
    const other = `0x${'b'.repeat(40)}`
    const pair = (id, base, quote) => ({
      pairAddress: pool(id), priceUsd: '6', priceNative: '3', liquidity: { usd: 1000 },
      baseToken: { address: base }, quoteToken: { address: quote },
    })
    const out = depthCandidates([pair(1, token, other), pair(2, other, token)], token)
    expect(out.map((p) => p.otherUsd)).toEqual([2, 6])
  })

  it('skips pools with no address of their own', () => {
    const p = { pairAddress: `0x${'1'.repeat(64)}`, priceUsd: '1', priceNative: '1', liquidity: { usd: 1e6 },
      baseToken: { address: '0xa' }, quoteToken: { address: '0xb' } }
    expect(depthCandidates([p], '0xa')).toEqual([])
  })
})
