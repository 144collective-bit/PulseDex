import { useState } from 'react'
import { MARKET_SPANS } from '../../config/homeSpans'
import { useCoreAggregateSeries } from '../../hooks/useCoreAggregateSeries'
import { useSnapshot } from '../../hooks/useSnapshot'
import { METRICS, metricParts, metricPoints } from '../../utils/homeMarket'
import { marketCard } from '../../utils/shareCard'
import { logoCandidates } from '../../utils/tokenLogos'
import ShareDialog from './ShareDialog'
import { Timeframes } from './ShareOptions'

/** Share one of the Home board's totals. */
export default function MarketShare({ id, rows, from, onClose }) {
  const [hours, setHours] = useState(from)
  const metric = METRICS[id]
  const history = useCoreAggregateSeries(rows, hours)
  const { chart } = history
  // A total missing a token is not the total, so that is no chart at all.
  const points = chart.lost ? null : metricPoints(id, metric.series && history[metric.series], history.times, hours)

  // Every token has to answer first, or the total would be of only some of them.
  const ready = !metric.series || !history.isPending
  const card = useSnapshot(`${hours}|${Boolean(points)}`, ready, () => {
    const made = marketCard({ rows, id, points, span: MARKET_SPANS.find((s) => s.id === hours).words })
    const tokens = metricParts(rows, id).map((part) => part.asset)
    return {
      ...made,
      parts: made.parts.map((part, i) => ({
        ...part, logos: logoCandidates({ symbol: part.symbol, address: tokens[i].address, customUrl: tokens[i].logoUrl }),
      })),
    }
  })

  return (
    <ShareDialog
      card={card}
      title={`Share ${metric.label}`}
      url={`${window.location.origin}/`}
      // Liquidity has no history to choose from.
      options={metric.series && <Timeframes options={MARKET_SPANS} value={hours} onChange={setHours} />}
      chart={metric.series ? chart : undefined}
      onClose={onClose}
    />
  )
}
