import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { getPoolCandles } from '../services/geckoterminal'
import { aggregateSeries } from '../utils/homeMarket'
import { chartState } from '../utils/chartState'

/**
 * History for the Home board's summary tiles.
 *
 * The tiles are aggregates over the core assets, and no API reports the
 * history of an aggregate - so it is assembled here from the same per-token
 * candle series the cards already draw.
 *
 * That "already" is the point. These queries use the identical key, interval
 * and options as the cards' sparklines, so React Query serves both from one
 * cache entry and the tiles cost no additional requests. Given the chart API
 * limits by address and answers a limit by dropping its CORS header - taking
 * every chart on the page down at once - a second set of six requests for the
 * same data would have been an expensive way to draw four small lines.
 *
 * Liquidity is missing on purpose. OHLCV carries prices and volumes and says
 * nothing about pool depth over time, and there is no free source that does,
 * so that tile gets no line rather than an invented one.
 */
export function useCoreAggregateSeries(assets, hours = 24) {
  const withPools = useMemo(
    () => (assets || []).filter((a) => a.pairAddress && a.address),
    [assets]
  )

  const results = useQueries({
    queries: withPools.map((asset) => ({
      // Identical to TokenSparkline's key, so the cards and the tiles share
      // one request per token.
      queryKey: ['sparkline', asset.pairAddress.toLowerCase(), asset.address.toLowerCase(), '1h'],
      queryFn: () => getPoolCandles(asset.pairAddress, '1h', { tokenAddress: asset.address }),
      staleTime: 5 * 60_000,
      refetchInterval: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    })),
  })

  const loaded = results.map((r, i) => ({ asset: withPools[i], candles: r.data }))
  const failed = results.flatMap((r, i) => (r.isError ? [withPools[i].symbol] : []))

  // The results are a new array on every render; these say when they changed.
  const seriesKey = results.map((r) => r.dataUpdatedAt).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const series = useMemo(() => aggregateSeries(loaded, hours), [seriesKey, withPools, hours])
  return { ...series, failed, isPending: results.some((r) => r.isPending), chart: chartState(results) }
}
