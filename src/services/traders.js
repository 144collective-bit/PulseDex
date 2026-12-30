import { useQuery } from '@tanstack/react-query'
import { fetchWithTimeout } from '../utils/http'

/** Each window, and how old its count may be before it no longer describes it. */
const OLDEST_MS = { m5: 150_000, h1: 1_800_000, h6: 10_800_000, h24: 43_200_000 }

/** The busiest pools take several seconds the first time they are asked for. */
const TIMEOUT_MS = 50_000

export async function fetchTraders(pool) {
  const res = await fetchWithTimeout(`/api/traders?pool=${pool.toLowerCase()}`, { timeout: TIMEOUT_MS })
  if (!res.ok) throw new Error(`Traders returned ${res.status}`)
  return res.json()
}

/**
 * The count for one window, from the side of the token being looked at.
 *
 * The chain only knows token0 and token1, so buying one is selling the other.
 * Null when there is no count, or it is too old to be about this window.
 */
export function tradersIn(data, window, token, now = Date.now()) {
  const row = data?.windows?.[window]
  if (!row || !token || !(now - data.at <= OLDEST_MS[window])) return null
  const isToken0 = token.toLowerCase() === data.token0
  return {
    wallets: row.wallets,
    buyers: isToken0 ? row.bought0 : row.sold0,
    sellers: isToken0 ? row.sold0 : row.bought0,
    // Dollars at the moment of each trade. Null when nothing on chain prices them.
    boughtUsd: (isToken0 ? row.boughtUsd0 : row.soldUsd0) ?? null,
    soldUsd: (isToken0 ? row.soldUsd0 : row.boughtUsd0) ?? null,
  }
}

export function useTraders(pool) {
  // Some exchanges name a pool with a longer id that is not an address.
  const countable = /^0x[a-f0-9]{40}$/i.test(pool || '')
  const query = useQuery({
    queryKey: ['traders', pool?.toLowerCase()],
    queryFn: () => fetchTraders(pool),
    enabled: countable,
    staleTime: 60_000,
    // The first answer after a quiet spell is an old one, with a new one on its way.
    refetchInterval: (q) => (q.state.data && Date.now() - q.state.data.at > OLDEST_MS.m5 ? 15_000 : 60_000),
    retry: 1,
  })
  return { ...query, countable }
}
