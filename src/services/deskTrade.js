import { formatUnits, parseAbi, parseEventLogs } from 'viem'
import { describeTxError, isRejection } from '../utils/walletErrors.js'
import { readAllowance } from './allowance.js'
import { readBalance, readGasPrice } from './balance.js'
import { buildCurveCall, curveOf, legs, priceMovedPast, quoteCurve } from './curveTrade.js'
import { quoteSwap } from './dex.js'
import { recordTrade } from './deskLedger.js'
import { publicClient } from './rpc.js'
import { buildApproveCall, buildSwapCall, minimumReceivedRaw, needsApproval } from './swap.js'
import { BALANCE, balanceState, estimateGasReserve, parseAmountRaw } from './swapFlow.js'

/**
 * One desk trade from press to receipt.
 *
 * A plain function rather than a hook: it keeps running when the panel that
 * started it unmounts, so a trade in the air is still followed and recorded.
 */

const TRANSFER = parseAbi(['event Transfer(address indexed from, address indexed to, uint256 value)'])
const DEADLINE_MINUTES = 5

/** A coin on its curve trades there. Once graduated it trades on PulseX. */
export async function priceTrade({ token, side, amount }) {
  const { from, to } = legs(token, side)
  const amountRaw = parseAmountRaw(amount, from.decimals)
  if (!amountRaw) return null
  if (token.graduated) {
    const quote = await quoteSwap({ from, to, amount })
    return quote && { outRaw: quote.amountOutRaw, impact: quote.impact, spender: quote.router, quote }
  }
  const small = amountRaw / 1000n
  const [outRaw, smallOut] = await Promise.all([
    quoteCurve(publicClient, token, side, amountRaw),
    small > 0n ? quoteCurve(publicClient, token, side, small).catch(() => 0n) : 0n,
  ])
  if (outRaw <= 0n) return null
  const even = Number(smallOut) * 1000
  const impact = even > 0 ? Math.max(0, (1 - Number(outRaw) / even) * 100) : null
  return { outRaw, impact, spender: curveOf(token), quote: null }
}

export function buildTrade({ token, side, amount, price, slippagePct, owner }) {
  const { from, to } = legs(token, side)
  if (token.graduated) {
    return buildSwapCall({
      quote: price.quote, from, to, amount, slippagePct, recipient: owner, deadlineMinutes: DEADLINE_MINUTES,
    })
  }
  return buildCurveCall({
    token, side,
    amountRaw: parseAmountRaw(amount, from.decimals),
    minOutRaw: minimumReceivedRaw(price.outRaw, slippagePct),
  })
}

/** Tokens a buy really delivered, from the receipt rather than the quote. */
export function received(receipt, token, owner) {
  return parseEventLogs({ abi: TRANSFER, logs: receipt.logs })
    .filter((l) => l.address.toLowerCase() === token.toLowerCase() && l.args.to.toLowerCase() === owner.toLowerCase())
    .reduce((sum, l) => sum + l.args.value, 0n)
}

class Refused extends Error {}
const refuse = (message) => { throw new Refused(message) }

async function settle(hash) {
  let cancelled = false
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    onReplaced: (r) => { cancelled = r.reason !== 'repriced' },
  })
  if (cancelled) refuse('The transaction was cancelled in your wallet.')
  return receipt
}

/**
 * @param {object} trade
 * @param {bigint} trade.shownRaw  the amount out the trader was looking at
 * @param {(call: object) => Promise<`0x${string}`>} trade.write  asks the wallet
 * @param {(state: object) => void} trade.onStep
 */
export async function runTrade({ token, side, amount, slippagePct, shownRaw, owner, write, onStep }) {
  const { from } = legs(token, side)
  const about = { token, side, amount }
  const step = (name, more) => onStep({ step: name, ...about, ...more })
  let hash = null
  let approving = false

  try {
    const amountRaw = parseAmountRaw(amount, from.decimals)
    if (!amountRaw) refuse('Enter an amount first.')
    step('checking')

    const [balanceRaw, nativeBalanceRaw, gasPrice] = await Promise.all([
      readBalance({ token: from, owner }),
      publicClient.getBalance({ address: owner }),
      readGasPrice(),
    ])
    const funds = balanceState({
      isNative: Boolean(from.isNative), balanceRaw, nativeBalanceRaw, amountInRaw: amountRaw,
      gasReserveRaw: estimateGasReserve(gasPrice),
    })
    if (funds === BALANCE.insufficient) refuse(`You do not have that much ${from.symbol}.`)
    if (funds === BALANCE.insufficientGas) refuse('Leave some PLS unspent to pay for gas.')

    const freshPrice = async () => {
      const price = await priceTrade({ token, side, amount })
      if (!price) refuse('Could not price this trade just now. Nothing was sent.')
      return price
    }
    let price = await freshPrice()
    if (priceMovedPast(shownRaw, price.outRaw, slippagePct)) return step('moved')

    if (needsApproval(from)) {
      const allowed = await readAllowance({ token: from, owner, spender: price.spender })
      if (allowed < amountRaw) {
        step('approve')
        approving = true
        hash = await write(buildApproveCall({ token: from, spender: price.spender, amountRaw }))
        step('approving', { hash })
        const receipt = await settle(hash)
        if (receipt.status !== 'success') refuse('The approval failed. Nothing was traded.')
        approving = false
        hash = null
        const approvedFor = price.spender
        // The price has had a block or more to move while the wallet was open.
        price = await freshPrice()
        if (price.spender !== approvedFor || priceMovedPast(shownRaw, price.outRaw, slippagePct)) return step('moved')
      }
    }

    const call = buildTrade({ token, side, amount, price, slippagePct, owner })
    if (!call) refuse('Could not build this trade safely. Nothing was sent.')
    try {
      await publicClient.simulateContract({ ...call, account: owner })
    } catch (err) {
      refuse(
        /insufficient funds/i.test(err?.message || '')
          ? 'Leave some PLS unspent to pay for gas.'
          : 'The contract would refuse this trade, so nothing was sent. The price may be moving faster than your slippage, or the token may block or tax transfers.',
      )
    }

    step('sign')
    hash = await write(call)
    step('sending', { hash })
    const receipt = await settle(hash)
    if (receipt.status !== 'success') refuse('The trade failed on the chain. Only the gas was spent.')

    const gotRaw = side === 'buy' ? received(receipt, token.address, owner) : 0n
    recordTrade({
      wallet: owner, token: token.address, side, unit: token.quote.symbol,
      paid: side === 'buy' ? Number(amount) : 0,
      tokens: side === 'buy' ? Number(formatUnits(gotRaw, 18)) : Number(amount),
    })
    return step('done', { hash })
  } catch (err) {
    if (err instanceof Refused) return step('failed', { message: err.message, hash })
    if (isRejection(err)) return step('idle')
    // Sent, but its receipt never came back. That is not a failure.
    if (hash) return step('unknown', { hash })
    return step('failed', {
      message: describeTxError(err, { step: approving ? 'approve' : 'swap' }) || 'Something went wrong. Nothing was sent.',
    })
  }
}
