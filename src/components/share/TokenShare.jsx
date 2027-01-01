import { useState } from 'react'
import { CANDLE_INTERVALS } from '../../config/pumptires'
import { useShareCandles } from '../../hooks/usePumpTires'
import { useSnapshot } from '../../hooks/useSnapshot'
import { chartState } from '../../utils/chartState'
import { GRADUATED_SECONDS, launchpadCard } from '../../utils/shareCard'
import { getResolvedImage, ipfsCandidates } from '../../utils/tokenImage'
import ShareDialog from './ShareDialog'
import { Timeframes } from './ShareOptions'

const TIMES = CANDLE_INTERVALS.map(({ label, value }) => ({ id: value, label: label.toUpperCase() }))

/**
 * Share a launchpad token, from its page or the board's popup.
 *
 * `ready` once its market is known, or the image would carry the wrong cap.
 */
export default function TokenShare({ token, ready, priceUsd, marketCap, market, banner, holders, seconds, onClose }) {
  const [length, setLength] = useState(token.isLaunched ? GRADUATED_SECONDS : seconds)
  const query = useShareCandles(token.address, length)
  const { data: candles, isPending, failureCount } = query

  // One failed try is enough to show it without a chart, which it waits for to be sent.
  const card = useSnapshot(`${length}|${Boolean(candles)}`, ready && (!isPending || failureCount > 0), () => ({
    ...launchpadCard({ token, priceUsd, marketCap, market, holders, seconds: length, candles }),
    logos: [getResolvedImage(token.imageCid), ...ipfsCandidates(token.imageCid)],
    banner,
  }))

  return (
    <ShareDialog
      card={card}
      url={`${window.location.origin}/token/${token.address}`}
      chart={chartState([query])}
      options={<Timeframes options={TIMES} value={length} onChange={setLength} />}
      onClose={onClose}
    />
  )
}
