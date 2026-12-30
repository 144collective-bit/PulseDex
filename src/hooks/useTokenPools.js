import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { depthCandidates, fetchTokenPairs, readDepths } from '../services/poolDepth'
import { fetchRatioPairs } from '../services/ratioPools'
import { describePools, holdsBoth, holdsToken, mergePools } from '../utils/poolCompare'

/** More than the liquidity map reads: here every row wants its own answer. */
const MOST_READ = 30

/**
 * Every pool holding a token, and what each could take.
 *
 * `known` is what the app already has, so the page opens with something on it.
 * With `fixed` those are the only pools wanted, and nothing more is looked up.
 * With `partner`, only the pools it shares with that token: its address, and
 * both symbols to search by.
 */
export function useTokenPools(address, known, fixed = false, partner = null) {
  const { address: other, names } = partner || {}
  const listing = useQuery({
    queryKey: other ? ['ratioPools', address?.toLowerCase(), other.toLowerCase()] : ['tokenPools', address?.toLowerCase()],
    queryFn: () => (other ? fetchRatioPairs(address, other, names) : fetchTokenPairs(address)),
    enabled: Boolean(address) && !fixed,
    staleTime: 20_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const pairs = useMemo(
    () => (fixed ? known || [] : mergePools(listing.data, (known || []).filter((p) => (other ? holdsBoth(p, address, other) : holdsToken(p, address))))),
    [fixed, known, listing.data, address, other]
  )
  const described = useMemo(() => describePools(pairs, address), [pairs, address])

  const wanted = depthCandidates(pairs, address, MOST_READ)
  const depth = useQuery({
    queryKey: ['tokenPoolDepths', address?.toLowerCase(), wanted.map((p) => p.address.toLowerCase()).sort().join()],
    queryFn: () => readDepths(wanted, address),
    enabled: wanted.length > 0 && !(listing.isLoading && !fixed),
    staleTime: 45_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  return {
    ...described,
    loading: !fixed && listing.isLoading,
    failed: listing.isError,
    retry: listing.refetch,
    depths: depth.data,
    measuring: depth.isLoading,
    unmeasured: depth.isError,
  }
}
