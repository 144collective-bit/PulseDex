/**
 * What a trade was worth in dollars when it happened, from the chain alone.
 *
 * PLS can move several percent in a day, so a morning's trades are not worth
 * what they would be tonight. Prices are read at evenly spaced blocks across
 * the day and each trade takes the one at its own moment.
 */

const WPLS = '0xa1077a294dde1b09bb078844df40758a5d0f9a27'
/** Dollar coins that hold their dollar here, and their decimals. The forked ones do not. */
const DOLLARS = {
  '0xefd766ccb38eaf1dfd701853bfce31359239f305': 18,
  '0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07': 6,
  '0x0cb6f5a34ad42ec934882a05265a7d5f59b51a2f': 6,
}
/** PLS against each of those, on PulseX V1, where the deepest pools are. */
const PLS_POOLS = [
  ['0xe56043671df55de5cdf8459710433c10324de0ae', '0xefd766ccb38eaf1dfd701853bfce31359239f305'],
  ['0x6753560538eca67617a9ce605178f788be7e524e', '0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07'],
  ['0x322df7921f28f1146cdf62afdac0d6bc0ab80711', '0x0cb6f5a34ad42ec934882a05265a7d5f59b51a2f'],
]
const FACTORIES = ['0x1715a3e4a142d8b698131108995174f37aeba10d', '0x29ea7545def87022badc76323f373ea1e707c523']
const RESERVES = '0x0902f1ac'
const GET_PAIR = '0xe6a43905'

/** One about every half hour. */
export const MARKS = 49
/** A token whose own PLS pool holds less than this many dollars of PLS prices nothing. */
const MIN_DEPTH = 5_000

const word = (address) => address.slice(2).padStart(64, '0')

export function markBlocks(first, last, count) {
  const step = (last - first) / (count - 1)
  return [...new Set(Array.from({ length: count }, (_, i) => Math.round(first + i * step)))]
}

/** Reserves as [this token, the other], raw units, or null. */
function reserves(result, token, other) {
  if (!result || result.length < 130) return null
  const [r0, r1] = [Number(BigInt(`0x${result.slice(2, 66)}`)), Number(BigInt(`0x${result.slice(66, 130)}`))]
  if (!r0 || !r1) return null
  return token < other ? [r0, r1] : [r1, r0]
}

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** The value at a block, on the straight line between the marks either side. */
export function between(blocks, values, block) {
  if (block <= blocks[0]) return values[0]
  const next = blocks.findIndex((b) => b >= block)
  if (next === -1) return values.at(-1)
  const share = (block - blocks[next - 1]) / (blocks[next] - blocks[next - 1])
  return values[next - 1] + (values[next] - values[next - 1]) * share
}

/**
 * How to value a trade between two tokens, or null when nothing prices either.
 *
 * Whichever side is a dollar is used, then PLS, then the token with the deeper
 * PLS pool of its own.
 *
 * @param {string[]} tokens token0 and token1, lowercase
 * @param {number[]} blocks
 * @param {(calls: Array<[string, string, number?]>) => Promise<Array<string | null>>} read
 * @returns {Promise<((net: bigint[], block: number) => number) | null>}
 */
export async function dollarMarks(tokens, blocks, read) {
  const size = (n) => Math.abs(Number(n))
  const dollar = tokens.findIndex((t) => Object.hasOwn(DOLLARS, t))
  if (dollar !== -1) return (net) => size(net[dollar]) / 10 ** DOLLARS[tokens[dollar]]

  let side = tokens.indexOf(WPLS)
  let pool = null
  if (side === -1) {
    const asked = tokens.flatMap((t, i) => FACTORIES.map((f) => ({ i, call: [f, GET_PAIR + word(t) + word(WPLS)] })))
    const pairs = await read(asked.map((a) => a.call))
    const found = asked
      .map(({ i }, n) => ({ i, address: `0x${(pairs[n] || '').slice(-40)}` }))
      .filter((p) => /^0x[0-9a-f]{40}$/.test(p.address) && !/^0x0+$/.test(p.address))
    const held = await read(found.map((p) => [p.address, RESERVES]))
    const deepest = found
      .map((p, n) => ({ ...p, pls: reserves(held[n], WPLS, tokens[p.i])?.[0] || 0 }))
      .sort((a, b) => b.pls - a.pls)[0]
    if (!deepest?.pls) return null
    side = deepest.i
    pool = deepest.address
  }

  const pools = [...PLS_POOLS.map(([address]) => address), ...(pool ? [pool] : [])]
  const answers = await read(blocks.flatMap((b) => pools.map((address) => [address, RESERVES, b])))
  const prices = []
  let depth = Infinity
  for (let m = 0; m < blocks.length; m += 1) {
    const row = answers.slice(m * pools.length, (m + 1) * pools.length)
    const quotes = PLS_POOLS.map(([, coin], i) => {
      const r = reserves(row[i], WPLS, coin)
      return r && r[1] / 10 ** DOLLARS[coin] / r[0]
    }).filter(Boolean)
    // Dollars for the smallest unit of PLS. The middle of three, so that one
    // pool pushed out of line for a moment changes nothing.
    if (quotes.length < PLS_POOLS.length) return null
    let price = middle(quotes)
    if (pool) {
      const r = reserves(row.at(-1), tokens[side], WPLS)
      if (!r) return null
      depth = Math.min(depth, r[1] * price)
      price *= r[1] / r[0]
    }
    prices.push(price)
  }
  if (depth < MIN_DEPTH) return null
  return (net, block) => size(net[side]) * between(blocks, prices, block)
}
