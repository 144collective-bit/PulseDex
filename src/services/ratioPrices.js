import { useQuery } from '@tanstack/react-query'
import { parseAbi } from 'viem'
import { ratioFrom, ratioKey } from '../utils/ratioFavourites'
import { publicClient } from './rpc'

/**
 * Ratios read from the pools themselves, now and a day ago.
 *
 * Dividing two dollar prices gets within half a percent, which is enough to
 * disagree with everything else on the page. The pool's own price is exact, and
 * one request asks for every saved ratio at once.
 */
const reserves = parseAbi(['function getReserves() view returns (uint112, uint112, uint32)'])
// Only the first field is wanted, and the exchanges disagree about the rest.
const root = parseAbi([
  'function slot0() view returns (uint160)',
  'function globalState() view returns (uint160)',
])
const erc20 = parseAbi(['function decimals() view returns (uint8)'])

const DAY = 86_400
const BLOCK_SECONDS = 10.36

const pricesOf = (pool) => [
  { address: pool, abi: reserves, functionName: 'getReserves' },
  { address: pool, abi: root, functionName: 'slot0' },
  { address: pool, abi: root, functionName: 'globalState' },
]

const value = (r) => (r?.status === 'success' ? r.result : null)

/** Raw token1 for one raw token0, whichever kind of pool answered. */
export function rawPrice([held, slot, state]) {
  const pair = value(held)
  if (pair) return pair[0] > 0n ? Number(pair[1]) / Number(pair[0]) : 0
  const sqrt = value(slot) || value(state)
  return sqrt ? (Number(sqrt) / 2 ** 96) ** 2 : 0
}

async function dayAgo(head) {
  const wanted = Number(head.timestamp) - DAY
  let number = head.number - BigInt(Math.round(DAY / BLOCK_SECONDS))
  for (let i = 0; i < 4; i += 1) {
    const block = await publicClient.getBlock({ blockNumber: number })
    const off = Math.round((wanted - Number(block.timestamp)) / BLOCK_SECONDS)
    if (!off) break
    number += BigInt(off)
  }
  return number
}

/**
 * Each ratio's price, in the order asked, null where there is none.
 *
 * @param {boolean} withDay  Also how each has moved in a day.
 * @returns {Promise<Array<{rate: number, change: number | null} | null>>}
 */
export async function readRatios(ratios, withDay = true) {
  const contracts = ratios.flatMap((r) => pricesOf(r.pool))
  const [now, decimals, before] = await Promise.all([
    publicClient.multicall({ allowFailure: true, contracts }),
    publicClient.multicall({
      allowFailure: true,
      contracts: ratios.flatMap((r) => [r.a, r.b].map((t) => ({ address: t.address, abi: erc20, functionName: 'decimals' }))),
    }),
    // Not every node keeps yesterday. Without it there is a ratio and no change.
    withDay ? publicClient.getBlock()
      .then(dayAgo)
      .then((blockNumber) => publicClient.multicall({ allowFailure: true, contracts, blockNumber }))
      .catch(() => []) : [],
  ])

  return ratios.map((r, i) =>
    ratioFrom({
      a: r.a.address,
      b: r.b.address,
      decimalsA: value(decimals[i * 2]),
      decimalsB: value(decimals[i * 2 + 1]),
      now: rawPrice(now.slice(i * 3, i * 3 + 3)),
      before: rawPrice(before.slice(i * 3, i * 3 + 3)),
    })
  )
}

/** The same, to look up by `ratioKey`. */
async function readRatioPrices(ratios) {
  const prices = await readRatios(ratios)
  const out = new Map(ratios.map((r, i) => [ratioKey(r.a, r.b), prices[i]]).filter(([, price]) => price))
  // Every pool silent at once is the node, not the pools.
  if (!out.size) throw new Error('The ratios could not be read')
  return out
}

export function useRatioPrices(ratios) {
  return useQuery({
    queryKey: ['ratioPrices', ratios.map((r) => `${r.a.address}/${r.b.address}@${r.pool}`.toLowerCase())],
    queryFn: () => readRatioPrices(ratios),
    enabled: ratios.length > 0,
    staleTime: 25_000,
    refetchInterval: 30_000,
    placeholderData: (previous) => previous,
    retry: 1,
  })
}
