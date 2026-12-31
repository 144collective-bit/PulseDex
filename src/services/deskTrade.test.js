import { beforeEach, expect, test, vi } from 'vitest'

const E18 = 10n ** 18n
const chain = vi.hoisted(() => ({}))
vi.mock('./rpc.js', () => ({
  publicClient: {
    getBalance: async () => chain.native,
    readContract: async () => [chain.out, 1n],
    simulateContract: async (c) => { chain.simulated.push(c); if (chain.simError) throw chain.simError },
    waitForTransactionReceipt: async () => chain.receipt(),
  },
}))
vi.mock('./balance.js', () => ({ readBalance: async () => chain.balance, readGasPrice: async () => 1n }))
vi.mock('./allowance.js', () => ({ readAllowance: async () => chain.allowance }))
vi.mock('./dex.js', () => ({ quoteSwap: async () => null }))
vi.mock('./deskLedger.js', () => ({ recordTrade: (t) => chain.ledger.push(t) }))
const { runTrade } = await import('./deskTrade.js')

const owner = '0x000000000000000000000000000000000000bEEF'
const token = {
  venue: 'pump', address: '0x4c315747101C2089E6D0eD14834aBFb0b7E6DB30', symbol: 'T',
  quote: { symbol: 'PLS', address: null, decimals: 18 },
}
let steps, sent
const run = (over = {}) =>
  runTrade({
    token, side: 'buy', amount: '10', slippagePct: 3, shownRaw: 1000n, owner,
    write: async (c) => { if (chain.writeError) throw chain.writeError; sent.push(c); return '0xabc' },
    onStep: (s) => steps.push(s), ...over,
  })
const last = () => steps.at(-1)

beforeEach(() => {
  steps = []; sent = []
  Object.assign(chain, {
    native: 100n * E18, balance: 100n * E18, allowance: 0n, out: 1000n, simulated: [], simError: null, writeError: null,
    ledger: [], receipt: () => ({ status: 'success', logs: [] }),
  })
})

test('a PLS buy is simulated, then signed once with its floor', async () => {
  await run()
  expect(steps.map((s) => s.step)).toEqual(['checking', 'sign', 'sending', 'done'])
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ functionName: 'buyTokenExactIn', args: [token.address, 970n], value: 10n * E18 })
  expect(chain.simulated).toEqual([sent[0]].map((c) => ({ ...c, account: owner })))
  expect(chain.ledger[0]).toMatchObject({ side: 'buy', paid: 10, unit: 'PLS' })
})

test('a sell approves exactly the amount sold, first', async () => {
  await run({ side: 'sell' })
  expect(sent.map((c) => c.functionName)).toEqual(['approve', 'sellToken'])
  expect(sent[0].args[1]).toBe(10n * E18)
})

test('a sell already approved is not asked again', async () => {
  chain.allowance = 10n * E18
  await run({ side: 'sell' })
  expect(sent.map((c) => c.functionName)).toEqual(['sellToken'])
})

test('a price that moved past slippage is shown, not signed', async () => {
  chain.out = 900n
  await run()
  expect(last().step).toBe('moved')
  expect(sent).toEqual([])
})

test('a trade the contract would refuse is never sent', async () => {
  chain.simError = new Error('execution reverted')
  await run()
  expect(last()).toMatchObject({ step: 'failed', hash: null })
  expect(sent).toEqual([])
})

test('a short balance, or none left for gas, stops before the wallet', async () => {
  chain.balance = 9n * E18
  await run()
  expect(last().message).toMatch(/do not have/)
  chain.balance = 10n * E18
  await run()
  expect(last().message).toMatch(/gas/)
  expect(sent).toEqual([])
})

test('a failed approval stops the sale', async () => {
  chain.receipt = () => ({ status: 'reverted', logs: [] })
  await run({ side: 'sell' })
  expect(sent.map((c) => c.functionName)).toEqual(['approve'])
  expect(last().step).toBe('failed')
})

test('a reverted trade is reported and not booked', async () => {
  chain.receipt = () => ({ status: 'reverted', logs: [] })
  await run()
  expect(last()).toMatchObject({ step: 'failed', hash: '0xabc' })
  expect(chain.ledger).toEqual([])
})

test('declining in the wallet is not an error, and a lost receipt is not a failure', async () => {
  chain.writeError = { code: 4001, message: 'User rejected' }
  await run()
  expect(last().step).toBe('idle')
  chain.writeError = null
  chain.receipt = () => { throw new Error('timed out') }
  await run()
  expect(last()).toMatchObject({ step: 'unknown', hash: '0xabc' })
  expect(chain.ledger).toEqual([])
})
