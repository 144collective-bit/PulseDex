import { expect, test } from 'vitest'
import { candlesFrom, readMetadata, readTrade } from './deskFeed.js'

const word = (n) => BigInt(n).toString(16).padStart(64, '0')
const E18 = 10n ** 18n
const wallet = '0x00000000000000000000000001c83fe883481d53cd44170a07c2ca2056bc84d9'
const base = { transactionHash: '0xaa', logIndex: '0x1', blockNumber: '0x64' }
const head = { time: 10_000, block: 110 }
const PLS = { decimals: 18 }

test('reads a Liberty buy and sell the right way round', () => {
  const buy = readTrade({ ...base, topics: ['0xcd60aa75dea3072fbc07ae6d7d856b5dc5f4eee88854f5b4abf7b680ef8bc50f', wallet], data: `0x${word(100n * E18)}${word(500n * E18)}` }, { venue: 'liberty', quote: PLS }, head)
  expect(buy).toMatchObject({ type: 'buy', paid: 100, tokens: 500, price: 0.2, time: 9900, wallet: `0x${wallet.slice(-40)}` })
  const sell = readTrade({ ...base, topics: ['0x7ceac0b8ee1aa05d6bffe30efcb415d68896c61a7fc61e16d6ec0a7056e93ab0', wallet], data: `0x${word(500n * E18)}${word(90n * E18)}` }, { venue: 'liberty', quote: PLS }, head)
  expect(sell).toMatchObject({ type: 'sell', paid: 90, tokens: 500 })
})

test('reads a PLSX.FUN trade with its own clock and HEX decimals', () => {
  const data = `0x${[1000000000n, 500n * E18, 1n, 1n, 1n, 1234n].map(word).join('')}`
  const t = readTrade({ ...base, topics: ['0xa346c9b6b1dfa233c4e22df6edefbede1e77cf1be483d68a0607ac9c55bf969d', '0x0', wallet], data }, { venue: 'plsxfun', quote: { decimals: 8 } }, head)
  expect(t).toMatchObject({ type: 'buy', paid: 10, tokens: 500, time: 1234, wallet: `0x${wallet.slice(-40)}` })
})

test('candles open where the last one closed', () => {
  const trades = [{ time: 130, price: 4 }, { time: 70, price: 1 }, { time: 65, price: 3 }, { time: 5, price: 2 }]
  expect(candlesFrom(trades, 60)).toEqual([
    { time: 0, open: 2, high: 2, low: 2, close: 2 },
    { time: 60, open: 2, high: 3, low: 1, close: 1 },
    { time: 120, open: 1, high: 4, low: 1, close: 4 },
  ])
})

test('metadata a creator wrote badly reads as none', () => {
  const uri = `data:application/json;base64,${btoa(JSON.stringify({ description: 'hi', image: 'javascript:alert(1)' }))}`
  expect(readMetadata(uri)).toEqual({ imageCid: null, description: 'hi' })
  expect(readMetadata('https://example.com/x.json')).toEqual({})
  expect(readMetadata('data:application/json;base64,%%%')).toEqual({})
})
