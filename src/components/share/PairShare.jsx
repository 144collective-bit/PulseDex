import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useChartSettings } from '../../hooks/useChartSettings'
import { getPoolCandles, INTERVAL_SECONDS } from '../../services/geckoterminal'
import { pairPath } from '../../utils/pairPath'
import { pairCard } from '../../utils/shareCard'
import { tokenBanner } from '../../utils/tokenBanner'
import { logoCandidates } from '../../utils/tokenLogos'
import ShareDialog from './ShareDialog'

/** Share the pair on the screener, at the timeframe its chart is set to. */
export default function PairShare({ pair, onClose }) {
  const { settings: { interval } } = useChartSettings()
  const { baseToken: base, pairAddress } = pair
  // The chart's own query, so what it has already loaded is used again.
  const { data: candles, isPending, failureCount } = useQuery({
    queryKey: ['poolCandles', pairAddress?.toLowerCase(), base?.address?.toLowerCase(), interval],
    queryFn: () => getPoolCandles(pairAddress, interval, { tokenAddress: base?.address }),
    staleTime: 30_000,
    retry: 1,
  })
  const [card, setCard] = useState(null)

  // One failed try is enough to go without a chart, rather than wait for more.
  if (!card && (!isPending || failureCount > 0)) {
    setCard({
      ...pairCard({ pair, seconds: INTERVAL_SECONDS[interval], candles }),
      logos: logoCandidates({ symbol: base?.symbol, address: base?.address, customUrl: pair.info?.imageUrl }),
      banner: tokenBanner([pair], base?.address),
    })
  }

  return <ShareDialog card={card} url={`${window.location.origin}${pairPath(pairAddress) || '/'}`} onClose={onClose} />
}
