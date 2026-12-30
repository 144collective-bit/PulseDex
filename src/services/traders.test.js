import { describe, expect, it } from 'vitest'
import { countTraders, sideOf } from '../../api/_lib/traders.js'
import { between, dollarMarks, markBlocks } from '../../api/_lib/dollars.js'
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
      h24: { trades: 4, wallets: 2, sold0: 2, bought0: 1, soldUsd0: null, boughtUsd0: null },
      h1: { trades: 3, wallets: 2, sold0: 1, bought0: 1, soldUsd0: null, boughtUsd0: null },
    })
  })

  it('adds up each side in the dollars of its own moment', () => {
    const senders = new Map([['t1', '0xa'], ['t2', '0xa'], ['t3', '0xb']])
    const valueOf = (net, block) => Math.abs(Number(net[0])) * (block < 50 ? 2 : 3)
    const { h24, h1 } = countTraders(logs, senders, { h24: 1, h1: 90 }, valueOf)
    expect(h24).toMatchObject({ soldUsd0: 10 + 15 + 15, boughtUsd0: 15 })
    expect(h1).toMatchObject({ soldUsd0: 30, boughtUsd0: 15 })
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
    windows: { m5: { wallets: 3, sold0: 1, bought0: 2 }, h24: { wallets: 9, sold0: 4, bought0: 7, soldUsd0: 40, boughtUsd0: 70 }, h1: null },
  }

  it('turns the sides round for the other token', () => {
    expect(tradersIn(answer, 'h24', '0xAA', 1_000_000)).toEqual({ wallets: 9, buyers: 7, sellers: 4, boughtUsd: 70, soldUsd: 40 })
    expect(tradersIn(answer, 'h24', '0xBB', 1_000_000)).toEqual({ wallets: 9, buyers: 4, sellers: 7, boughtUsd: 40, soldUsd: 70 })
  })

  it('drops a count that is too old for its window', () => {
    expect(tradersIn(answer, 'm5', '0xaa', 1_600_000)).toBeNull()
    expect(tradersIn(answer, 'h24', '0xaa', 1_600_000)?.wallets).toBe(9)
  })

  it('has no dollars rather than zero when there are none', () => {
    expect(tradersIn(answer, 'm5', '0xaa', 1_000_000)).toMatchObject({ wallets: 3, boughtUsd: null, soldUsd: null })
  })

  it('is null with nothing counted', () => {
    expect(tradersIn(undefined, 'h24', '0xaa')).toBeNull()
    expect(tradersIn(answer, 'h1', '0xaa', 1_000_000)).toBeNull()
  })
})

describe('dollarMarks', () => {
  const PLS = '0xa1077a294dde1b09bb078844df40758a5d0f9a27'
  const DAI = '0xefd766ccb38eaf1dfd701853bfce31359239f305'
  const [LOW, HIGH] = ['0x1111111111111111111111111111111111111111', '0xffffffffffffffffffffffffffffffffffffffff']
  const POOL = '0x2222222222222222222222222222222222222222'
  const E18 = 10n ** 18n
  const words = (...n) => `0x${n.map((v) => BigInt(v).toString(16).padStart(64, '0')).join('')}`
  const six = ['0x6753560538eca67617a9ce605178f788be7e524e', '0x322df7921f28f1146cdf62afdac0d6bc0ab80711']

  /** PLS is a cent at block 0 and two at block 100. LOW is worth ten PLS. */
  const chain = ({ pls = 10n ** 7n, off = {} } = {}) => async (calls) => calls.map(([to, data, block]) => {
    if (data.startsWith('0xe6a43905')) return words(data.includes(LOW.slice(2)) && to.startsWith('0x1715') ? BigInt(POOL) : 0n)
    if (to === POOL) return words((pls / 10n) * E18, pls * E18)
    const cents = BigInt(off[to] ?? (block === 100 ? 2 : 1))
    const coin = six.includes(to) ? 10n ** 6n : E18
    // The six decimal coins sort before PLS, so theirs is the first word.
    return six.includes(to) ? words(10_000n * cents * coin, 1_000_000n * E18) : words(1_000_000n * E18, 10_000n * cents * coin)
  })

  it('takes a dollar coin at its word, without asking the chain', async () => {
    const value = await dollarMarks([LOW, DAI], [0, 100], () => { throw new Error('asked') })
    expect(value([5n, -3n * E18], 50)).toBe(3)
  })

  it('values PLS at the moment of the trade', async () => {
    const value = await dollarMarks([PLS, HIGH], [0, 100], chain())
    expect(value([-1000n * E18, 5n], 0)).toBeCloseTo(10)
    expect(value([1000n * E18, -5n], 50)).toBeCloseTo(15)
    expect(value([1000n * E18, -5n], 100)).toBeCloseTo(20)
  })

  it('is not moved by one pool out of line', async () => {
    const value = await dollarMarks([PLS, HIGH], [0, 100], chain({ off: { [six[0]]: 900 } }))
    expect(value([1000n * E18, -5n], 0)).toBeCloseTo(10)
  })

  it('goes through a token with a PLS pool of its own, if it is deep enough', async () => {
    const value = await dollarMarks([LOW, HIGH], [0, 100], chain())
    expect(value([100n * E18, -5n], 0)).toBeCloseTo(10)
    expect(await dollarMarks([LOW, HIGH], [0, 100], chain({ pls: 10_000n }))).toBeNull()
  })

  it('is null when a price is missing or nothing prices either token', async () => {
    const holes = async (calls) => (await chain()(calls)).map((r, i) => (i === 1 ? null : r))
    expect(await dollarMarks([PLS, HIGH], [0, 100], holes)).toBeNull()
    expect(await dollarMarks([HIGH, HIGH], [0, 100], chain())).toBeNull()
  })

  it('spaces its marks from the first block to the last', () => {
    expect(markBlocks(10, 20, 3)).toEqual([10, 15, 20])
    expect(between([10, 20], [1, 3], 5)).toBe(1)
    expect(between([10, 20], [1, 3], 15)).toBe(2)
    expect(between([10, 20], [1, 3], 25)).toBe(3)
  })
})
