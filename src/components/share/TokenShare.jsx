import { useState } from 'react'
import { useTokenCandles } from '../../hooks/usePumpTires'
import { GRADUATED_SECONDS, launchpadCard } from '../../utils/shareCard'
import { getResolvedImage, ipfsCandidates } from '../../utils/tokenImage'
import ShareDialog from './ShareDialog'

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
    setCard({
      ...launchpadCard({ token, priceUsd, marketCap, market, holders, seconds: length, candles }),
      logos: [getResolvedImage(token.imageCid), ...ipfsCandidates(token.imageCid)],
      banner,
    })
  }

  return <ShareDialog card={card} url={`${window.location.origin}/token/${token.address}`} onClose={onClose} />
}
