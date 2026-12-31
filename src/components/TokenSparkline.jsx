import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPoolCandles } from '../services/geckoterminal'
import { brandStops, dayCloses } from '../utils/homeMarket'
import PulseLine from './home/PulseLine'
import Sparkline from './Sparkline'

/**
 * A core token's last 24 hours: a faint line behind its card's heading, or in
 * the Glow style a band of its own in the token's brand colours.
 *
 * The token's address matters more than it looks: the series comes back in the
 * pool's own orientation, and for a token that sits on the quote side that is
 * the wrong one - see the note in getPoolCandles.
 */
export default function TokenSparkline({ asset, glow }) {
  const { id, symbol, address, pairAddress } = asset
  /*
   * Refreshed every five minutes, not every one.
   *
   * This is a line across a whole day; the last five minutes of it are a
   * pixel. The reason to be careful is the shared budget: the pair charts read
   * the same unauthenticated API, which throttles by address, and when it
   * throttles it answers by dropping its CORS header rather than returning a
   * status - so one page fetching too eagerly takes the charts down with it,
   * with nothing in the response to say why.
   */
  const { data: candles, dataUpdatedAt, isPending } = useQuery({
    // useCoreAggregateSeries uses the same key, so the tiles share this request.
    queryKey: ['sparkline', pairAddress?.toLowerCase(), address.toLowerCase(), '1h'],
    queryFn: () => getPoolCandles(pairAddress, '1h', { tokenAddress: address }),
    enabled: Boolean(pairAddress),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    // A refetch on every tab return would undo the rate above.
    refetchOnWindowFocus: false,
    retry: 1,
  })
  const values = useMemo(() => dayCloses(candles, dataUpdatedAt), [candles, dataUpdatedAt])

  const label = `${symbol} price, last 24 hours`

  if (!glow) return <Sparkline values={values} variant="backdrop" label={label} />
  if (values) return <PulseLine values={values} stops={brandStops(id)} label={label} />
  return <p className="cc-no-line">{isPending && pairAddress ? '' : 'No 24 hour chart right now'}</p>
}
