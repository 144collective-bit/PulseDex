import { lazy, Suspense, useState } from 'react'
import { METRICS } from '../../utils/homeMarket'
import { loadWithRetry } from '../../utils/lazyRetry'
import DetailBox from './DetailBox'
import MarketDetail from './MarketDetail'
import TokenDetail from './TokenDetail'

const ShareDialog = lazy(() => loadWithRetry(() => import('../share/ShareDialog')))

/**
 * What was pressed on the Home board, in better detail.
 *
 * @param {string} view  A token's id, or one of METRICS, as `kind:id`.
 */
export default function HomeBox({ view, rows, closing, onView, onDismiss, onClosed, onOpenChart }) {
  const [sharing, setSharing] = useState(null)
  const [kind, id] = view.split(':')
  const asset = kind === 'token' ? rows.find((r) => r.id === id) : null
  const move = asset?.change24h ?? null
  const tone = kind === 'metric' ? METRICS[id].accent : move === null ? 'cyan' : move >= 0 ? 'green' : 'red'

  return (
    <>
      <DetailBox
        view={view}
        label={asset ? `${asset.symbol} in detail` : `${METRICS[id].label} in detail`}
        tone={tone}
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
          <ShareDialog {...sharing} onClose={() => setSharing(null)} />
        </Suspense>
      )}
    </>
  )
}
