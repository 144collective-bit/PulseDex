import { describe, expect, it } from 'vitest'
import { CORE_PULSE_CONTRACTS } from '../services/dexscreener'
import { dayLine, isCore, listPairs, moveOf, roughUsd } from './pairList'

let n = 0
const pair = (symbol, over = {}) => ({
  pairAddress: `0xpool${(n += 1)}`, dexId: 'pulsex', baseToken: { symbol, name: symbol, address: `0x${symbol}` },
  quoteToken: { symbol: 'WPLS' }, liquidity: { usd: 100 }, volume: { h24: 10 }, priceChange: { h24: 0 }, ...over,
})
const names = (list) => list.map((p) => p.baseToken.symbol)

describe('the pairs list', () => {
  const up = pair('UP', { priceChange: { h24: 12 }, volume: { h24: 5 } })
  const down = pair('DOWN', { priceChange: { h24: -8 }, volume: { h24: 900 } })
  const none = pair('NONE', { priceChange: {}, volume: { h24: 50 }, dexId: '9mm' })
  const hex = pair('HEX', { baseToken: { symbol: 'HEX', name: 'HEX', address: CORE_PULSE_CONTRACTS.HEX_PLS } })
  const pairs = [none, up, down, hex]

  it('orders each tab, with unknown moves last both ways', () => {
    expect(names(listPairs({ pairs, tab: 'gainers' }))).toEqual(['UP', 'HEX', 'DOWN', 'NONE'])
    expect(names(listPairs({ pairs, tab: 'losers' }))).toEqual(['DOWN', 'HEX', 'UP', 'NONE'])
    expect(names(listPairs({ pairs, tab: 'volume' }))).toEqual(['DOWN', 'NONE', 'HEX', 'UP'])
    expect(names(listPairs({ pairs, tab: 'hot' }))).toEqual(['HEX', 'DOWN', 'NONE', 'UP'])
    expect(names(pairs)).toEqual(['NONE', 'UP', 'DOWN', 'HEX'])
  })

  it('narrows by exchange and by text', () => {
    expect(names(listPairs({ pairs, tab: 'hot', exchange: '9mm' }))).toEqual(['NONE'])
    expect(names(listPairs({ pairs, tab: 'hot', text: ' dow ' }))).toEqual(['DOWN'])
  })

  it('keeps saved pairs in their own order, and every pool of a token', () => {
    const second = pair('UP')
    expect(listPairs({ pairs, watched: [second, down, up], tab: 'watchlist' })).toEqual([second, down, up])
    expect(names(listPairs({ pairs, watched: [none, up], tab: 'watchlist', exchange: '9mm' }))).toEqual(['NONE'])
  })

  it('shows a token once, on its main pool', () => {
    const deep = pair('UP', { liquidity: { usd: 5000 } })
    expect(listPairs({ pairs: [up, deep], tab: 'hot' })).toEqual([deep])
  })

  it('shows the open pool on the row of its token, without moving the row', () => {
    const open = pair('DOWN', { volume: { h24: 0 }, liquidity: { usd: 1 } })
    const list = listPairs({ pairs, tab: 'volume', open })
    expect(names(list)).toEqual(['DOWN', 'NONE', 'HEX', 'UP'])
    expect(list[0]).toBe(open)
    expect(listPairs({ pairs, tab: 'volume', open: up })).toEqual(listPairs({ pairs, tab: 'volume' }))
    expect(names(listPairs({ pairs, tab: 'volume', open: pair('GONE') }))).not.toContain('GONE')
  })

  it('rounds money to compare by', () => {
    expect([642512, 1240000, 9033, 29.03, 0, undefined].map(roughUsd))
      .toEqual(['$643K', '$1.24M', '$9.03K', '$29', '$0', '$0'])
  })

  it('knows a core token by its contract, not its name', () => {
    expect(isCore(hex)).toBe(true)
    expect(isCore(pair('HEX'))).toBe(false)
  })
})

describe('the day line', () => {
  it('works each earlier price back from its move', () => {
    const { values, positions } = dayLine({ priceChange: { h24: 100, h6: 25, h1: 0, m5: -50 } })
    expect(values).toEqual([50, 80, 100, 200, 100])
    expect(positions[0]).toBe(0)
    expect(positions[1]).toBe(0.75)
    expect(positions.at(-1)).toBe(1)
  })

  it('leaves out windows with no figure, and is not drawn without a day', () => {
    expect(dayLine({ priceChange: { h24: 100, h1: 0 } }).values).toEqual([50, 100, 100])
    expect(dayLine({ priceChange: { h6: 5, h1: 1 } })).toBe(null)
    expect(dayLine({ priceChange: { h24: 5 } })).toBe(null)
    expect(dayLine({})).toBe(null)
    expect(moveOf({ priceChange: { h24: 0 } })).toBe(0)
  })
})
