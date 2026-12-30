import { useQuery } from '@tanstack/react-query'
import { parseAbi } from 'viem'
import { publicClient } from './rpc'
import { fetchWithTimeout } from '../utils/http'
import { classicPool, concentratedPool } from '../utils/liquidityDepth'

/**
 * The liquidity behind a token, read from its pools on chain.
 *
 * DexScreener says which pools exist and what their quote assets are worth.
 * Everything that decides the shape of the map - reserves, active liquidity,
 * ticks - is read from the pools themselves.
 */

const abi = parseAbi([
  'function getReserves() view returns (uint112, uint112, uint32)',
  'function token0() view returns (address)',
  // The forks disagree about the width of the fee field; the widest reads both.
  'function slot0() view returns (uint160, int24, uint16, uint16, uint16, uint32, bool)',
  'function liquidity() view returns (uint128)',
  'function tickSpacing() view returns (int24)',
  'function tickBitmap(int16) view returns (uint256)',
  'function ticks(int24) view returns (uint128, int128)',
  'function decimals() view returns (uint8)',
  'function fee() view returns (uint24)',
])

/** Below this a pool cannot move the picture, and still costs its reads. */
const MIN_POOL_USD = 250
const MAX_POOLS = 14

/** How far either side of the price to look: about a fifth of it to five times. */
const TICK_REACH = 16_100
/** The finest-spaced pools would need hundreds of reads to cover that. */
const MAX_WORDS = 24

const settled = (contracts) => publicClient.multicall({ contracts, allowFailure: true })
const value = (r) => (r?.status === 'success' ? r.result : null)

/** Which initialised ticks a set of bitmap words describes. */
export function ticksInWords(words, spacing) {
  const out = []
  for (const { word, bits } of words) {
    if (!bits) continue
    for (let bit = 0; bit < 256; bit += 1) {
      if ((bits >> BigInt(bit)) & 1n) out.push((word * 256 + bit) * spacing)
    }
  }
  return out
}

/** Pools worth reading for a token, with the dollar price of the other side. */
export function depthCandidates(pairs, tokenAddress, most = MAX_POOLS) {
  const token = tokenAddress.toLowerCase()
  const seen = new Set()
  return (pairs || [])
    .map((p) => {
      const isBase = p.baseToken?.address?.toLowerCase() === token
      const isQuote = p.quoteToken?.address?.toLowerCase() === token
      const usd = Number(p.priceUsd)
      const native = Number(p.priceNative)
      return {
        address: p.pairAddress,
        liquidityUsd: Number(p.liquidity?.usd) || 0,
        other: isBase ? p.quoteToken?.address : p.baseToken?.address,
        otherUsd: isBase ? usd / native : usd,
        ok: isBase !== isQuote,
      }
    })
    .filter((p) => {
      // A pool id that is not an address belongs to a design with no contract
      // of its own to read.
      if (!p.ok || !/^0x[0-9a-fA-F]{40}$/.test(p.address || '')) return false
      if (!(p.otherUsd > 0) || !Number.isFinite(p.otherUsd) || p.liquidityUsd < MIN_POOL_USD) return false
      const id = p.address.toLowerCase()
      return seen.has(id) ? false : Boolean(seen.add(id))
    })
    .sort((a, b) => b.liquidityUsd - a.liquidityUsd)
    .slice(0, most)
}

/**
 * Each pool's own liquidity, by address: its segments, and the fee it charges
 * where the pool says. A pool that could not be read is not in the answer.
 */
export async function readDepths(pools, tokenAddress) {
  const token = tokenAddress.toLowerCase()
  const PER_POOL = 7
  const head = await settled(
    pools.flatMap(({ address, other }) => [
      { address, abi, functionName: 'token0' },
      { address, abi, functionName: 'getReserves' },
      { address, abi, functionName: 'slot0' },
      { address, abi, functionName: 'liquidity' },
      { address, abi, functionName: 'tickSpacing' },
      { address: other, abi, functionName: 'decimals' },
      { address, abi, functionName: 'fee' },
    ])
  )

  const found = new Map()
  const concentrated = []

  pools.forEach((pool, i) => {
    const [token0, reserves, slot0, liquidity, spacing, decimals, fee] = head
      .slice(i * PER_POOL, (i + 1) * PER_POOL)
      .map(value)
    if (!token0 || decimals === null) return
    const baseIsToken0 = token0.toLowerCase() === token

    if (reserves) {
      const quote = Number(reserves[baseIsToken0 ? 1 : 0]) / 10 ** decimals
      found.set(pool.address.toLowerCase(), { segments: classicPool(quote * pool.otherUsd), fee: null })
    } else if (slot0 && liquidity !== null && spacing > 0) {
      const tick = slot0[1]
      const here = Math.floor(Math.floor(tick / spacing) / 256)
      const reach = Math.min(Math.ceil(TICK_REACH / spacing / 256), MAX_WORDS / 2)
      const words = []
      for (let w = here - reach; w <= here + reach; w += 1) words.push(w)
      concentrated.push({ pool, sqrtPriceX96: slot0[0], tick, liquidity, spacing, baseIsToken0, decimals, fee, words })
    }
  })

  if (concentrated.length) {
    const asked = concentrated.flatMap((c) => c.words.map((word) => ({ c, word })))
    const bitmaps = await settled(
      asked.map(({ c, word }) => ({ address: c.pool.address, abi, functionName: 'tickBitmap', args: [word] }))
    )
    asked.forEach(({ c, word }, i) => {
      const bits = value(bitmaps[i])
      // A hole in the scan would put liquidity where there is none.
      if (bits === null) c.failed = true
      else (c.bits ??= []).push({ word, bits })
    })

    const wanted = concentrated
      .filter((c) => !c.failed)
      .flatMap((c) => ticksInWords(c.bits, c.spacing).map((tick) => ({ c, tick })))
    const nets = wanted.length
      ? await settled(
          wanted.map(({ c, tick }) => ({ address: c.pool.address, abi, functionName: 'ticks', args: [tick] }))
        )
      : []
    wanted.forEach(({ c, tick }, i) => {
      const info = value(nets[i])
      if (info) (c.ticks ??= []).push({ tick, net: info[1] })
      else c.failed = true
    })

    for (const c of concentrated) {
      if (c.failed) continue
      found.set(c.pool.address.toLowerCase(), {
        // Counted in millionths.
        fee: c.fee === null ? null : c.fee / 1e6,
        segments: concentratedPool({
          sqrtPriceX96: c.sqrtPriceX96,
          liquidity: c.liquidity,
          tick: c.tick,
          ticks: c.ticks || [],
          minTick: c.words[0] * 256 * c.spacing,
          maxTick: (c.words.at(-1) + 1) * 256 * c.spacing,
          baseIsToken0: c.baseIsToken0,
          quoteDecimals: c.decimals,
          quotePriceUsd: c.pool.otherUsd,
        }),
      })
    }
  }

  // Every read failing is an outage, not a token with no liquidity.
  if (!found.size) throw new Error('Pools could not be read right now.')
  return found
}

export async function fetchTokenPairs(tokenAddress) {
  const res = await fetchWithTimeout(
    `https://api.dexscreener.com/token-pairs/v1/pulsechain/${tokenAddress}`
  )
  if (!res.ok) throw new Error(`Pools unavailable (${res.status})`)
  const listed = await res.json()
  return Array.isArray(listed) ? listed : []
}

export async function readPoolDepth(tokenAddress) {
  const pools = depthCandidates(await fetchTokenPairs(tokenAddress), tokenAddress)
  if (!pools.length) return { segments: [], pools: 0, of: 0 }

  const found = await readDepths(pools, tokenAddress)
  return {
    segments: [...found.values()].flatMap((p) => p.segments),
    pools: found.size,
    of: pools.length,
    capped: pools.length === MAX_POOLS,
  }
}

export function usePoolDepth(tokenAddress, enabled) {
  return useQuery({
    queryKey: ['poolDepth', tokenAddress?.toLowerCase()],
    queryFn: () => readPoolDepth(tokenAddress),
    enabled: Boolean(enabled && tokenAddress),
    staleTime: 45_000,
    refetchInterval: 60_000,
    placeholderData: undefined,
    retry: 1,
  })
}
