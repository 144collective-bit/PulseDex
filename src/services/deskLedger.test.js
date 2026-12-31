import { expect, test } from 'vitest'
import { applyTrade, profitPct } from './deskLedger.js'

const buy = (paid, tokens, unit = 'PLS') => ({ side: 'buy', paid, tokens, unit })

test('a part sale takes its share of the cost', () => {
  const held = applyTrade(applyTrade(null, buy(100, 10)), buy(300, 10))
  expect(held).toEqual({ cost: 400, held: 20, unit: 'PLS' })
  expect(applyTrade(held, { side: 'sell', tokens: 5, unit: 'PLS' })).toEqual({ cost: 300, held: 15, unit: 'PLS' })
  expect(applyTrade(held, { side: 'sell', tokens: 20, unit: 'PLS' })).toBeNull()
})

test('profit is given only when the whole holding was bought here in one coin', () => {
  const entry = applyTrade(null, buy(100, 10))
  expect(profitPct({ entry, balance: 10, price: 15, unit: 'PLS' })).toBeCloseTo(50)
  expect(profitPct({ entry, balance: 25, price: 15, unit: 'PLS' })).toBeNull()
  expect(profitPct({ entry, balance: 10, price: 15, unit: 'PLSX' })).toBeNull()
  expect(profitPct({ entry: null, balance: 10, price: 15, unit: 'PLS' })).toBeNull()
  const mixed = applyTrade(applyTrade(null, buy(100, 10, 'PLSX')), buy(100, 10, 'PLS'))
  expect(profitPct({ entry: mixed, balance: 20, price: 15, unit: 'PLS' })).toBeNull()
  // An unknown cost stays unknown however much more is bought.
  expect(applyTrade(mixed, buy(100, 10, 'PLS')).cost).toBe(0)
})
