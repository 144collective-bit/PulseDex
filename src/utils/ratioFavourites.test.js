import { describe, expect, it } from 'vitest'
import { rawPrice } from '../services/ratioPrices'
import { MOST_SAVED, normalizeRatios, pricingPool, ratioFrom, ratioKey } from './ratioFavourites'

const at = (n) => `0x${n.toString(16).padStart(40, '0')}`
const A = { address: at(1), symbol: 'AAA' }
const B = { address: at(2), symbol: 'BBB' }

describe('normalizeRatios', () => {
  it('keeps one of a pair, whichever way round it was saved', () => {
    expect(ratioKey(A, B)).toBe(ratioKey(B, A))
    expect(normalizeRatios([{ a: B, b: A, pool: at(9) }, { a: A, b: B, pool: at(9) }])).toEqual([{ a: B, b: A, pool: at(9) }])
  })

  it('drops what cannot be drawn or priced', () => {
    const bad = [null, 5, { a: A }, { a: A, b: A, pool: at(9) }, { a: A, b: B, pool: '0x1' }, { a: A, b: { address: at(3), symbol: 7 }, pool: at(9) }]
    expect(normalizeRatios(bad)).toEqual([])
    expect(normalizeRatios('nonsense')).toEqual([])
    expect(normalizeRatios([{ a: { ...A, logo: 'javascript:1' }, b: B, pool: at(9) }])[0].a).toEqual(A)
  })

  it('stops at the limit', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ a: A, b: { address: at(i + 5), symbol: 'X' }, pool: at(9) }))
    expect(normalizeRatios(many)).toHaveLength(MOST_SAVED)
  })
})

describe('ratioFrom', () => {
  const both = { decimalsA: 8, decimalsB: 18, now: 2e10, before: 1e10 }

  it('is the same ratio seen from either side', () => {
    const one = ratioFrom({ a: A.address, b: B.address, ...both })
    expect(one.rate).toBeCloseTo(2)
    expect(one.change).toBeCloseTo(1)
    const other = ratioFrom({ a: B.address, b: A.address, ...both, decimalsA: 18, decimalsB: 8 })
    expect(other.rate).toBeCloseTo(0.5)
    expect(other.change).toBeCloseTo(-0.5)
  })

  it('has no change without a yesterday, and nothing without a price', () => {
    expect(ratioFrom({ a: A.address, b: B.address, ...both, before: 0 }).change).toBeNull()
    expect(ratioFrom({ a: A.address, b: B.address, ...both, now: 0 })).toBeNull()
    expect(ratioFrom({ a: A.address, b: B.address, ...both, decimalsA: null })).toBeNull()
  })
})

describe('reading a pool', () => {
  const yes = (result) => ({ status: 'success', result })
  const no = { status: 'failure' }

  it('takes whichever answer the pool gives', () => {
    expect(rawPrice([yes([4n, 8n, 0]), no, no])).toBe(2)
    expect(rawPrice([no, yes(2n ** 97n), no])).toBe(4)
    expect(rawPrice([no, no, yes(2n ** 96n)])).toBe(1)
    expect(rawPrice([yes([0n, 0n, 0]), no, no])).toBe(0)
    expect(rawPrice([])).toBe(0)
  })

  it('prices by the deepest pool that is a contract', () => {
    expect(pricingPool([{ id: `0x${'a'.repeat(64)}`, rate: 1 }, { id: at(7), rate: 0 }, { id: at(8), rate: 1 }])).toBe(at(8))
    expect(pricingPool([])).toBeNull()
  })
})
