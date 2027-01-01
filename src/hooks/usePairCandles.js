import { useQuery } from '@tanstack/react-query'
import { getPoolCandles } from '../services/geckoterminal'
import { isNoHistory } from '../utils/chartState'

/** For a share card: a refusal is usually a rate limit, which passes in seconds. */
export const PATIENT = { retry: (failures, error) => failures < 3 && !isNoHistory(error), retryDelay: (attempt) => 2000 * (attempt + 1) }

/** A pair's candles, under the chart's own key, so whichever loads first serves both. */
export function usePairCandles(pairAddress, tokenAddress, interval, options) {
  return useQuery({
    queryKey: ['poolCandles', pairAddress?.toLowerCase(), tokenAddress?.toLowerCase(), interval],
    queryFn: () => getPoolCandles(pairAddress, interval, { tokenAddress }),
    enabled: Boolean(pairAddress),
    staleTime: 30_000,
    retry: 1,
    ...options,
  })
}
