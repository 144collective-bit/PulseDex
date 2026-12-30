import { describe, expect, it } from 'vitest'
import { countTraders, sideOf } from '../../api/_lib/traders.js'
import { tradersIn } from './traders'

const V2 = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822'
const V3 = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67'
const data = (...n) => `0x${n.map((v) => BigInt.asUintN(256, BigInt(v)).toString(16).padStart(64, '0')).join('')}`
const swap = (tx, block, ...amounts) => ({
  topics: [V2], transactionHash: tx, blockNumber: `0x${block.toString(16)}`, data: data(...amounts),
})
const SELL0 = [5, 0, 0, 9]
const BUY0 = [0, 9, 5, 0]

describe('sideOf', () => {
  it('reads both kinds of pool the same way round', () => {
    expect(sideOf(swap('a', 1, ...SELL0))).toBe('sold')
    expect(sideOf(swap('a', 1, ...BUY0))).toBe('bought')
    expect(sideOf({ topics: [V3], data: data(5, -9, 1, 1, 1) })).toBe('sold')
    expect(sideOf({ topics: [V3], data: data(-5, 9, 1, 1, 1) })).toBe('bought')
  })

  it('goes by the difference when a token moved both ways', () => {
    expect(sideOf(swap('a', 1, 10, 0, 3, 4))).toBe('sold')
  })

  it('does not call a loan handed straight back a trade', () => {
    expect(sideOf(swap('a', 1, 0, 1002, 0, 1000))).toBeNull()
    expect(countTraders([swap('a', 1, 0, 1002, 0, 1000)], new Map([['a', '0xa']]), { h24: 1 }).h24.wallets).toBe(0)
  })

  it('says nothing about an event it cannot read', () => {
    expect(sideOf({ topics: [V2], data: '0x' })).toBeNull()
  })
})

describe('countTraders', () => {
  const logs = [swap('t1', 10, ...SELL0), swap('t2', 90, ...BUY0), swap('t3', 95, ...SELL0), swap('t3', 95, ...SELL0)]

  it('counts wallets, not trades, and puts one that did both on both sides', () => {
    const senders = new Map([['t1', '0xa'], ['t2', '0xa'], ['t3', '0xb']])
    expect(countTraders(logs, senders, { h24: 1, h1: 90 })).toEqual({
      h24: { trades: 4, wallets: 2, sold0: 2, bought0: 1 },
      h1: { trades: 3, wallets: 2, sold0: 1, bought0: 1 },
    })
  })

  it('gives no number for a window with an unknown wallet in it', () => {
    const windows = countTraders(logs, new Map([['t2', '0xa'], ['t3', '0xb']]), { h24: 1, h1: 90 })
    expect(windows.h24).toBeNull()
    expect(windows.h1.wallets).toBe(2)
  })
})

describe('tradersIn', () => {
  const answer = {
    token0: '0xaa', at: 1_000_000,
    windows: { m5: { wallets: 3, sold0: 1, bought0: 2 }, h24: { wallets: 9, sold0: 4, bought0: 7 }, h1: null },
  }

  it('turns the sides round for the other token', () => {
    expect(tradersIn(answer, 'h24', '0xAA', 1_000_000)).toEqual({ wallets: 9, buyers: 7, sellers: 4 })
    expect(tradersIn(answer, 'h24', '0xBB', 1_000_000)).toEqual({ wallets: 9, buyers: 4, sellers: 7 })
  })

  it('drops a count that is too old for its window', () => {
    expect(tradersIn(answer, 'm5', '0xaa', 1_600_000)).toBeNull()
    expect(tradersIn(answer, 'h24', '0xaa', 1_600_000)?.wallets).toBe(9)
  })

  it('is null with nothing counted', () => {
    expect(tradersIn(undefined, 'h24', '0xaa')).toBeNull()
    expect(tradersIn(answer, 'h1', '0xaa', 1_000_000)).toBeNull()
  })
})
