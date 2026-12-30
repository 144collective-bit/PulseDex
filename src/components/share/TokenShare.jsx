import { useState } from 'react'
import { useTokenCandles } from '../../hooks/usePumpTires'
import { formatUsd } from '../../utils/formatters'
import { cardCandles } from '../../utils/shareCard'
import { getResolvedImage, ipfsCandidates } from '../../utils/tokenImage'
import ShareDialog from './ShareDialog'

/** A graduated token shows someone else's chart, so there is no choice to keep. */
const GRADUATED_SECONDS = 14_400

/**
 * Share a launchpad token, from its page or the board's popup.
 *
 * `ready` once its market is known, or the image would carry the wrong cap.
 */
export default function TokenShare({ token, ready, priceUsd, marketCap, market, banner, holders, seconds, onClose }) {
  const length = token.isLaunched ? GRADUATED_SECONDS : seconds
  const { data: candles, isPending, failureCount } = useTokenCandles(token.address, length)
  const [card, setCard] = useState(null)

  // One failed try is enough to go without a chart, rather than wait for more.
  if (!card && ready && (!isPending || failureCount > 0)) {
    const change = market?.changes.find(([label]) => label === '24h')?.[1] ?? null
    setCard({
      symbol: token.symbol,
      name: token.name,
      priceUsd,
      change24h: change,
      logos: [getResolvedImage(token.imageCid), ...ipfsCandidates(token.imageCid)],
      banner,
      candles: cardCandles(candles).map((c) => ({ ...c, volume: c.buyVolume + c.sellVolume })),
      missing: !candles,
      unit: 'PLS',
      seconds: length,
      stats: [
        ['Market cap', formatUsd(marketCap)],
        ...(market
          ? [['24h volume', formatUsd(market.volume24h)], ['Liquidity', formatUsd(market.liquidity)]]
          : [['Total volume', formatUsd(token.volumeUsd)]]),
        ...(holders ? [['Holders', holders.toLocaleString('en-US')]] : []),
        ...(token.isLaunched ? [] : [['Bonding curve', `${(token.bondingProgress || 0).toFixed(1)}%`]]),
      ],
      buys: market?.buys,
      sells: market?.sells,
    })
  }

  return <ShareDialog card={card} url={`${window.location.origin}/token/${token.address}`} onClose={onClose} />
}
