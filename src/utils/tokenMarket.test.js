import { describe, expect, it } from 'vitest'
import { tokenMarket } from './tokenMarket'

const A = '0xAA'
const pool = (over) => ({ baseToken: { address: A }, ...over })

describe('tokenMarket', () => {
  it('prices from the deepest pool and adds activity up across all of them', () => {
    const market = tokenMarket([
      pool({ liquidity: { usd: 100 }, marketCap: 1, priceChange: { h24: 99 }, volume: { h24: 5 }, txns: { h24: { buys: 1, sells: 2 } } }),
      pool({ liquidity: { usd: 900 }, marketCap: 2878, priceChange: { h6: 0.96, h24: -4.03 }, volume: { h24: 20 }, txns: { h24: { buys: 3, sells: 4 } } }),
      { baseToken: { address: '0xBB' }, liquidity: { usd: 1e9 } },
    ], '0xaa')
    expect(market).toEqual({
      marketCap: 2878,
      liquidity: 1000,
      volume24h: 25,
      buys: 4,
      sells: 6,
      changes: [['5m', null], ['1h', null], ['6h', 0.96], ['24h', -4.03]],
    })
  })

  it('is nothing for a token with no pool', () => {
    expect(tokenMarket([], A)).toBeNull()
    expect(tokenMarket(undefined, A)).toBeNull()
    expect(tokenMarket([pool({})], undefined)).toBeNull()
  })

  it('leaves a cap it was not given blank', () => {
    expect(tokenMarket([pool({})], A).marketCap).toBeNull()
  })
})
