import { useState } from 'react'
import { TOKEN_SPANS, spanWords, withinSpan } from '../../config/homeSpans'
import { PATIENT, usePairCandles } from '../../hooks/usePairCandles'
import { useSnapshot } from '../../hooks/useSnapshot'
import { INTERVAL_SECONDS } from '../../services/geckoterminal'
import { chartState } from '../../utils/chartState'
import { brandStops, largeLogo } from '../../utils/homeMarket'
import { pairPath } from '../../utils/pairPath'
import { coreCard } from '../../utils/shareCard'
import { logoCandidates } from '../../utils/tokenLogos'
import ShareDialog from './ShareDialog'
import { Timeframes } from './ShareOptions'

/** Share a core token from its box on Home, over the stretch its chart was on. */
export default function CoreShare({ asset, from, onClose }) {
  const [spanId, setSpanId] = useState(from)
  const { pairAddress, address, symbol } = asset
  const span = TOKEN_SPANS.find((s) => s.id === spanId)
  const query = usePairCandles(pairAddress, address, span.interval, PATIENT)
  const { data: candles, isPending, failureCount } = query

  // One failed try is enough to show it without a chart, which it waits for to be sent.
  const ready = !isPending || !pairAddress || failureCount > 0
  const card = useSnapshot(`${spanId}|${Boolean(candles)}`, ready, () => {
    const inSpan = withinSpan(candles, span)
    return {
      ...coreCard({ asset, seconds: INTERVAL_SECONDS[span.interval], candles: inSpan, span: spanWords(inSpan, span) }),
      logos: logoCandidates({ symbol, address, customUrl: asset.logoUrl }),
      emblem: largeLogo(asset),
      edge: brandStops(asset.id),
    }
  })

  return (
    <ShareDialog
      card={card}
      title={`Share ${symbol}`}
      url={`${window.location.origin}${pairPath(pairAddress) || '/'}`}
      chart={chartState([query])}
      options={<Timeframes options={TOKEN_SPANS} value={spanId} onChange={setSpanId} />}
      onClose={onClose}
    />
  )
}
