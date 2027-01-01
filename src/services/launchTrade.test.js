import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseEther } from 'viem'
import { Refused } from '../utils/walletErrors.js'

const rpc = vi.hoisted(() => ({ getBalance: vi.fn(), simulateContract: vi.fn(), waitForTransactionReceipt: vi.fn() }))
vi.mock('./rpc.js', () => ({ publicClient: rpc }))
vi.mock('./balance.js', () => ({ readGasPrice: async () => 10n ** 15n, readBalance: vi.fn() }))
const made = vi.hoisted(() => ({ coin: { address: '0x' + 'c'.repeat(40) } }))
vi.mock('../utils/launchRules.js', () => ({ launchIn: () => made.coin }))
const { curvePrice, firstBuyOut, runLaunch } = await import('./launchTrade.js')

describe('firstBuyOut', () => {
  it('is what the contract really paid for 30M PLS', () => {
    const off = firstBuyOut(parseEther('30000000')) - 347658862876254180602006689n
    expect(off >= -1n && off <= 1n).toBe(true)
  })
  it('says no to more than is for sale', () => {
    expect(firstBuyOut(parseEther('150000000'))).toBeGreaterThan(0n)
    expect(firstBuyOut(parseEther('300000000'))).toBeNull()
  })
})

describe('curvePrice', () => {
  it('starts where every new coin does and agrees with what a small buy costs', () => {
    expect(curvePrice(0)).toBeCloseTo(0.0571, 4)
    const coins = Number(firstBuyOut(parseEther('1000'))) / 1e18
    expect((1000 * 0.99) / coins).toBeCloseTo(curvePrice(0), 4)
  })
})

describe('runLaunch', () => {
  const steps = []
  const launch = (more) => runLaunch({
    coin: { name: 'Moon Frog', symbol: 'FROG' }, buy: '', owner: '0x' + 'a'.repeat(40),
    allowed: async () => {}, write: vi.fn(async () => '0x1'), save: vi.fn(async () => {}), onSent: vi.fn(),
    onStep: (s) => steps.push(s), ...more,
  })
  beforeEach(() => {
    steps.length = 0
    rpc.getBalance.mockResolvedValue(parseEther('1000000000'))
    rpc.simulateContract.mockResolvedValue({})
    rpc.waitForTransactionReceipt.mockResolvedValue({ status: 'success', logs: [], transactionHash: '0x2' })
  })
  const last = () => steps.at(-1)

  it('launches, then saves under the transaction that landed', async () => {
    const save = vi.fn(async () => {})
    await launch({ save })
    expect(steps.map((s) => s.step)).toEqual(['checking', 'sign', 'sending', 'saving', 'done'])
    expect(save).toHaveBeenCalledWith('0x2')
  })
  it('never opens the wallet when the server, the balance or the contract says no', async () => {
    const write = vi.fn()
    await launch({ write, allowed: async () => { throw new Refused('Not today') } })
    expect(last()).toMatchObject({ step: 'failed', message: 'Not today' })
    await launch({ write, buy: '1000000000' })
    expect(last().step).toBe('failed')
    rpc.getBalance.mockResolvedValue(1n)
    await launch({ write })
    expect(last().step).toBe('failed')
    rpc.getBalance.mockResolvedValue(parseEther('1000000000'))
    rpc.simulateContract.mockRejectedValue(new Error('revert'))
    await launch({ write })
    expect(last().step).toBe('failed')
    expect(write).not.toHaveBeenCalled()
  })
  it('says the coin is live when only saving failed', async () => {
    await launch({ save: async () => { throw new Error('down') } })
    expect(last()).toMatchObject({ step: 'unsaved', address: made.coin.address, message: 'down' })
  })
  it('does not call a lost receipt a failure', async () => {
    rpc.waitForTransactionReceipt.mockRejectedValue(new Error('timeout'))
    await launch()
    expect(last()).toMatchObject({ step: 'unknown', hash: '0x1' })
  })
})
