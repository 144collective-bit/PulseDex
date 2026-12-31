import { createPublicClient, formatUnits, hexToBigInt, hexToNumber, http, numberToHex, pad, parseAbi } from 'viem'
import {
  BLOCK_SECONDS, LIBERTY_ABI, LIBERTY_CREATED, LIBERTY_FACTORY, LIBERTY_FROM, LIBERTY_GOAL, LIBERTY_QUOTE, WPLS,
} from '../../src/config/launchpads.js'

/*
 * A client of its own rather than the browser's: that one brings the site's
 * token logos in with it, which Node cannot load.
 */
const client = createPublicClient({
  transport: http('https://rpc.pulsechain.com', { timeout: 20_000, retryCount: 1 }),
})
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11'
// One request a few hundred reads long, instead of a hundred short ones.
const MULTI = { multicallAddress: MULTICALL, batchSize: 60_000 }
const ONE_PLS = `${LIBERTY_QUOTE.buy}${pad(numberToHex(10n ** 18n)).slice(2)}`
const PLS = { symbol: 'PLS', address: null, decimals: 18 }

const ERC20 = parseAbi(['function name() view returns (string)', 'function symbol() view returns (string)'])
const PAIR = parseAbi(['function token0() view returns (address)', 'function token1() view returns (address)'])
const BALANCE = parseAbi(['function getEthBalance(address) view returns (uint256)'])

const addressIn = (topic) => `0x${topic.slice(-40)}`
const same = (a, b) => a?.toLowerCase() === b?.toLowerCase()

/**
 * Liberty launches worth showing: the ones holding most, then the newest.
 *
 * Most of its launches are never bought, so the whole list is ranked by what
 * each curve holds before anything else is read. Only curves priced in PLS and
 * still open are kept: those are the ones this desk can trade.
 */
export async function getLibertyCoins({ top = 24, fresh = 12 } = {}) {
  const [logs, block] = await Promise.all([
    client.request({
      method: 'eth_getLogs',
      params: [{ address: LIBERTY_FACTORY, topics: [LIBERTY_CREATED], fromBlock: numberToHex(LIBERTY_FROM), toBlock: 'latest' }],
    }),
    client.getBlock(),
  ])
  const all = logs.map((log) => ({
    curve: addressIn(log.topics[1]),
    address: addressIn(log.topics[2]),
    createdAt: Number(block.timestamp) - (Number(block.number) - hexToNumber(log.blockNumber)) * BLOCK_SECONDS,
  }))
  const reads = await client.multicall({
    ...MULTI,
    contracts: all.flatMap((c) => [
      { address: MULTICALL, abi: BALANCE, functionName: 'getEthBalance', args: [c.curve] },
      { address: c.curve, abi: LIBERTY_ABI, functionName: 'curveClosed' },
    ]),
  })
  // A list missing whatever failed to load would be cached as the whole list.
  if (reads.some((r, i) => i % 2 === 0 && r.status !== 'success')) throw new Error('Could not read the curves')
  const ranked = all
    .map((c, i) => ({ ...c, raised: Number(formatUnits(reads[i * 2].result ?? 0n, 18)), closed: reads[i * 2 + 1].result }))
    .filter((c) => c.closed === false)
  const picked = new Map()
  for (const c of [...ranked].sort((a, b) => b.raised - a.raised).slice(0, top)) if (c.raised > 0) picked.set(c.address, c)
  for (const c of ranked.slice(-fresh)) picked.set(c.address, c)
  const coins = [...picked.values()]

  const facts = await client.multicall({
    ...MULTI,
    contracts: coins.flatMap((c) => [
      { address: c.address, abi: ERC20, functionName: 'name' },
      { address: c.address, abi: ERC20, functionName: 'symbol' },
      { address: c.curve, abi: LIBERTY_ABI, functionName: 'pool' },
    ]),
  })
  const open = coins
    .map((c, i) => {
      const [name, symbol, pool] = facts.slice(i * 3, i * 3 + 3).map((f) => f.result)
      return { ...c, name, symbol, pool }
    })
    .filter((c) => c.symbol && c.pool)
  const sides = await client.multicall({
    ...MULTI,
    contracts: open.flatMap((c) => ['token0', 'token1'].map((functionName) => ({ address: c.pool, abi: PAIR, functionName }))),
  })
  const inPls = open.filter((_, i) => same(sides[i * 2].result, WPLS) || same(sides[i * 2 + 1].result, WPLS))

  return Promise.all(inPls.map(async ({ closed: _closed, pool: _pool, ...c }) => {
    const { data } = await client.call({ to: c.curve, data: ONE_PLS }).catch(() => ({}))
    const out = data ? hexToBigInt(data) : 0n
    return {
      ...c, venue: 'liberty', quote: PLS,
      // What one PLS buys, with the 1% fee put back: the price before the fee.
      price: out > 0n ? 0.99 / Number(formatUnits(out, 18)) : 0,
      progress: Math.min(100, (c.raised / LIBERTY_GOAL) * 100),
      graduated: false, pairAddress: null, imageCid: null, description: '',
    }
  }))
}
