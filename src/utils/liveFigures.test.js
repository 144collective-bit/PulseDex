import { describe, expect, it } from 'vitest'
import { arrivals, nextMove, splitFigure, tradeKey } from './liveFigures'

describe('splitFigure', () => {
  it('separates the digits that roll from the characters that do not', () => {
    expect(splitFigure('$1.2K')).toEqual([
      { char: '$', digit: null },
      { char: '1', digit: 1 },
      { char: '.', digit: null },
      { char: '2', digit: 2 },
      { char: 'K', digit: null },
    ])
  })

  it('leaves the small zero-count in micro prices still', () => {
    expect(splitFigure('0₅5').map((p) => p.digit)).toEqual([0, null, 5])
  })

  it('has nothing to roll without a figure', () => {
    expect(splitFigure(null)).toEqual([])
    expect(splitFigure('—')).toEqual([{ char: '—', digit: null }])
  })
})

describe('nextMove', () => {
  const still = { tone: '', count: 0 }

  it('says which way the price went, and counts each move', () => {
    const up = nextMove(still, 1, 2)
    expect(up).toEqual({ tone: 'is-up', count: 1 })
    expect(nextMove(up, 2, 1)).toEqual({ tone: 'is-down', count: 2 })
  })

  it('does not call a price loading, or going missing, a move', () => {
    expect(nextMove(still, 0, 2)).toBe(still)
    expect(nextMove(still, undefined, 2)).toBe(still)
    expect(nextMove(still, 2, 0)).toBe(still)
    expect(nextMove(still, 2, 2)).toBe(still)
  })
})

describe('arrivals', () => {
  const trade = (id) => ({ id })

  it('finds only the trades that were not there before', () => {
    const known = new Set(['a', 'b'])
    expect([...arrivals(known, [trade('c'), trade('a'), trade('b')])]).toEqual(['c'])
  })

  it('treats everything as old until a first batch is known', () => {
    expect(arrivals(null, [trade('a')]).size).toBe(0)
  })

  it('falls back to the transaction hash', () => {
    expect(tradeKey({ txHash: '0x1' })).toBe('0x1')
  })
})
