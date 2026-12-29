import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { publicClient } from '../services/rpc'
import { resolveSupply } from '../utils/tokenSupply'

/** What to multiply a price by to get a market cap, checked against the chain. */
export function useTokenSupply(tokenAddress, pair) {
  const { data: total } = useQuery({
    queryKey: ['tokenTotalSupply', tokenAddress?.toLowerCase()],
    queryFn: async () => {
      const [supply, decimals] = await Promise.all(
        ['totalSupply', 'decimals'].map((functionName) =>
          publicClient.readContract({ address: tokenAddress, abi: erc20Abi, functionName })
        )
      )
      return Number(supply) / 10 ** decimals
    },
    enabled: Boolean(tokenAddress),
    staleTime: 600_000,
    retry: 1,
  })
  const { marketCap, priceUsd } = pair || {}
  return useMemo(() => resolveSupply({ marketCap, priceUsd, total }), [marketCap, priceUsd, total])
}
