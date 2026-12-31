import { lazy, Suspense, useState } from 'react'
import { METRICS, brandGlow, brandList } from '../../utils/homeMarket'
import { loadWithRetry } from '../../utils/lazyRetry'
import DetailBox from './DetailBox'
import MarketDetail from './MarketDetail'
import TokenDetail from './TokenDetail'

const CoreShare = lazy(() => loadWithRetry(() => import('../share/CoreShare')))
const MarketShare = lazy(() => loadWithRetry(() => import('../share/MarketShare')))

/**
 * What was pressed on the Home board, in better detail.
 *
 * @param {string} view  A token's id, or one of METRICS, as `kind:id`.
 */
export default function HomeBox({ view, rows, closing, onView, onDismiss, onClosed, onOpenChart }) {
  // The stretch of time its chart was on when Share was pressed.
  const [sharing, setSharing] = useState(null)
  const [kind, id] = view.split(':')
  const asset = kind === 'token' ? rows.find((r) => r.id === id) : null

  return (
    <>
      <DetailBox
        view={view}
        label={asset ? `${asset.symbol} in detail` : `${METRICS[id].label} in detail`}
        // A total belongs to every token, so its box keeps the site's own colours.
        tone={asset && { '--tone': brandGlow(id), '--tones': brandList(id) }}
        closing={closing}
        onDismiss={onDismiss}
        onClosed={onClosed}
      >
        {asset
          ? <TokenDetail asset={asset} onShare={setSharing} onOpenChart={() => onOpenChart(asset)} onClose={onDismiss} />
          : <MarketDetail id={id} rows={rows} onShare={setSharing} onOpenToken={(t) => onView(`token:${t.id}`)} onClose={onDismiss} />}
      </DetailBox>
      {sharing && (
        <Suspense fallback={null}>
          {asset
            ? <CoreShare asset={asset} from={sharing} onClose={() => setSharing(null)} />
            : <MarketShare id={id} rows={rows} from={sharing} onClose={() => setSharing(null)} />}
        </Suspense>
      )}
    </>
  )
}
