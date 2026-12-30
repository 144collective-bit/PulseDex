import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useChartSettings } from '../../hooks/useChartSettings'
import { getPoolCandles, INTERVAL_SECONDS } from '../../services/geckoterminal'
import { formatUsd } from '../../utils/formatters'
import { cardCandles } from '../../utils/shareCard'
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
    const { h24 } = pair.txns || {}
    setCard({
      symbol: base?.symbol || 'Token',
      name: base?.name,
      priceUsd: Number(pair.priceUsd) || 0,
      change24h: pair.priceChange?.h24 == null ? null : Number(pair.priceChange.h24),
      logos: logoCandidates({ symbol: base?.symbol, address: base?.address, customUrl: pair.info?.imageUrl }),
      banner: tokenBanner([pair], base?.address),
      candles: cardCandles(candles),
      missing: !candles,
      unit: 'USD',
      seconds: INTERVAL_SECONDS[interval],
      stats: [
        ['Market cap', formatUsd(pair.marketCap || pair.fdv)],
        ['24h volume', formatUsd(pair.volume?.h24)],
        ['Liquidity', formatUsd(pair.liquidity?.usd)],
      ],
      buys: Number(h24?.buys) || 0,
      sells: Number(h24?.sells) || 0,
    })
  }

  return <ShareDialog card={card} url={window.location.href} onClose={onClose} />
}
