import { parseEther } from 'viem'
import { PUMP_ABI, PUMP_CURVE, PUMP_FOR_SALE } from '../config/launchpads.js'
import { launchIn } from '../utils/launchRules.js'
import { Refused, describeTxError, isRejection, refuse } from '../utils/walletErrors.js'
import { readGasPrice } from './balance.js'
import { received, settle } from './deskTrade.js'
import { publicClient } from './rpc.js'
import { estimateGasReserve, parseAmountRaw } from './swapFlow.js'

/**
 * Launching one coin, from press to its page.
 *
 * The contract takes the name, the symbol and an optional first buy in a single
 * transaction, so nobody can buy between the two.
 */

/*
 * Every curve opens as if it held 60M PLS against 1,050M coins, and takes 1% of
 * what is paid in. The contract cannot quote a coin that does not exist yet;
 * these match what it paid out on real launches, give or take rounding.
 */
const OPENING_PLS = parseEther('60000000')
const OPENING_COINS = parseEther('1050000000')
const FOR_SALE = parseEther(String(PUMP_FOR_SALE))
export const LAUNCH_GAS = 1_300_000n

/** Coins a first buy of this many PLS gets, or null for more than is on sale. */
export function firstBuyOut(plsRaw) {
  const net = plsRaw - plsRaw / 100n
  const out = (OPENING_COINS * net) / (OPENING_PLS + net)
  return out > FOR_SALE ? null : out
}

/** PLS for one coin once this many have been sold. */
export const curvePrice = (sold) => (60e6 * 1050e6) / (1050e6 - sold) ** 2

/**
 * @param {object} launch
 * @param {{ name: string, symbol: string }} launch.coin  already checked
 * @param {string} launch.buy                PLS to spend on it, '' for none
 * @param {() => Promise<void>} launch.allowed   asks the server; throws a Refused
 * @param {(tx: string) => Promise<void>} launch.save  stores picture and links
 * @param {(hash: string) => void} launch.onSent     called once it cannot be undone
 */
export async function runLaunch({ coin, buy, owner, allowed, write, save, onSent, onStep }) {
  const step = (name, more) => onStep({ step: name, coin, ...more })
  let hash = null
  try {
    step('checking')
    const value = buy ? parseAmountRaw(buy, 18) : 0n
    if (value === null) refuse('That first buy is not an amount.')
    if (value > 0n && firstBuyOut(value) === null) refuse('That first buy is more than the curve has for sale.')

    const [, balance, gasPrice] = await Promise.all([allowed(), publicClient.getBalance({ address: owner }), readGasPrice()])
    if (balance < value + estimateGasReserve(gasPrice, { gasUnits: LAUNCH_GAS })) {
      refuse(value > 0n ? 'You do not have enough PLS for that first buy and the gas.' : 'You do not have enough PLS for the gas.')
    }

    const call = { address: PUMP_CURVE, abi: PUMP_ABI, functionName: 'createToken', args: [coin.name, coin.symbol], value }
    try {
      await publicClient.simulateContract({ ...call, account: owner })
    } catch {
      refuse('pump.tires would refuse this launch, so nothing was sent.')
    }

    step('sign')
    hash = await write(call)
    onSent(hash)
    step('sending', { hash })
    const receipt = await settle(hash)
    if (receipt.status !== 'success') refuse('The launch failed on the chain. Only the gas was spent.')
    // A wallet that sped it up sent a new transaction, and that is the one that counts.
    hash = receipt.transactionHash
    onSent(hash)
    const made = launchIn(receipt)
    if (!made) return step('unknown', { hash })
    const launched = { hash, address: made.address, got: received(receipt, made.address, owner) }

    step('saving', launched)
    try {
      await save(hash)
    } catch (err) {
      return step('unsaved', { ...launched, message: err.message })
    }
    return step('done', launched)
  } catch (err) {
    if (err instanceof Refused) return step('failed', { message: err.message, hash })
    if (isRejection(err)) return step('idle')
    if (hash) return step('unknown', { hash })
    return step('failed', { message: describeTxError(err, { step: 'swap' }) || 'Something went wrong. Nothing was sent.' })
  }
}
