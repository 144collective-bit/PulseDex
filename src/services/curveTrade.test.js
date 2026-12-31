import { describe, expect, test } from 'vitest'
import { encodeFunctionData } from 'viem'
import { PLSXFUN_PADS, PUMP_CURVE } from '../config/launchpads.js'
import { buildCurveCall, legs, priceMovedPast, quoteCurve, shareOf } from './curveTrade.js'

const T = '0x4c315747101C2089E6D0eD14834aBFb0b7E6DB30'
const CURVE = '0xBD3Bf02aE205C75d5B16B33d9DBC558427399d43'
const PLS = { symbol: 'PLS', address: null, decimals: 18 }
const pump = { venue: 'pump', address: T, symbol: 'T', quote: PLS }
const liberty = { venue: 'liberty', address: T, curve: CURVE, symbol: 'T', quote: PLS }
const pad = (i) => ({ venue: 'plsxfun', address: T, curve: PLSXFUN_PADS[i].curve, symbol: 'T', quote: PLSXFUN_PADS[i].quote })
const call = (token, side) => buildCurveCall({ token, side, amountRaw: 100n, minOutRaw: 9n })

describe('buildCurveCall', () => {
  test.each([
    ['pump buy', pump, 'buy', PUMP_CURVE, 'buyTokenExactIn', [T, 9n], 100n],
    ['pump sell', pump, 'sell', PUMP_CURVE, 'sellToken', [T, 100n, 9n], 0n],
    ['liberty buy', liberty, 'buy', CURVE, 'buyTokens', [9n], 100n],
    ['liberty sell', liberty, 'sell', CURVE, 'sellTokens', [100n, 9n], 0n],
    ['PLSX pad buy sends no PLS', pad(0), 'buy', PLSXFUN_PADS[0].curve, 'buy', [T, 100n, 9n], 0n],
    ['HEX pad buy sends no PLS', pad(1), 'buy', PLSXFUN_PADS[1].curve, 'buy', [T, 100n, 9n], 0n],
    ['PLS pad buy sends PLS', pad(2), 'buy', PLSXFUN_PADS[2].curve, 'buy', [T, 9n], 100n],
    ['pad sell', pad(2), 'sell', PLSXFUN_PADS[2].curve, 'sell', [T, 100n, 9n], 0n],
  ])('%s', (_, token, side, address, functionName, args, value) => {
    const c = call(token, side)
    expect(c).toMatchObject({ address, functionName, args, value })
    expect(encodeFunctionData(c)).toMatch(/^0x/)
  })

  test('matches selectors seen in real Liberty trades', () => {
    expect(encodeFunctionData(call(liberty, 'buy')).slice(0, 10)).toBe('0x3610724e')
    expect(encodeFunctionData(call(liberty, 'sell')).slice(0, 10)).toBe('0xed9772b6')
  })

  test('refuses a trade with no floor, no amount or no known venue', () => {
    expect(buildCurveCall({ token: pump, side: 'buy', amountRaw: 1n, minOutRaw: 0n })).toBeNull()
    expect(buildCurveCall({ token: pump, side: 'buy', amountRaw: 0n, minOutRaw: 1n })).toBeNull()
    expect(buildCurveCall({ token: { ...pump, venue: 'other' }, side: 'buy', amountRaw: 1n, minOutRaw: 1n })).toBeNull()
  })
})

test('quoteCurve reads the amount, not the fee beside it', async () => {
  const client = { readContract: async () => [50n, 1n], call: async () => ({ data: `0x${(77n).toString(16).padStart(64, '0')}` }) }
  expect(await quoteCurve(client, pump, 'buy', 1n)).toBe(50n)
  expect(await quoteCurve(client, liberty, 'sell', 1n)).toBe(77n)
})

test('legs spend the quote coin on a buy and the token on a sell', () => {
  expect(legs(pump, 'buy').from.isNative).toBe(true)
  expect(legs(pad(1), 'buy').from).toMatchObject({ symbol: 'HEX', decimals: 8, isNative: false })
  expect(legs(pump, 'sell').from).toMatchObject({ address: T, decimals: 18 })
})

test('priceMovedPast compares against what was shown', () => {
  expect(priceMovedPast(1000n, 970n, 3)).toBe(false)
  expect(priceMovedPast(1000n, 969n, 3)).toBe(true)
  expect(priceMovedPast(undefined, 969n, 3)).toBe(true)
})

test('shareOf keeps every digit of a full sale', () => {
  expect(shareOf(123456789012345678901234567n, 100, 18)).toBe('123456789.012345678901234567')
  expect(shareOf(100n, 25, 0)).toBe('25')
})
