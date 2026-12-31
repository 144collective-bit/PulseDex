import { formatUnits, hexToBigInt, numberToHex, pad } from 'viem'
import {
  LIBERTY_ABI, LIBERTY_QUOTE, PAD_ABI, PAD_NATIVE_ABI, PUMP_ABI, PUMP_CURVE,
} from '../config/launchpads.js'
import { NATIVE_PLS } from '../config/dex.js'

/**
 * Pricing and building a trade against a launchpad's curve. Pure apart from
 * `quoteCurve`, which takes the client it reads with.
 *
 * A desk token names its venue ('pump', 'plsxfun', 'liberty'), its address, the
 * curve that holds it, and the coin it is bought with. `quote.address` is null
 * when that coin is PLS itself.
 */

export const isNativeQuote = (token) => !token?.quote?.address

/** The coin a side spends, and the one it receives, as the swap code has them. */
export function legs(token, side) {
  const quote = {
    ...token.quote,
    address: token.quote.address ?? NATIVE_PLS,
    isNative: isNativeQuote(token),
  }
  const base = { address: token.address, symbol: token.symbol, decimals: 18 }
  return side === 'buy' ? { from: quote, to: base } : { from: base, to: quote }
}

export const curveOf = (token) => (token.venue === 'pump' ? PUMP_CURVE : token.curve)
const padAbi = (token) => (isNativeQuote(token) ? PAD_NATIVE_ABI : PAD_ABI)

/** What the curve pays for `amountRaw` right now, its own fee taken out. */
export async function quoteCurve(client, token, side, amountRaw) {
  if (token.venue === 'liberty') {
    const data = `${LIBERTY_QUOTE[side]}${pad(numberToHex(amountRaw)).slice(2)}`
    const { data: out } = await client.call({ to: token.curve, data })
    return out ? hexToBigInt(out) : 0n
  }
  const [out] = await client.readContract({
    address: curveOf(token),
    abi: token.venue === 'pump' ? PUMP_ABI : padAbi(token),
    functionName: side === 'buy' ? 'getBuyAmountOut' : 'getSellAmountOut',
    args: [token.address, amountRaw],
  })
  return out
}

/** The trade as a contract call, or null rather than one with no floor. */
export function buildCurveCall({ token, side, amountRaw, minOutRaw }) {
  if (!token || typeof amountRaw !== 'bigint' || amountRaw <= 0n) return null
  if (typeof minOutRaw !== 'bigint' || minOutRaw <= 0n) return null
  const buying = side === 'buy'
  const value = buying && isNativeQuote(token) ? amountRaw : 0n
  const address = curveOf(token)

  if (token.venue === 'pump') {
    return buying
      ? { address, abi: PUMP_ABI, functionName: 'buyTokenExactIn', args: [token.address, minOutRaw], value }
      : { address, abi: PUMP_ABI, functionName: 'sellToken', args: [token.address, amountRaw, minOutRaw], value }
  }
  if (token.venue === 'liberty') {
    return buying
      ? { address, abi: LIBERTY_ABI, functionName: 'buyTokens', args: [minOutRaw], value }
      : { address, abi: LIBERTY_ABI, functionName: 'sellTokens', args: [amountRaw, minOutRaw], value }
  }
  if (token.venue === 'plsxfun') {
    const args = buying && isNativeQuote(token) ? [token.address, minOutRaw] : [token.address, amountRaw, minOutRaw]
    return { address, abi: padAbi(token), functionName: buying ? 'buy' : 'sell', args, value }
  }
  return null
}

/** Has the price slipped further than the trader agreed to since they looked? */
export function priceMovedPast(shownRaw, freshRaw, slippagePct) {
  if (!shownRaw || shownRaw <= 0n) return true
  const bps = BigInt(Math.round(slippagePct * 100))
  return freshRaw < (shownRaw * (10_000n - bps)) / 10_000n
}

/** A part of a balance, in whole units of the token, for the 25/50/100 keys. */
export function shareOf(balanceRaw, pct, decimals) {
  if (typeof balanceRaw !== 'bigint') return ''
  return formatUnits((balanceRaw * BigInt(pct)) / 100n, decimals)
}
